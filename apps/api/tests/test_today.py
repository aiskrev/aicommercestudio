"""The day's work (docs/ADMIN_CRM.md): groups with reasons, corrections with history, the first real reply, the working
schedule with holidays and clock changes, the proposed question, and two employees at once. Synthetic data only."""

# ruff: noqa: E501, F811  (long, readable assertions; fixtures imported from test_projects are used as arguments)
from __future__ import annotations

import inspect
import json
import threading
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from alembic import command
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.exc import DBAPIError

from app.config import get_settings
from app.crm import questions, schedule, today, work
from app.crm.models import LeadTask, LeadWorkEvent
from app.crm.schemas import WorkEventIn
from app.main import create_app
from app.models import AdminUser, AuditLog, Lead, LeadNote, utcnow
from app.quotations.models import Quotation
from tests.conftest import TEST_DATABASE_URL, alembic_config, recreate_database
from tests.test_crm import ADMIN, second_admin, task, three_leads  # noqa: F401
from tests.test_migration_legal_populated import _counts, _populate
from tests.test_projects import configured_lead  # noqa: F401

SOFIA = ZoneInfo("Europe/Sofia")
PLAN = schedule.load()


def local(*parts: int) -> datetime:
    return datetime(*parts, tzinfo=SOFIA).astimezone(UTC)


@pytest.fixture
def on(monkeypatch):
    monkeypatch.setattr(get_settings(), "crm_today_enabled", True)


@pytest.fixture
def clock(monkeypatch):
    """Sets the moment the code sees; the database keeps the real one."""

    def set_to(moment: datetime) -> datetime:
        for module in (today, work, schedule):
            monkeypatch.setattr(module, "utcnow", lambda: moment)
        monkeypatch.setattr("app.routers.admin_today.utcnow", lambda: moment)
        return moment

    return set_to


# ------------------------------------------------------------------------------------------- the working schedule


def test_the_built_in_schedule_is_explicit():
    assert PLAN.zone.key == "Europe/Sofia" and PLAN.years == {2026, 2027}
    assert [len(windows) for windows in PLAN.hours] == [1, 1, 1, 1, 1, 0, 0]
    raw = json.loads(schedule.BUILT_IN.read_text(encoding="utf-8"))
    for entries in raw["holidays"].values():
        assert all(entry["bg"] and entry["en"] for entry in entries)
    # A holiday on a Saturday or Sunday moves to the next working days (Labour Code, art. 154), except for Easter.
    for day in ((2026, 5, 25), (2026, 9, 7), (2026, 12, 28), (2027, 5, 4), (2027, 12, 27), (2027, 12, 28)):
        assert date(*day) in PLAN.holidays, day
    for year, easter in ((2026, date(2026, 4, 12)), (2027, date(2027, 5, 2))):
        assert {easter + timedelta(days=offset) for offset in (-2, -1, 0, 1)} <= set(PLAN.holidays), year


@pytest.mark.parametrize(
    ("start", "end", "minutes"),
    [
        # The same working day, before, inside and after the hours.
        (local(2026, 6, 15, 10, 0), local(2026, 6, 15, 11, 30), 90),
        (local(2026, 6, 15, 7, 0), local(2026, 6, 15, 9, 15), 15),
        (local(2026, 6, 15, 17, 30), local(2026, 6, 15, 22, 0), 30),
        # Friday evening to Monday morning: the weekend does not count.
        (local(2026, 6, 19, 17, 0), local(2026, 6, 22, 10, 0), 120),
        # Easter 2026: from Thursday 9 April 17:00 to Tuesday 14 April 9:30 only two half hours and an hour pass.
        (local(2026, 4, 9, 17, 0), local(2026, 4, 14, 9, 30), 90),
        # Christmas 2026: Wednesday 23 December to Tuesday 29 December, 24 to 28 December are not working days.
        (local(2026, 12, 23, 17, 0), local(2026, 12, 29, 10, 0), 120),
        # Clocks go forward on Sunday 29 March 2026 and back on 25 October 2026: working hours stay nine hours long.
        (local(2026, 3, 27, 17, 0), local(2026, 3, 30, 10, 0), 120),
        (local(2026, 10, 23, 17, 0), local(2026, 10, 26, 10, 0), 120),
        # Nothing, and never negative.
        (local(2026, 6, 15, 11, 0), local(2026, 6, 15, 11, 0), 0),
        (local(2026, 6, 15, 12, 0), local(2026, 6, 15, 11, 0), 0),
    ],
)
def test_working_minutes(start, end, minutes):
    assert PLAN.working_minutes(start, end) == minutes


def test_a_clock_change_inside_the_working_hours_counts_the_real_length(tmp_path):
    """A night shift over the clock change: one hour less in March, one more in October."""
    raw = json.loads(schedule.BUILT_IN.read_text(encoding="utf-8"))
    raw["working_hours"]["sunday"] = [["00:00", "08:00"]]
    file = tmp_path / "night.json"
    file.write_text(json.dumps(raw), encoding="utf-8")
    night = schedule.load(str(file))
    day = {"spring": (2026, 3, 29), "ordinary": (2026, 6, 14), "autumn": (2026, 10, 25)}
    hours = {name: night.working_minutes(local(*d), local(*d, 12)) / 60 for name, d in day.items()}
    assert hours == {"spring": 7, "ordinary": 8, "autumn": 9}


