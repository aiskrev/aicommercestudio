"""The working schedule of the studio: time zone, working hours and public holidays (docs/ADMIN_CRM.md).

Everything comes from a file (`schedule.json`, or the file named by CRM_SCHEDULE_FILE), so nothing about the working
time is hidden in code: a holiday the file does not list is a normal day, and a year without holidays is reported as
missing instead of being guessed. The file is validated when it is read; a wrong one stops the call with a clear error.

Instants are stored in UTC. A calendar day and the working hours are local, and every difference is computed after the
conversion to UTC, so the day of a clock change counts its real length.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.config import get_settings
from app.models import utcnow

BUILT_IN = Path(__file__).with_name("schedule.json")
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
# A working-time interval is only ever computed over this many days (an enquiry is kept for a limited time anyway).
MAX_DAYS = 1100


class ScheduleError(ValueError):
    """The schedule file is missing or wrong; the message names what is wrong, never file contents."""


@dataclass(frozen=True)
class Holiday:
    day: date
    bg: str
    en: str


@dataclass(frozen=True)
class Schedule:
    zone: ZoneInfo
    # Seven entries, Monday first; each a tuple of (start, end) local times.
    hours: tuple[tuple[tuple[time, time], ...], ...]
    holidays: dict[date, Holiday]
    # The years whose holidays the file lists.
    years: frozenset[int]
    quotation_expiring_days: int

    def local(self, instant: datetime) -> datetime:
        return instant.astimezone(self.zone)

    def local_day(self, instant: datetime) -> date:
        return self.local(instant).date()

    def is_working_day(self, day: date) -> bool:
        return day not in self.holidays and bool(self.hours[day.weekday()])

    def _windows(self, day: date) -> Iterator[tuple[datetime, datetime]]:
        if not self.is_working_day(day):
            return
        for start, end in self.hours[day.weekday()]:
            yield (
                datetime.combine(day, start, self.zone).astimezone(UTC),
                datetime.combine(day, end, self.zone).astimezone(UTC),
            )

    def working_minutes(self, start: datetime, end: datetime) -> int:
        """Whole minutes of working time between two instants (0 when the end is not after the start)."""
        start, end = start.astimezone(UTC), end.astimezone(UTC)
        if end <= start:
            return 0
        day, last = self.local_day(start), self.local_day(end)
        last = min(last, day + timedelta(days=MAX_DAYS))
        seconds = 0.0
        while day <= last:
            for opens, closes in self._windows(day):
                seconds += max(0.0, (min(end, closes) - max(start, opens)).total_seconds())
            day += timedelta(days=1)
        return int(seconds // 60)


def _parse(raw: Any) -> Schedule:
    try:
        zone = ZoneInfo(str(raw["timezone"]))
        table = raw["working_hours"]
        if set(table) != set(WEEKDAYS):
            raise ScheduleError("working_hours must list every weekday")
        hours = []
        for name in WEEKDAYS:
            windows = [(time.fromisoformat(a), time.fromisoformat(b)) for a, b in table[name]]
            flat = [moment for window in windows for moment in window]
            if flat != sorted(set(flat)):
                raise ScheduleError(f"working_hours.{name}: the hours must be in order and must not overlap")
            hours.append(tuple(windows))
        holidays: dict[date, Holiday] = {}
        for year, entries in raw["holidays"].items():
            for entry in entries:
                day = date.fromisoformat(entry["date"])
                if day.year != int(year) or day in holidays:
                    raise ScheduleError(f"holidays.{year}: {day.isoformat()} is repeated or in another year")
                holidays[day] = Holiday(day=day, bg=str(entry["bg"]), en=str(entry["en"]))
        expiring = int(raw["quotation_expiring_days"])
        if not 0 <= expiring <= 60:
            raise ScheduleError("quotation_expiring_days must be between 0 and 60")
        years = frozenset(int(year) for year, entries in raw["holidays"].items() if entries)
    except ScheduleError:
        raise
    except (AttributeError, KeyError, TypeError, ValueError, ZoneInfoNotFoundError) as exc:
        raise ScheduleError(f"the schedule file is not valid ({type(exc).__name__})") from exc
    return Schedule(zone=zone, hours=tuple(hours), holidays=holidays, years=years, quotation_expiring_days=expiring)


@lru_cache(maxsize=4)
def load(path: str = "") -> Schedule:
    file = Path(path) if path else BUILT_IN
    try:
        raw = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ScheduleError(f"the schedule file cannot be read ({type(exc).__name__})") from exc
    return _parse(raw)


def current() -> Schedule:
    return load(get_settings().crm_schedule_file)


def today(now: datetime | None = None) -> date:
    """The calendar day in the studio's time zone, which is what a due date and a validity date mean."""
    return current().local_day(now or utcnow())
