# Monthly value report for support

A report for one organisation and one calendar month (Europe/Sofia): what was done, what was measured, and what nobody
measured. Staff prepare it, a person approves it, and only then the client reads it in the read-only portal. It lives in
the AI operations platform ([AI_OPERATIONS_PORTAL.md](AI_OPERATIONS_PORTAL.md)) and adds no other user system.

**Off by default.** The staff routes and the tab need the module `reports` in `OPS_MODULES` (not in the default list). The
client side also needs `CLIENT_PORTAL_ENABLED`, whose release conditions do not change
([CLIENT_PORTAL.md](CLIENT_PORTAL.md)). While the module is off, its routes answer 404 and no page links to them.

## What a number carries

Every metric has a definition (`apps/web/src/i18n/value-report.ts`), a state, a unit, a source, the days that were watched,
the date of its newest record and, where it is a share, its numerator and denominator. Money also carries a currency.

| State | Meaning | Value |
| --- | --- | --- |
| `measured` | the named source watched the whole month | shown |
| `partial` | known, but not for the whole month or without a declared source; the reason is named | shown with the reason |
| `not_measured` | nobody watched | empty, written as "Not measured" |
| `no_denominator` | watched, but there was nothing to divide by | empty, written in words |

* "0 incidents" needs a declared monitoring source for the month. Without one the metric is not measured, or partial when
  incidents were recorded anyway.
* Availability exists only with a named source and the minutes it observed. It is rounded down to two decimals, so a
  month with a lost minute never reads 100%.
* Amounts in different currencies are never added or converted. Runs without a rate make a cost partial.
* A report made from synthetic records, and every report of a demo organisation, is marked as example data. Such records
  can be created only in a demo organisation, which has no client access.
* A run is counted once by its external id. A run or incident recorded after the report was prepared is late data: staff
  see the count and must prepare the report again before they approve it.
* Execution records are kept for 90 days by default (`ops-retention`). A month whose records are already deleted is
  partial, with that reason. A correction made then keeps the run numbers of the approved version and adds only the
  runs recorded after it. Without an approved version, a share of reviewed results that the remaining runs cannot
  support is "not measured".

What the platform cannot know (tasks, checks, other costs, minutes of availability, reviews by a person) is entered by
staff with a reference and a date. A list that is not confirmed as complete is "not measured"; a confirmed empty list
means "none". Text that looks like markup or a secret is refused.

## Life of a report

`draft` → `approved` → `superseded`, one draft and one approved version per organisation and month.

* Preparing again reads the records again. The same facts change nothing; the first covered day, which moves daily once
  records are being deleted, does not count as a change.
* Approval is refused for a month that has not ended (`ops_report_month_open`), for a draft older than the records
  (`ops_report_outdated`) and for a version someone else changed (`ops_stale`).
* An approved version is never edited; a database trigger keeps its content. A correction needs a reason, becomes the
  next version and, once approved, marks the earlier one as superseded. The client can read both, and the old one says
  that it was replaced.

| Permission | Owner | Admin | Operator | Reviewer | Viewer |
| --- | :-: | :-: | :-: | :-: | :-: |
| `reports.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `reports.write` (prepare, enter data, correct) | ✓ | ✓ | ✓ | – | – |
| `reports.approve` | ✓ | ✓ | – | ✓ | – |

An owner or administrator may approve a report they prepared; both names are recorded. A stricter rule is a business
decision.

## The public example

The page AI Managed Services shows an example built from invented records by the same function that makes the real reports.
It is labelled as example data outside and inside the closed part. The output is stored twice, and
`scripts/test.ps1` checks that the copies are equal:

* `apps/api/tests/fixtures/value-report.example.json` (compared with the function in `test_value_report.py`);
* `apps/web/src/lib/value-report-example.json`.

## Files and tests

* API: `app/ops/value_report.py` (rules, no database), `app/ops/reports.py`, routes in `app/routers/ops_platform.py` and
  `app/routers/portal.py`, migration `0037` (`ops_value_reports`, under row-level security).
* Web: `components/admin/ops/ReportsTab.tsx`, `components/portal/PortalReports.tsx`, `components/reports/`.
* `apps/api/tests/test_value_report.py`, `apps/api/tests/test_migration_delivery_reports.py`,
  `apps/web/src/lib/value-report.test.ts`, `apps/web/src/components/reports/value-report.test.tsx`,
  `apps/web/e2e/tests/value-report.spec.ts` and, on the stack with the portal on, `portal.spec.ts`.