def test_a_day_is_local_and_not_utc():
    # 22:30 UTC on 30 June is already 1 July in Sofia (summer, +3); 22:30 UTC on 1 January is 2 January (+2).
    assert PLAN.local_day(datetime(2026, 6, 30, 22, 30, tzinfo=UTC)) == date(2026, 7, 1)
    assert PLAN.local_day(datetime(2026, 6, 30, 20, 30, tzinfo=UTC)) == date(2026, 6, 30)
    assert PLAN.local_day(datetime(2027, 1, 1, 22, 30, tzinfo=UTC)) == date(2027, 1, 2)
    assert schedule.today(datetime(2026, 6, 30, 21, 1, tzinfo=UTC)) == date(2026, 7, 1)


@pytest.mark.parametrize(
    "change",
    [
        lambda raw: raw.update(timezone="Europe/Nowhere"),
        lambda raw: raw.pop("timezone"),
        lambda raw: raw["working_hours"].pop("sunday"),
        lambda raw: raw["working_hours"].update(monday=[["18:00", "09:00"]]),
        lambda raw: raw["working_hours"].update(monday=[["09:00", "13:00"], ["12:00", "18:00"]]),
        lambda raw: raw["working_hours"].update(monday=[["9 o'clock", "18:00"]]),
        lambda raw: raw["holidays"]["2026"].append({"date": "2027-07-01", "bg": "x", "en": "x"}),
        lambda raw: raw["holidays"]["2026"].append(raw["holidays"]["2026"][0]),
        lambda raw: raw["holidays"]["2026"].append({"date": "2026-07-01"}),
        lambda raw: raw.update(quotation_expiring_days=-1),
    ],
)
def test_a_wrong_schedule_file_is_refused(tmp_path, change):
    raw = json.loads(schedule.BUILT_IN.read_text(encoding="utf-8"))
    change(raw)
    file = tmp_path / "schedule.json"
    file.write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(schedule.ScheduleError):
        schedule.load(str(file))


def test_a_missing_or_broken_schedule_file_stops_the_start_up(tmp_path):
    broken = tmp_path / "broken.json"
    broken.write_text("{", encoding="utf-8")
    for path in (str(broken), str(tmp_path / "missing.json")):
        with pytest.raises(schedule.ScheduleError):
            create_app(get_settings().model_copy(update={"crm_schedule_file": path}))


# ------------------------------------------------------------------------------------------- the groups (pure rules)

DAY = date(2026, 6, 17)
NOW = local(2026, 6, 17, 12, 0)
RECEIVED = local(2026, 6, 15, 10, 0)


def event(number: int, kind: str, at: datetime | None = None, **fields) -> LeadWorkEvent:
    exchange = kind in ("reply", "client_reply")
    return LeadWorkEvent(
        number=number,
        kind=kind,
        channel="email" if exchange else None,
        occurred_at=(at or NOW) if exchange else None,
        created_at=at or NOW,
        **fields,
    )


def facts(**fields) -> today.Facts:
    return today.Facts(**({"status": "CONTACTED", "has_owner": True, "received_at": RECEIVED} | fields))


def placed(**fields) -> tuple[str, list[str], str | None]:
    result = today.place(facts(**fields), DAY, PLAN)
    return result.group, [reason.code for reason in result.reasons], result.waiting_on


REPLY = event(1, "reply", local(2026, 6, 15, 12, 0))
LATER = today.TaskFact("Обадете се", DAY + timedelta(days=2))
LATE = today.TaskFact("Обадете се", DAY - timedelta(days=1))
SENT = today.QuotationFact("published", local(2026, 6, 16, 9, 0), valid_until=DAY + timedelta(days=30))
EXPIRED = today.QuotationFact("expired", SENT.published_at - timedelta(days=1), DAY - timedelta(days=2))


