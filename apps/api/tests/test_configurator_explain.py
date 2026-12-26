"""Explanation of a configuration: reasons, price drivers, open questions and comparison scopes (app/configurator)."""

from __future__ import annotations

import itertools
import json
import re

import pytest
from sqlalchemy import func, select

from app import pricing
from app.config import get_settings
from app.configurator import explain, model
from app.configurator.schemas import AnswersIn
from app.models import Lead
from tests.test_configurator import BASE, V, answers, store, submission


def explained(**overrides) -> tuple[model.Answers, model.Review, explain.Explanation]:
    value = AnswersIn(**answers(**overrides)).to_model()
    review = model.review(value)
    return value, review, explain.explain(value, review)


def drivers(result: explain.Explanation) -> dict[str, explain.Driver]:
    return {driver.key: driver for driver in result.drivers}


@pytest.fixture
def enabled(monkeypatch):
    monkeypatch.setattr(get_settings(), "project_configurator_enabled", True)


@pytest.fixture
def new_prices(monkeypatch):
    """The published schedule changes while a visitor reads a guide."""
    changed = pricing.schedule().model_copy(update={"version": "2027-01-15.1"})
    return lambda: monkeypatch.setattr(pricing, "schedule", lambda: changed)


# --- Every allowed combination ----------------------------------------------------------------------------


def _combinations():
    """Every allowed combination of the scope answers, and every pair of features and care options per type."""
    m = model.MODEL
    flags = (False, True)
    for kind, pages, products, languages, build, content, migration, branding, design, interactive in itertools.product(
        m["project_types"],
        m["pages"],
        m["products"],
        m["languages"],
        m["build"],
        flags,
        flags,
        m["branding"],
        m["design_level"],
        flags,
    ):
        yield answers(
            project_type=kind,
            pages=pages,
            products=products,
            languages=languages,
            build=build,
            content_migration=content,
            store_migration=migration,
            branding=branding,
            design_level=design,
            interactive_elements=interactive,
        )
    base = {
        "landing_page": {"pages": "one"},
        "business_website": {},
        "online_store": {"products": "up_to_50"},
        "custom_application": {"products": "none"},
    }
    for kind, extra in base.items():
        allowed = [name for name in m["features"] if name not in m["unavailable_features"][kind]]
        chosen = [(), tuple(allowed), *itertools.combinations(allowed, 1), *itertools.combinations(allowed, 2)]
        for features in chosen:
            yield answers(project_type=kind, features=list(features), **extra)
        for size in range(len(m["operations"]) + 1):
            for operations in itertools.combinations(m["operations"], size):
                yield answers(project_type=kind, operations=list(operations), accessibility=True, **extra)


def test_every_allowed_combination_is_explained_from_the_same_rules():
    checked = 0
    for raw in _combinations():
        value = model.Answers(**{**raw, "features": tuple(raw["features"]), "operations": tuple(raw["operations"])})
        if model.violations(value):
            continue
        review = model.review(value)
        result = explain.explain(value, review)
        found = drivers(result)

        assert result.why, raw
        assert set(result.why) <= {*explain.WHY_KEYS, *(f"feature:{name}" for name in model.MODEL["features"])}
        assert len(found) == len(result.drivers), raw  # nothing is named twice
        assert set(found) <= set(explain.DRIVER_KEYS)
        assert result.open_questions and set(result.open_questions) <= set(explain.OPEN_QUESTION_KEYS)

        # Every choice is explained once, and nothing appears that was not chosen.
        assert {key for key in found if key.startswith("feature:")} == {f"feature:{name}" for name in value.features}
        assert {key for key in found if key.startswith("operation:")} == {
            f"operation:{name}" for name in value.operations
        }
        # Every priced line has exactly one driver that brings it, every unpriced requirement is named.
        assert sorted(d.item for d in result.drivers if d.effect == "published") == sorted(
            item.key for item in review.items if item.band
        )
        for key in review.unpriced:
            name = {"package_scope": "package", "care_for_application": "operation:maintenance"}.get(key, key)
            assert found[name].effect == "assessment", (key, raw)

        minimal, extended = result.scopes
        assert (minimal.key, extended.key) == ("minimal", "extended")
        assert not minimal.added and not extended.removed  # one only takes away, the other only adds
        for scope in result.scopes:
            assert scope.review == model.review(scope.answers)
            for name in ("project_type", "pages", "products", "languages", "build", "content_migration"):
                assert getattr(scope.answers, name) == getattr(value, name)
            for name in ("store_migration", "branding", "accessibility", "timeline", "budget_range"):
                assert getattr(scope.answers, name) == getattr(value, name)
        checked += 1
    assert checked > 2000


# --- Named cases ------------------------------------------------------------------------------------------


