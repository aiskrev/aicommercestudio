"""SEO and localisation crawl of a LOCAL or TEST stack (audit phase 13). Read-only GET requests.

    docker compose -p <project> --profile test run --rm --no-deps -v "${PWD}:/repo:ro" api-tests \
        python /repo/scripts/seo_check.py http://web:3000

The checks are described in apps/api/app/control/sitecheck.py; the control panel's `python -m app.cli site-check` runs the
same ones. Output: problems grouped by kind and a JSON summary on the last line. With `--json <file>` the full report is
written as well. Absolute URLs that the site builds from SITE_URL (http://localhost:3000 on a test stack) are mapped to the
base given.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api"))

from app.control import sitecheck  # noqa: E402

LOCAL_ORIGINS = ("http://localhost:3000", "http://web:3000")


def main(base: str, output: str | None = None) -> int:
    report = sitecheck.check(base, origins=LOCAL_ORIGINS)
    for kind, items in sorted(report.findings.items()):
        print(f"\n[{kind}] {len(items)}")
        for item in items[:25]:
            print("  -", item)
        if len(items) > 25:
            print(f"  ... {len(items) - 25} more")
    summary = {
        "pages": report.pages,
        "internal_links_checked": report.links,
        "problem_kinds": {kind: len(items) for kind, items in report.findings.items()},
    }
    if output:
        Path(output).write_text(
            json.dumps(
                {**summary, "complete": report.complete, "findings": report.findings}, ensure_ascii=False, indent=1
            ),
            encoding="utf-8",
        )
    print(json.dumps(summary))
    return 1 if report.findings else 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) == 3 and args[1] == "--json":
        raise SystemExit(main(args[0], args[2]))
    if len(args) != 1:
        sys.exit(__doc__)
    raise SystemExit(main(args[0]))