@pytest.mark.parametrize(
    ("fields", "group", "first", "waiting_on"),
    [
        ({"status": "NEW", "has_owner": False}, "unassigned_new", "new_without_owner", "team"),
        # An unassigned new enquiry stays there even when something is late: the first thing it needs is a person.
        ({"status": "NEW", "has_owner": False, "tasks": [LATE]}, "unassigned_new", "new_without_owner", "team"),
        ({"status": "NEW"}, "waiting_team", "no_reply", "team"),
        ({"tasks": [LATE], "events": [REPLY]}, "overdue", "task_overdue", "client"),
        ({"next_action": "Оферта", "next_action_due": DAY - timedelta(days=1)}, "overdue", "next_action_overdue", None),
        ({"tasks": [LATER], "events": [REPLY]}, "waiting_client", "we_replied", "client"),
        ({"tasks": [today.TaskFact("Днес", DAY)], "events": [REPLY]}, "waiting_team", "task_today", "client"),
        ({"events": [REPLY]}, "missing_next_step", "nothing_planned", "client"),
        ({}, "missing_next_step", "nothing_planned", None),
        # Moved on without a recorded reply, but something is planned: the record does not say whose turn it is.
        ({"tasks": [LATER]}, "waiting_team", "reply_not_recorded", None),
        ({"events": [REPLY, event(2, "client_reply")]}, "waiting_team", "client_wrote", "team"),
        # The order is by when things happened, not by when they were written down.
        (
            {"events": [event(1, "client_reply"), event(2, "reply", RECEIVED + timedelta(hours=1))]},
            "waiting_team",
            "client_wrote",
            "team",
        ),
        ({"events": [REPLY], "quotations": [SENT]}, "waiting_client", "quotation_sent", "client"),
        (
            {"events": [REPLY], "quotations": [today.QuotationFact("published", SENT.published_at)]},
            "missing_next_step",
            "nothing_planned",
            "client",
        ),
        (
            {"quotations": [today.QuotationFact("published", SENT.published_at, DAY + timedelta(days=7))]},
            "quotation_expiring",
            "quotation_expiring",
            "client",
        ),
        (
            {"quotations": [today.QuotationFact("published", SENT.published_at, DAY)]},
            "quotation_expiring",
            "quotation_expiring",
            "client",
        ),
        (
            {"quotations": [today.QuotationFact("published", SENT.published_at, DAY + timedelta(days=8))]},
            "waiting_client",
            "quotation_sent",
            "client",
        ),
        (
            {"quotations": [today.QuotationFact("expired", SENT.published_at, DAY - timedelta(days=1))]},
            "quotation_expiring",
            "quotation_expired",
            "client",
        ),
        (
            {"quotations": [EXPIRED, SENT]},
            "waiting_client",
            "quotation_sent",
            "client",
        ),
        (
            {"quotations": [EXPIRED, today.QuotationFact("accepted", SENT.published_at, decided_at=NOW)]},
            "waiting_team",
            "quotation_accepted",
            "team",
        ),
        (
            {"quotations": [EXPIRED, today.QuotationFact("declined", SENT.published_at, decided_at=NOW)]},
            "waiting_team",
            "quotation_declined",
            "team",
        ),
        # The later one ran out too: it counts, once.
        (
            {"quotations": [EXPIRED, today.QuotationFact("expired", SENT.published_at, DAY - timedelta(days=1))]},
            "quotation_expiring",
            "quotation_expired",
            "client",
        ),
        (
            {"quotations": [today.QuotationFact("accepted", SENT.published_at, decided_at=NOW)]},
            "waiting_team",
            "quotation_accepted",
            "team",
        ),
        (
            {"quotations": [today.QuotationFact("declined", SENT.published_at, decided_at=NOW)]},
            "waiting_team",
            "quotation_declined",
            "team",
        ),
        (
            {"quotations": [today.QuotationFact("withdrawn", SENT.published_at, withdrawn_at=NOW)]},
            "waiting_team",
            "quotation_withdrawn",
            "team",
        ),
    ],
)
def test_every_enquiry_is_in_one_group_and_the_first_reason_says_why(fields, group, first, waiting_on):
    got, reasons, side = placed(**fields)
    assert (got, reasons[0], side) == (group, first, waiting_on), reasons
    assert got in today.GROUPS and len(reasons) == len(set(reasons))


def test_the_other_reasons_stay_visible():
    _group, reasons, _side = placed(
        has_owner=False,
        tasks=[LATE],
        quotations=[today.QuotationFact("expired", SENT.published_at, DAY - timedelta(days=1))],
    )
    assert reasons == ["task_overdue", "quotation_expired", "quotation_sent", "no_owner"]
    assert placed(events=[REPLY], tasks=[LATER])[1] == ["we_replied", "work_planned"]
    assert "nothing_planned" in placed(status="NEW")[1]


def test_a_finished_task_leaves_the_groups_of_work():
    """Only open tasks reach the rules: after the last one is done the enquiry has no next step."""
    assert placed(events=[REPLY], tasks=[LATE])[0] == "overdue"
    assert placed(events=[REPLY], tasks=[])[0] == "missing_next_step"