def test_the_model_file_lists_every_key_and_only_known_additions():
    assert len(set(explain.DRIVER_KEYS)) == len(explain.DRIVER_KEYS)
    assert set(model.MODEL["extended_scope"]) == set(model.MODEL["project_types"])
    for kind, additions in model.MODEL["extended_scope"].items():
        assert set(additions["features"]) <= set(model.MODEL["features"]) - set(
            model.MODEL["unavailable_features"][kind]
        )
        assert set(additions["operations"]) <= set(model.MODEL["operations"])


def test_a_store_says_which_conditions_need_the_complete_package():
    _, review, small = explained(project_type="online_store", products="up_to_50")
    assert review.package == "store_setup" and small.why == ("type_online_store", "small_standard_store")
    _, review, erp = explained(project_type="online_store", products="up_to_50", features=["erp"])
    assert review.package == "store_complete" and erp.why == ("type_online_store", "feature:erp")
    assert drivers(erp)["feature:erp"] == explain.Driver("feature:erp", "published", "integrations", True)
    # With two causes, giving up one of them does not bring the smaller package back.
    _, _, both = explained(project_type="online_store", products="up_to_500", features=["erp"])
    assert both.why == ("type_online_store", "catalogue_over_50", "feature:erp")
    assert not drivers(both)["feature:erp"].switches_package
    assert not drivers(both)["catalogue_over_50"].switches_package


def test_two_features_of_one_service_are_priced_once():
    _, review, result = explained(features=["crm", "erp"])
    assert [item.key for item in review.items] == ["business_website", "integrations"]
    found = drivers(result)
    assert (found["feature:crm"].effect, found["feature:crm"].item) == ("published", "integrations")
    assert (found["feature:erp"].effect, found["feature:erp"].item) == ("shared", "integrations")


def test_included_unpriced_and_third_party_choices_are_told_apart():
    _, _, result = explained(
        project_type="online_store",
        products="up_to_50",
        features=["payments", "blog"],
        operations=["hosting", "maintenance", "backups"],
    )
    effects = {key: driver.effect for key, driver in drivers(result).items()}
    assert effects == {
        "package": "assessment",  # the starter store has no approved price
        "feature:payments": "included",
        "feature:blog": "assessment",
        "operation:hosting": "third_party",
        "operation:maintenance": "published",
        "operation:backups": "assessment",
    }
    _, _, app = explained(project_type="custom_application", operations=["maintenance"])
    assert drivers(app)["operation:maintenance"].effect == "assessment"
    _, _, website = explained(interactive_elements=True)
    assert drivers(website)["interactive_elements"].effect == "included"


@pytest.mark.parametrize(
    ("overrides", "expected"),
    [
        ({"project_type": "online_store", "products": "up_to_50"}, {"product_data", "stock_source", "payment_terms"}),
        ({"content_migration": True}, {"content_migration_volume", "access"}),
        ({"features": ["erp"]}, {"integration_api", "stock_source", "access"}),
        ({"languages": "two"}, {"translations"}),
        ({"features": ["customer_accounts", "user_dashboard"]}, {"user_roles"}),
        ({"project_type": "custom_application"}, {"user_roles"}),
        ({"operations": ["maintenance"]}, {"support_scope"}),
        ({"operations": ["hosting"]}, {"support_owner"}),
        ({"timeline": "asap"}, {"deadline"}),
        ({"features": ["ai_assistant"]}, {"ai_data_and_review"}),
        ({"features": ["crm", "erp", "payments"], "budget_range": "under_2500"}, {"budget_or_scope"}),
    ],
)
def test_the_open_questions_follow_the_dependencies(overrides, expected):
    _, _, result = explained(**overrides)
    assert expected <= set(result.open_questions)


def test_a_small_flexible_website_asks_only_what_always_has_to_be_asked():
    assert explained()[2].open_questions == ("content_source", "support_owner")


def test_the_scopes_change_only_optional_choices_and_name_each_of_them():
    value, _, result = explained(
        languages="two",
        content_migration=True,
        design_level="bespoke",
        accessibility=True,
        features=["seo", "blog"],
        operations=["maintenance"],
    )
    minimal, extended = result.scopes
    assert minimal.removed == ("feature:blog", "feature:seo", "bespoke_design", "operation:maintenance")
    assert minimal.answers.features == () and minimal.answers.accessibility is True
    assert {"additional_languages", "content_migration", "accessibility_requirements"} <= set(minimal.review.unpriced)
    assert extended.added == ("feature:cms", "feature:analytics", "operation:security")
    assert set(value.features) < set(extended.answers.features)
    assert minimal.review.one_time_from <= extended.review.one_time_from


