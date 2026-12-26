"""Register of the AICS-20 programme (docs/roadmap/aics-20/TASKS.json): validation, evidence and the status page.

    python scripts/roadmap/aics20.py check                structure only; needs no private report, used by CI
    python scripts/roadmap/aics20.py check --strict       final gate: every module and scenario proven, logs present,
                                                          nothing changed after its test; exit code 1 otherwise
    python scripts/roadmap/aics20.py record <test> --log <file> --exit <code> [--result PASS] [--reason ...]
                                                          attach a finished run to a test (hash of the log and inputs)
    python scripts/roadmap/aics20.py render               rewrite STATUS_BG.md from the register

Only the standard library. Logs live outside Git in reports/aics-20/ and are referenced by path and hash.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TASK_IDS = [f"A{n:02d}" for n in range(1, 21)]
SCENARIO_IDS = [f"R{n:02d}" for n in range(1, 13)]
STATUSES = ("TODO", "IN_PROGRESS", "PARTIAL", "BLOCKED", "VERIFIED_LOCAL")
PUBLISH = ("UNKNOWN", "NOT_DEPLOYED", "EXISTING_LIVE", "DEPLOYED_UNVERIFIED", "VERIFIED_LIVE")
RESULTS = ("PASS", "FAIL", "NOT_RUN", "BLOCKED", "N/A")
TASK_TEXT = ("title", "owner", "old_behaviour", "user_goal", "next_command")
SKIP_PARTS = {"node_modules", ".next", "__pycache__", ".git", "playwright-report", "test-results", "perf-results"}


def register_path(root: Path) -> Path:
    return root / "docs" / "roadmap" / "aics-20" / "TASKS.json"


def load(root: Path) -> dict:
    return json.loads(register_path(root).read_text(encoding="utf-8"))


def _digest(path: Path) -> str:
    """Content hash that does not depend on the line endings of the checkout."""
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def input_files(root: Path, patterns: list[str]) -> list[Path]:
    found: set[Path] = set()
    for pattern in patterns:
        candidate = root / pattern
        matches = candidate.rglob("*") if candidate.is_dir() else root.glob(pattern)
        found |= {p for p in matches if p.is_file() and not SKIP_PARTS & set(p.relative_to(root).parts)}
    return sorted(found)


def inputs_hash(root: Path, patterns: list[str]) -> str:
    """Fingerprint of the tested files, new ones included. The reports themselves are never an input."""
    total = hashlib.sha256()
    for path in input_files(root, patterns):
        total.update(f"{path.relative_to(root).as_posix()}\0{_digest(path)}\n".encode())
    return total.hexdigest()


def _duplicates(values: list[str]) -> list[str]:
    return sorted(value for value, count in Counter(values).items() if count > 1)


def _ids(kind: str, found: list[str], expected: list[str]) -> list[str]:
    problems = [f"{kind} {value}: повторен ID" for value in _duplicates(found)]
    problems += [f"{kind} {value}: липсва в регистъра" for value in expected if value not in found]
    problems += [f"{kind} {value}: непознат ID" for value in dict.fromkeys(found) if value not in expected]
    return problems


def structure(data: dict) -> list[str]:
    tasks, tests, scenarios = data.get("tasks", []), data.get("tests", []), data.get("scenarios", [])
    problems = _ids("Модул", [t.get("id", "?") for t in tasks], TASK_IDS)
    problems += _ids("Сценарий", [s.get("id", "?") for s in scenarios], SCENARIO_IDS)
    problems += [f"Тест {value}: повторен ID" for value in _duplicates([t.get("id", "?") for t in tests])]

    by_test = {t.get("id"): t for t in tests}
    criteria: list[str] = []
    for task in tasks:
        tid = task.get("id", "?")
        problems += [f"{tid}: празно поле {f}" for f in TASK_TEXT if not str(task.get(f) or "").strip()]
        if task.get("status") not in STATUSES:
            problems.append(f"{tid}: непознат статус {task.get('status')}")
        if task.get("publish_status") not in PUBLISH:
            problems.append(f"{tid}: непознат статус на публикуване {task.get('publish_status')}")
        if task.get("priority") not in (1, 2, 3):
            problems.append(f"{tid}: приоритетът трябва да е 1, 2 или 3")
        problems += [f"{tid}: непозната зависимост {d}" for d in task.get("depends_on", []) if d not in TASK_IDS]
        problems += [f"{tid}: липсва {f}" for f in ("platforms", "languages", "subtasks", "criteria") if not task.get(f)]
        if task.get("status") == "BLOCKED" and not task.get("blocker"):
            problems.append(f"{tid}: BLOCKED без описан блокер")
        if task.get("status") != "TODO" and not task.get("fingerprint"):
            problems.append(f"{tid}: липсва commit или отпечатък на промяната")
        for criterion in task.get("criteria", []):
            cid = criterion.get("id", "?")
            criteria.append(cid)
            if not cid.startswith(f"{tid}.") or not str(criterion.get("text") or "").strip():
                problems.append(f"{tid}: неправилен критерий {cid}")
            linked = criterion.get("tests", [])
            problems += [f"{cid}: непознат тест {t}" for t in linked if t not in by_test]
            if task.get("status") == "VERIFIED_LOCAL":
                if not linked:
                    problems.append(f"{cid}: VERIFIED_LOCAL без доказателство")
                problems += [
                    f"{cid}: VERIFIED_LOCAL, но {t} е {by_test[t].get('result')}"
                    for t in linked
                    if t in by_test and by_test[t].get("result") not in ("PASS", "N/A")
                ]
    problems += [f"Критерий {value}: повторен ID" for value in _duplicates(criteria)]

    for item in [*tests, *scenarios]:
        name = item.get("id", "?")
        result = item.get("result")
        if result not in RESULTS:
            problems.append(f"{name}: непознат резултат {result}")
        if result != "PASS" and not str(item.get("reason") or "").strip():
            problems.append(f"{name}: {result} без мотив")
    for test in tests:
        name = test.get("id", "?")
        problems += [f"{name}: празно поле {f}" for f in ("command", "environment", "expected") if not test.get(f)]
        if test.get("result") in ("PASS", "FAIL"):
            needed = ("utc", "log", "log_sha256", "inputs", "inputs_sha256", "actual")
            problems += [f"{name}: липсва {f}" for f in needed if not test.get(f)]
            if not isinstance(test.get("exit_code"), int):
                problems.append(f"{name}: липсва exit code")
            elif (test["exit_code"] == 0) != (test["result"] == "PASS"):
                problems.append(f"{name}: резултат {test['result']} не отговаря на exit code {test['exit_code']}")
    for scenario in scenarios:
        name = scenario.get("id", "?")
        if not scenario.get("title") or not scenario.get("tests"):
            problems.append(f"{name}: липсва заглавие или тест")
        linked = [by_test[t] for t in scenario.get("tests", []) if t in by_test]
        problems += [f"{name}: непознат тест {t}" for t in scenario.get("tests", []) if t not in by_test]
        if scenario.get("result") == "PASS" and any(t.get("result") not in ("PASS", "N/A") for t in linked):
            problems.append(f"{name}: PASS, но свързан тест не е минал")
    return problems


def strict(root: Path, data: dict) -> list[str]:
    problems = [f"{t['id']}: статус {t.get('status')}, не е VERIFIED_LOCAL" for t in data.get("tasks", []) if t.get("status") != "VERIFIED_LOCAL"]
    problems += [f"{s['id']}: резултат {s.get('result')}" for s in data.get("scenarios", []) if s.get("result") != "PASS"]
    for test in data.get("tests", []):
        name = test.get("id", "?")
        if test.get("result") not in ("PASS", "FAIL"):
            continue
        log = root / str(test.get("log", ""))
        if not log.is_file():
            problems.append(f"{name}: липсва лог {test.get('log')}")
        elif _digest(log) != test.get("log_sha256"):
            problems.append(f"{name}: логът е променен след записването")
        if not input_files(root, test.get("inputs", [])):
            problems.append(f"{name}: няма входни файлове")
        elif inputs_hash(root, test["inputs"]) != test.get("inputs_sha256"):
            problems.append(f"{name}: кодът е променен след теста, пуснете го отново")
    status = register_path(root).with_name("STATUS_BG.md")
    if not status.is_file() or status.read_text(encoding="utf-8").replace("\r\n", "\n") != status_page(data):
        problems.append("STATUS_BG.md не отговаря на регистъра (render)")
    return problems


def status_page(data: dict) -> str:
    counts = Counter(t["status"] for t in data["tasks"])
    lines = [
        "# Статус на програмата AICS-20",
        "",
        "Файлът се генерира от `TASKS.json` с `python scripts/roadmap/aics20.py render`. Не го редактирайте на ръка.",
        "",
        f"Последна промяна (UTC): {data['updated_utc']} · клон `{data['branch']}` · база `{data['base_commit']}`",
        "",
        "„Проверено локално“ значи в изолирана тестова среда. Нищо от новото не е публикувано, освен ако колоната „Публично“ не казва друго.",
        "",
        "| Статус | Брой |",
        "| --- | --- |",
        *[f"| {s} | {counts.get(s, 0)} |" for s in STATUSES],
        f"| Общо | {sum(counts.values())} |",
        "",
        "| ID | Модул | Статус | Публично | Критерии с доказателство | Блокер |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    results = {t["id"]: t["result"] for t in data["tests"]}
    for task in data["tasks"]:
        proven = sum(bool(c.get("tests")) and all(results.get(t) in ("PASS", "N/A") for t in c["tests"]) for c in task["criteria"])
        lines.append(f"| {task['id']} | {task['title']} | {task['status']} | {task['publish_status']} | {proven} от {len(task['criteria'])} | {task.get('blocker') or '–'} |")
    lines += ["", "| Сценарий | Какво доказва | Резултат | Бележка |", "| --- | --- | --- | --- |"]
    lines += [f"| {s['id']} | {s['title']} | {s['result']} | {s.get('reason') or '–'} |" for s in data["scenarios"]]
    lines += ["", "| Тест | Резултат | UTC | Команда |", "| --- | --- | --- | --- |"]
    lines += [f"| {t['id']} | {t['result']} | {t.get('utc') or '–'} | `{t['command']}` |" for t in data["tests"]]
    return "\n".join(lines) + "\n"


def save(root: Path, data: dict) -> None:
    data["updated_utc"] = datetime.now(UTC).strftime("%Y-%m-%d %H:%M")
    register_path(root).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    register_path(root).with_name("STATUS_BG.md").write_text(status_page(data), encoding="utf-8", newline="\n")


def record(root: Path, args: argparse.Namespace) -> list[str]:
    data = load(root)
    test = next((t for t in data["tests"] if t["id"] == args.test), None)
    log = root / args.log
    if test is None:
        return [f"непознат тест {args.test}"]
    if not log.is_file():
        return [f"липсва лог {args.log}"]
    result = args.result or ("PASS" if args.exit == 0 else "FAIL")
    test.update(
        result=result,
        exit_code=args.exit,
        utc=datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        log=Path(args.log).as_posix(),
        log_sha256=_digest(log),
        inputs_sha256=inputs_hash(root, test["inputs"]),
        actual=args.actual or test.get("actual") or "",
        reason=args.reason or "",
    )
    save(root, data)
    return []


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--root", type=Path, default=ROOT)
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("check")
    check.add_argument("--strict", action="store_true")
    commands.add_parser("render")
    rec = commands.add_parser("record")
    rec.add_argument("test")
    rec.add_argument("--log", required=True)
    rec.add_argument("--exit", type=int, required=True)
    rec.add_argument("--result", choices=RESULTS)
    rec.add_argument("--actual")
    rec.add_argument("--reason")
    args = parser.parse_args(argv)

    if args.command == "render":
        save(args.root, load(args.root))
        return 0
    if args.command == "record":
        problems = record(args.root, args)
    else:
        data = load(args.root)
        problems = structure(data)
        if args.strict:
            problems += strict(args.root, data)
    for problem in problems:
        print(f"FAIL {problem}")
    print(f"{len(problems)} проблема" if problems else "OK")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