def test_a_correction_holds_until_something_newer_happens():
    fix = event(2, "correction", NOW, waiting_on="client", until=DAY + timedelta(days=3), body="Обещаха отговор")
    assert placed(status="NEW", events=[event(1, "client_reply", RECEIVED), fix]) == (
        "waiting_client",
        ["set_by_hand"],
        "client",
    )
    # On the date it comes back, and after it, it is late.
    result = today.place(facts(events=[fix]), DAY + timedelta(days=3), PLAN)
    assert result.group == "waiting_team" and result.reasons[0].code == "correction_passed"
    result = today.place(facts(events=[fix]), DAY + timedelta(days=4), PLAN)
    assert result.group == "overdue" and result.reasons[0].code == "correction_passed"
    # A client reply written down after the correction, or a quotation published after it, replaces it.
    answered = event(3, "client_reply", NOW + timedelta(hours=1))
    assert placed(events=[fix, answered])[1][0] == "client_wrote"
    newer = today.QuotationFact("published", NOW + timedelta(hours=1), DAY + timedelta(days=30))
    assert placed(events=[fix], quotations=[newer])[1][0] == "quotation_sent"
    # Taken back, it no longer counts and nothing is lost from the record.
    undo = event(3, "undo", NOW, undoes=2, body="Грешка")
    assert placed(status="NEW", events=[event(1, "client_reply", RECEIVED), fix, undo])[1][0] == "client_wrote"


def test_the_rules_cannot_see_who_the_client_is():
    """No group may depend on a name, an address, a language, a country or a kind of e-mail."""
    fields = set(today.Facts.__dataclass_fields__)
    assert fields == {
        "status", "has_owner", "received_at", "tasks", "next_action", "next_action_due", "quotations", "events",
    }  # fmt: skip
    source = inspect.getsource(today)
    for field in ("lead.name", "lead.email", "lead.locale", "lead.phone", "lead.company", "lead.message", "ip_hash"):
        assert field not in source, field


# ------------------------------------------------------------------------------------------- the first real reply


def test_the_first_reply_is_the_earliest_a_person_recorded():
    events = [
        event(1, "question", RECEIVED, body="Въпрос"),
        event(2, "client_reply", RECEIVED + timedelta(minutes=5)),
        event(3, "reply", local(2026, 6, 16, 9, 30)),
        event(4, "reply", local(2026, 6, 15, 17, 0)),  # written down later, happened earlier
    ]
    reply = today.first_reply("CONTACTED", RECEIVED, events, PLAN)
    assert (reply.state, reply.elapsed_minutes, reply.working_minutes) == ("replied", 420, 420)
    undone = [*events, event(5, "undo", NOW, undoes=4, body="Друг клиент")]
    reply = today.first_reply("CONTACTED", RECEIVED, undone, PLAN)
    assert (reply.elapsed_minutes, reply.working_minutes) == (23 * 60 + 30, 8 * 60 + 30)


def test_without_a_recorded_reply_nothing_is_guessed():
    assert today.first_reply("NEW", RECEIVED, [], PLAN).state == "waiting"
    # A change of state or an approved question is not a reply.
    for status in ("CONTACTED", "PROPOSAL", "WON", "LOST"):
        reply = today.first_reply(status, RECEIVED, [event(1, "question", body="Въпрос")], PLAN)
        assert reply.state == "not_recorded" and reply.working_minutes is None


def _received(db, lead_id: str, moment: datetime, source: str | None = None) -> None:
    db.execute(
        text("UPDATE leads SET created_at = :at, source = coalesce(:s, source) WHERE id = :id"),
        {"at": moment, "s": source, "id": lead_id},
    )
    db.commit()


def test_first_reply_times_between_two_instants(admin_client, three_leads, db, admin_user, clock, on):
    start, end = local(2026, 6, 15, 0, 0), local(2026, 6, 16, 0, 0)
    first, second, third = three_leads
    _received(db, first, local(2026, 6, 15, 10, 0))
    _received(db, second, local(2026, 6, 15, 17, 0))
    _received(db, third, local(2026, 6, 15, 11, 0), source="synthetic_seed")
    clock(NOW)
    for lead, moment in ((first, local(2026, 6, 15, 12, 0)), (third, local(2026, 6, 15, 11, 5))):
        assert (
            record(admin_client, lead, 0, kind="reply", channel="email", occurred_at=moment.isoformat()).status_code
            == 201
        )
    everything = today.first_reply_times(db, start, end)
    assert (everything.enquiries, everything.working_minutes, everything.without_reply) == (3, (5, 120), 1)
    real = today.first_reply_times(db, start, end, Lead.source != "synthetic_seed")
    assert (real.enquiries, real.working_minutes, real.elapsed_minutes) == (2, (120,), (120,))
    assert (real.waiting, real.not_recorded, real.without_reply) == (1, 0, 1)
    # The start is included, the end is not.
    assert today.first_reply_times(db, local(2026, 6, 15, 10, 0), local(2026, 6, 15, 11, 0)).enquiries == 1
    assert today.first_reply_times(db, start, local(2026, 6, 15, 10, 0)).enquiries == 0
    stats = today.first_reply_stats(db, days=30, now=NOW)
    assert (stats.enquiries, stats.replied, stats.waiting, stats.median_working_minutes) == (2, 1, 1, 120)


def test_the_statistics_of_an_empty_database(db):
    stats = today.first_reply_stats(db)
    assert (stats.enquiries, stats.replied, stats.median_working_minutes, stats.median_elapsed_minutes) == (
        0,
        0,
        None,
        None,
    )
    assert today.today_counts(db) == dict.fromkeys(today.GROUPS, 0)