def test_an_offer_that_left_the_schedule_is_assessed_and_never_free(monkeypatch):
    real = pricing.band
    monkeypatch.setattr(pricing, "band", lambda group, key: None if key == "business_websites" else real(group, key))
    _, review, result = explained(features=["seo"])
    assert review.primary_priced is False and "package_scope" in review.unpriced
    assert drivers(result)["package"].effect == "assessment"
    monkeypatch.setattr(pricing, "band", lambda group, key: None if group == "care_plan" else real(group, key))
    _, review, result = explained(operations=["maintenance"])
    assert drivers(result)["operation:maintenance"].effect == "assessment"
    assert "unpriced_requirements" in review.review_reasons


def test_every_line_without_a_price_is_also_named_as_unpriced(monkeypatch):
    chosen = {
        "project_type": "online_store",
        "products": "up_to_500",
        "features": ["payments", "invoicing", "crm", "erp", "seo", "ai_assistant"],
        "operations": ["maintenance", "security", "support"],
    }
    _, priced, _ = explained(**chosen)
    assert priced.unpriced == ("operation:support",)
    real = pricing.band
    gone = {"integrations", "commerce", "security"}
    monkeypatch.setattr(pricing, "band", lambda group, key: None if key in gone else real(group, key))
    _, review, result = explained(**chosen)
    assert {item.reason for item in review.items if item.band is None} <= set(review.unpriced)
    # Every feature that leads to the service without a price is named, though it is one line.
    assert review.unpriced == (
        "feature:invoicing",
        "feature:crm",
        "feature:erp",
        "operation:maintenance",
        "operation:security",
        "operation:support",
    )
    assert set(review.unpriced) <= set(model.UNPRICED_KEYS) and "unpriced_requirements" in review.review_reasons
    found = drivers(result)
    assert all(found[key].effect == "assessment" for key in review.unpriced)
    assert found["feature:invoicing"].item == "integrations" and found["operation:maintenance"].item == "commerce"
    left = [item for item in priced.items if item.key not in gone]
    assert review.one_time_from == sum(item.band.from_ for item in left if not item.band.recurring)
    assert review.monthly_from == sum(item.band.from_ for item in left if item.band.recurring)


# --- The API ----------------------------------------------------------------------------------------------


def test_the_review_response_carries_the_explanation_without_delivery_times(client, enabled, db):
    body = {"model_version": V, "answers": store(features=["erp"], operations=["maintenance"], timeline="asap")}
    response = client.post(f"{BASE}/review", json=body)
    assert response.status_code == 200, response.text
    explanation = response.json()["explanation"]
    assert set(explanation) == {"why", "drivers", "open_questions", "scopes"}
    assert explanation["why"] == ["type_online_store", "feature:erp"]
    minimal, extended = explanation["scopes"]
    assert minimal["package"] == "store_setup" and minimal["totals"]["primary_priced"] is False
    assert minimal["items"][0]["band"] is None
    assert extended["package"] == "store_complete"
    assert extended["items"][0]["band"]["from"] == pricing.band("service", "store_development").from_
    assert "deadline" in explanation["open_questions"]  # asked, not promised
    assert not re.search(r"\b(days?|weeks?|дни|седмиц)", json.dumps(explanation, ensure_ascii=False))
    assert db.scalar(select(func.count()).select_from(Lead)) == 0


def test_the_lead_keeps_the_plain_review(client, enabled, db):
    assert client.post(f"{BASE}/submissions", json=submission()).status_code == 201
    assert "explanation" not in db.scalar(select(Lead)).service_details["review"]


def test_a_request_based_on_older_prices_is_refused_until_the_new_guide_is_read(client, enabled, db, new_prices):
    seen = pricing.schedule().version
    first = submission(schedule_version=seen)
    accepted = client.post(f"{BASE}/submissions", json=first)
    assert accepted.status_code == 201
    new_prices()
    stale = client.post(f"{BASE}/submissions", json=submission(schedule_version=seen))
    assert stale.status_code == 409 and stale.json()["code"] == "price_schedule_changed"
    # A retry of the request that was already stored still gets its reference.
    again = client.post(f"{BASE}/submissions", json=first)
    assert again.status_code == 200 and again.json()["reference"] == accepted.json()["reference"]
    assert client.post(f"{BASE}/submissions", json=submission(schedule_version="2027-01-15.1")).status_code == 201
    assert client.post(f"{BASE}/submissions", json=submission()).status_code == 201  # an older page names none
    assert db.scalar(select(func.count()).select_from(Lead)) == 3


def test_switching_off_between_two_steps_answers_404_and_stores_nothing(client, enabled, db, monkeypatch):
    body = {"model_version": V, "answers": answers()}
    assert client.post(f"{BASE}/review", json=body).status_code == 200
    monkeypatch.setattr(get_settings(), "project_configurator_enabled", False)
    assert client.post(f"{BASE}/review", json=body).status_code == 404
    assert client.post(f"{BASE}/submissions", json=submission()).status_code == 404
    assert db.scalar(select(func.count()).select_from(Lead)) == 0