# ------------------------------------------------------------------------------------------- routes


def record(client, lead: str, version: int, **body):
    return client.post(f"{ADMIN}/leads/{lead}/work", json={"expected_version": version, **body})


def reply(client, lead: str, version: int = 0, **body):
    return record(client, lead, version, kind="reply", channel="email", occurred_at=utcnow().isoformat(), **body)


def day(client, **params) -> dict:
    response = client.get(f"{ADMIN}/crm/today", params=params)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def group_of(body: dict, lead: str) -> tuple[str, list[str]]:
    item = next(item for item in body["items"] if item["lead_id"] == lead)
    return item["group"], [reason["code"] for reason in item["reasons"]]


def test_off_by_default_and_says_so(admin_client, three_leads):
    lead = three_leads[0]
    assert admin_client.get(f"{ADMIN}/crm/features").json() == {"today": False, "proposal_documents": False}
    for path in ("/crm/today", f"/leads/{lead}/work", f"/leads/{lead}/next-question"):
        assert admin_client.get(f"{ADMIN}{path}").status_code == 404, path
    assert reply(admin_client, lead).status_code == 404


@pytest.mark.parametrize("role", ["editor", "viewer"])
def test_only_administrators_reach_it(three_leads, db, on, role):
    from tests.test_catalogue_api import staff_client

    other = staff_client(db, f"today.{role}@example.com", role)
    lead = three_leads[0]
    for path in ("/crm/today", "/crm/features", f"/leads/{lead}/work", f"/leads/{lead}/next-question"):
        assert other.get(f"{ADMIN}{path}").status_code == 403, path
    assert reply(other, lead).status_code == 403
    assert db.scalar(select(func.count()).select_from(LeadWorkEvent)) == 0


def test_the_day_follows_the_work(admin_client, three_leads, db, admin_user, on):
    first, second, third = three_leads
    body = day(admin_client)
    assert body["counts"] == {**dict.fromkeys(today.GROUPS, 0), "unassigned_new": 3} and body["total"] == 3
    assert body["schedule"]["timezone"] == "Europe/Sofia" and len(body["schedule"]["hours"]) == 7
    # No personal data of the client on the screen.
    assert "anna.alpha" not in json.dumps(body, ensure_ascii=False) and "Анна" not in json.dumps(
        body, ensure_ascii=False
    )

    admin_client.put(f"{ADMIN}/leads/{first}/owner", json={"owner_id": str(admin_user.id)})
    assert group_of(day(admin_client), first) == ("waiting_team", ["no_reply", "nothing_planned"])
    done = reply(admin_client, first, text="Пратих отговор")
    assert done.status_code == 201 and done.json()["version"] == 1 and done.json()["waiting_on"] == "client"
    assert done.json()["first_reply"]["state"] == "replied"
    assert group_of(day(admin_client), first)[0] == "missing_next_step"
    created = task(admin_client, first, due_on=(schedule.today() + timedelta(days=3)).isoformat()).json()
    assert group_of(day(admin_client), first) == ("waiting_client", ["we_replied", "work_planned"])
    db.execute(text("UPDATE lead_tasks SET due_on = :d"), {"d": schedule.today() - timedelta(days=1)})
    db.commit()
    assert group_of(day(admin_client), first)[0] == "overdue"
    admin_client.patch(f"{ADMIN}/tasks/{created['id']}", json={"expected_revision": 1, "state": "done"})
    assert group_of(day(admin_client), first)[0] == "missing_next_step"

    # Filters: by owner and by group; the counts follow the owner and not the group.
    assert day(admin_client, owner="me")["total"] == 1 and day(admin_client, owner="none")["total"] == 2
    only = day(admin_client, group="unassigned_new")
    assert {item["lead_id"] for item in only["items"]} == {second, third} and only["total"] == 3
    assert admin_client.get(f"{ADMIN}/crm/today", params={"owner": "-" * 36}).status_code == 422
    # Handing the enquiry over moves it to the other person's list and changes nothing else.
    _client, other = second_admin(db)
    admin_client.put(f"{ADMIN}/leads/{first}/owner", json={"owner_id": str(other.id)})
    assert day(admin_client, owner="me")["total"] == 0
    assert group_of(day(admin_client, owner=str(other.id)), first)[0] == "missing_next_step"
    # A closed enquiry leaves the day.
    admin_client.patch(f"{ADMIN}/leads/{first}", json={"status": "LOST"})
    assert first not in {item["lead_id"] for item in day(admin_client)["items"]}
    assert today.today_counts(db) == day(admin_client)["counts"]


def test_a_quotation_moves_the_enquiry(client, admin_client, on, configured_lead, db, admin_user, monkeypatch):
    from tests.test_quotations import decision, published

    monkeypatch.setattr(get_settings(), "quotations_enabled", True)
    admin_client.put(f"{ADMIN}/leads/{configured_lead}/owner", json={"owner_id": str(admin_user.id)})
    soon = (schedule.today() + timedelta(days=3)).isoformat()
    _proposal, token = published(admin_client, configured_lead, valid_until=soon)
    assert group_of(day(admin_client), configured_lead)[0] == "quotation_expiring"
    row = db.scalar(select(Quotation))
    row.valid_until = schedule.today() + timedelta(days=60)
    db.commit()
    assert group_of(day(admin_client), configured_lead) == ("waiting_client", ["quotation_sent"])
    assert decision(client, token, decision="accept").status_code == 200
    assert group_of(day(admin_client), configured_lead)[1][0] == "quotation_accepted"


def test_a_correction_keeps_its_history(admin_client, three_leads, db, on, admin_user):
    lead = three_leads[0]
    admin_client.put(f"{ADMIN}/leads/{lead}/owner", json={"owner_id": str(admin_user.id)})
    until = (schedule.today() + timedelta(days=2)).isoformat()
    fixed = record(
        admin_client, lead, 0, kind="correction", waiting_on="client", until=until, text="Говорихме по телефона"
    )
    assert fixed.status_code == 201 and fixed.json()["correction"]["reason"] == "Говорихме по телефона"
    assert group_of(day(admin_client), lead) == ("waiting_client", ["set_by_hand"])
    undone = record(admin_client, lead, 1, kind="undo", undoes=1, text="Беше друг клиент")
    assert undone.status_code == 201 and undone.json()["correction"] is None
    assert group_of(day(admin_client), lead)[0] == "waiting_team"
    history = undone.json()["events"]
    assert [(e["number"], e["kind"], e["undone"], e["actor"]) for e in history] == [
        (2, "undo", False, admin_user.full_name),
        (1, "correction", True, admin_user.full_name),
    ]
    assert record(admin_client, lead, 2, kind="undo", undoes=1, text="Пак").json()["code"] == "undo_not_possible"
    assert record(admin_client, lead, 2, kind="undo", undoes=2, text="Пак").json()["code"] == "undo_not_possible"
    # The timeline shows the entries once, with who wrote them; the audit log has no text of theirs.
    items = admin_client.get(f"{ADMIN}/leads/{lead}/timeline").json()
    assert [i["action"] for i in items if i["kind"] == "work"] == ["work.undo", "work.correction"]
    assert "lead.work_recorded" not in {i["action"] for i in items}
    entries = db.scalars(select(AuditLog).where(AuditLog.action == "lead.work_recorded").order_by(AuditLog.id)).all()
    assert [e.details for e in entries] == [
        {"kind": "correction", "number": 1, "undoes": None},
        {"kind": "undo", "number": 2, "undoes": 1},
    ]


def test_what_an_entry_must_carry(admin_client, three_leads, db, on):
    lead = three_leads[0]
    now = utcnow()
    received = db.get(Lead, lead).created_at
    for body, code in (
        ({"kind": "reply", "channel": "email"}, "validation_error"),
        ({"kind": "reply", "occurred_at": now.isoformat()}, "validation_error"),
        ({"kind": "reply", "channel": "email", "occurred_at": "2026-06-15T10:00:00"}, "validation_error"),  # no zone
        ({"kind": "correction", "waiting_on": "client"}, "validation_error"),  # no reason
        ({"kind": "correction", "text": "Причина"}, "validation_error"),
        ({"kind": "correction", "waiting_on": "team", "text": "Причина", "undoes": 1}, "validation_error"),
        ({"kind": "question", "text": "<b>Въпрос</b>"}, "validation_error"),
        ({"kind": "undo", "text": "Причина"}, "validation_error"),
        ({"kind": "status", "text": "Причина"}, "validation_error"),
        (
            {"kind": "reply", "channel": "email", "occurred_at": (now + timedelta(hours=1)).isoformat()},
            "occurred_in_future",
        ),
        (
            {"kind": "reply", "channel": "email", "occurred_at": (received - timedelta(minutes=1)).isoformat()},
            "occurred_before_enquiry",
        ),
        (
            {
                "kind": "correction",
                "waiting_on": "team",
                "text": "Причина",
                "until": (schedule.today() - timedelta(days=1)).isoformat(),
            },
            "due_in_past",
        ),
    ):
        response = record(admin_client, lead, 0, **body)
        assert response.status_code == 422 and response.json()["code"] == code, (body, response.text)
    assert db.scalar(select(func.count()).select_from(LeadWorkEvent)) == 0


def test_nothing_is_sent_and_nothing_else_changes(admin_client, three_leads, db, on, monkeypatch):
    """No route of the day's work opens a mail connection, and recording a reply does not move the enquiry by itself."""

    def refuse(*_args, **_kwargs):
        raise AssertionError("a message was about to be sent")

    monkeypatch.setattr("smtplib.SMTP", refuse)
    monkeypatch.setattr("smtplib.SMTP_SSL", refuse)
    monkeypatch.setattr(get_settings(), "smtp_host", "smtp.test")
    lead = three_leads[0]
    draft = admin_client.get(f"{ADMIN}/leads/{lead}/next-question").json()
    assert draft["text"] and draft["locale"] == "bg"
    approved = record(admin_client, lead, 0, kind="question", text=draft["text"])
    assert approved.status_code == 201 and approved.json()["first_reply"]["state"] == "waiting"
    assert reply(admin_client, lead, 1).status_code == 201
    assert admin_client.get(f"{ADMIN}/leads/{lead}").json()["status"] == "NEW"
    assert db.scalar(select(func.count()).select_from(LeadTask)) == 0
    assert db.scalar(select(func.count()).select_from(LeadNote)) == 0
    assert db.scalar(text("SELECT count(*) FROM outbox_messages")) == 0


# ------------------------------------------------------------------------------------------- two employees at once


def test_the_second_editor_is_told_to_reload(admin_client, three_leads, db, on, admin_user):
    lead = three_leads[0]
    other_client, other = second_admin(db)
    seen = admin_client.get(f"{ADMIN}/leads/{lead}/work").json()["version"]
    assert reply(other_client, lead, seen).status_code == 201
    stale = record(admin_client, lead, seen, kind="correction", waiting_on="client", text="Чакаме клиента")
    assert stale.status_code == 409 and stale.json()["code"] == "work_stale"
    fresh = admin_client.get(f"{ADMIN}/leads/{lead}/work").json()
    assert fresh["version"] == 1 and fresh["events"][0]["actor"] == other.full_name

    # The owner: the one who saw nobody cannot replace the one who was set meanwhile.
    url = f"{ADMIN}/leads/{lead}/owner"
    assert other_client.put(url, json={"owner_id": str(other.id), "expected_owner_id": None}).status_code == 200
    refused = admin_client.put(url, json={"owner_id": str(admin_user.id), "expected_owner_id": None})
    assert refused.status_code == 409 and refused.json()["code"] == "owner_stale"
    assert admin_client.get(f"{ADMIN}/leads/{lead}").json()["owner_id"] == str(other.id)
    same = admin_client.put(url, json={"owner_id": str(other.id), "expected_owner_id": None})
    assert same.status_code == 200  # both chose the same person: nothing to argue about
    taken = admin_client.put(url, json={"owner_id": str(admin_user.id), "expected_owner_id": str(other.id)})
    assert taken.status_code == 200


def test_two_entries_at_the_same_moment_leave_one(admin_client, three_leads, db, on):
    lead = three_leads[0]
    other_client, _other = second_admin(db)
    barrier = threading.Barrier(2)
    codes: list[int] = []

    def send(client):
        barrier.wait()
        codes.append(reply(client, lead, 0).status_code)

    threads = [threading.Thread(target=send, args=(client,)) for client in (admin_client, other_client)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert sorted(codes) == [201, 409]
    assert db.scalar(select(func.count()).select_from(LeadWorkEvent)) == 1


# ------------------------------------------------------------------------------------------- the proposed question


def lead_with(**fields) -> Lead:
    return Lead(
        **(
            {"locale": "bg", "inquiry_type": "contact", "service": "automation", "source": "website_contact_form"}
            | fields
        )
    )


def test_the_question_comes_from_what_is_open():
    brief = {"open_questions": ["cost", "volume", "scope", "support"], "constraints": ["fixed_deadline"]}
    found, message = questions.draft(lead_with(project_brief=brief))
    assert [q.code for q in found] == ["deadline", "scope", "volume"]  # at most three, the most useful first
    assert message.startswith("Здравейте,") and "1. " in message and "3. " in message and "4. " not in message
    found, message = questions.draft(lead_with(locale="en"))
    assert [q.code for q in found] == ["timeline"] and message.startswith("Hello,") and "1. " not in message
    assert questions.draft(lead_with(timeline="asap")) == ([], "")
    quote = lead_with(timeline="asap", inquiry_type="quote")
    assert [q.code for q in questions.draft(quote)[0]] == ["website"]
    # A question the list no longer has is shown as it was stored.
    assert (
        questions.open_questions(lead_with(timeline="asap", project_brief={"open_questions": ["old_key"]}))[0].text
        == "old_key?"
    )


def test_a_configured_project_asks_about_the_parts_without_a_price(db, configured_lead):
    lead = db.get(Lead, configured_lead)
    assert questions.configured.unpriced(lead, lead.locale)
    assert "unpriced" in {q.code for q in questions.open_questions(lead)}


def test_a_proposed_question_promises_nothing():
    from app.opportunities import drafts

    for locale in ("bg", "en"):
        for constraints in ([], ["fixed_deadline"]):
            brief = {"open_questions": list(questions._BRIEF), "constraints": constraints}
            for question in questions.open_questions(
                lead_with(locale=locale, inquiry_type="quote", project_brief=brief)
            ):
                for pattern in (drafts._PRICE_RE, drafts._GUARANTEE_RE, drafts._STAFFING_RE, drafts._PLACEHOLDER_RE):
                    assert not pattern.search(question.text), question.text
                # The wording passes the checks an approved text goes through.
                WorkEventIn(expected_version=0, kind="question", text=question.text)


# ------------------------------------------------------------------------------------------- the table and its migration


def test_entries_are_append_only_and_go_with_the_enquiry(admin_client, three_leads, db, on, admin_user):
    lead = three_leads[0]
    assert reply(admin_client, lead).status_code == 201
    with pytest.raises(DBAPIError, match="append-only"):
        db.execute(text("UPDATE lead_work_events SET body = 'x'"))
    db.rollback()
    for columns, values in (
        ("number, kind, body", "2, 'correction', 'x'"),
        ("number, kind, waiting_on, body", "2, 'reply', 'client', 'x'"),
        ("number, kind, undoes, body", "2, 'undo', 2, 'x'"),
        ("number, kind, body", "1, 'question', 'x'"),
        ("number, kind", "2, 'question'"),
        ("number, kind, channel, body", "2, 'question', 'email', 'x'"),
    ):
        with pytest.raises(DBAPIError):
            db.execute(
                text(f"INSERT INTO lead_work_events (id, lead_id, {columns}) VALUES (gen_random_uuid(), :l, {values})"),  # noqa: S608
                {"l": lead},
            )
        db.rollback()

    def may(role: str, privilege: str) -> bool:
        return db.scalar(text("SELECT has_table_privilege(:r, 'lead_work_events', :p)"), {"r": role, "p": privilege})

    assert may("acs_app_api", "SELECT") and may("acs_app_api", "INSERT")
    assert (
        not may("acs_app_api", "UPDATE") and not may("acs_app_api", "DELETE") and not may("acs_app_runtime", "SELECT")
    )
    # A removed administrator leaves the entry without a name; the entry itself stays.
    _client, other = second_admin(db)
    db.execute(
        text(
            "INSERT INTO lead_work_events (id, lead_id, number, kind, body, actor_id) VALUES (gen_random_uuid(), :l, 2, 'question', 'x', :a)"
        ),
        {"l": lead, "a": other.id},
    )
    db.commit()
    db.execute(text("DELETE FROM admin_sessions WHERE user_id = :a"), {"a": other.id})
    db.delete(db.get(AdminUser, other.id))
    db.commit()
    assert admin_client.get(f"{ADMIN}/leads/{lead}/work").json()["events"][0]["actor"] is None
    assert admin_client.delete(f"{ADMIN}/leads/{lead}").status_code == 204
    assert db.scalar(select(func.count()).select_from(LeadWorkEvent)) == 0


def test_migration_0034_on_a_populated_database():
    name = "acs_migration_0034"
    url = TEST_DATABASE_URL.rsplit("/", 1)[0] + f"/{name}"
    recreate_database(name)
    cfg = alembic_config(url)
    command.upgrade(cfg, "0025")
    engine = create_engine(url)
    try:
        _populate(engine)
        before = _counts(engine)
        command.upgrade(cfg, "0033")
        command.upgrade(cfg, "0034")
        assert _counts(engine) == before
        with engine.begin() as conn:
            lead = conn.execute(text("SELECT id FROM leads LIMIT 1")).scalar_one()
            conn.execute(
                text(
                    "INSERT INTO lead_work_events (id, lead_id, number, kind, body) VALUES (gen_random_uuid(), :l, 1, 'question', 'x')"
                ),
                {"l": lead},
            )
        # What a person wrote down is never dropped in silence; an empty table goes and comes back.
        with pytest.raises(RuntimeError, match="1 recorded work events"):
            command.downgrade(cfg, "0033")
        with engine.begin() as conn:
            assert conn.execute(text("SELECT body FROM lead_work_events")).scalars().all() == ["x"]
            conn.execute(text("DELETE FROM lead_work_events"))
        command.downgrade(cfg, "0033")
        assert _counts(engine) == before
        command.upgrade(cfg, "0034")
        with engine.connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM lead_work_events")).scalar_one() == 0
    finally:
        engine.dispose()


def test_a_reply_in_the_minute_of_the_enquiry_counts(admin_client, three_leads, db, on):
    """The form records whole minutes, so an immediate reply carries a time up to a minute before the enquiry."""
    lead = three_leads[0]
    row = db.get(Lead, lead)
    row.created_at = utcnow().replace(second=40, microsecond=5) - timedelta(minutes=3)
    db.commit()
    received = row.created_at
    minute = received.replace(second=0, microsecond=0)
    early = record(
        admin_client, lead, 0, kind="reply", channel="phone", occurred_at=(minute - timedelta(seconds=1)).isoformat()
    )
    assert early.status_code == 422 and early.json()["code"] == "occurred_before_enquiry"
    saved = record(admin_client, lead, 0, kind="reply", channel="phone", occurred_at=minute.isoformat())
    assert saved.status_code in (200, 201), saved.text
    assert db.scalar(select(LeadWorkEvent.occurred_at)) == received
    assert saved.json()["first_reply"]["working_minutes"] == 0 and saved.json()["first_reply"]["elapsed_minutes"] == 0
