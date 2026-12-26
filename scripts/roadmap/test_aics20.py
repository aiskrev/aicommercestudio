"""The register gate must fail for the right reasons: every case works on a temporary copy (scenario R12)."""

from __future__ import annotations

import contextlib
import copy
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import aics20


def clean_register() -> dict:
    """A small finished register: twenty modules, twelve scenarios, one test for everything."""
    return {
        "updated_utc": "2026-01-01 00:00",
        "branch": "test",
        "base_commit": "0000000",
        "tasks": [
            {
                "id": tid,
                "title": f"Модул {tid}",
                "owner": "тест",
                "priority": 1,
                "depends_on": [],
                "status": "VERIFIED_LOCAL",
                "publish_status": "NOT_DEPLOYED",
                "platforms": ["web"],
                "languages": ["bg", "en"],
                "old_behaviour": "преди",
                "user_goal": "цел",
                "subtasks": ["стъпка"],
                "criteria": [{"id": f"{tid}.1", "text": "критерий", "tests": [f"T-{tid}"]}],
                "fingerprint": "commit 1",
                "next_command": "няма",
                "blocker": "",
            }
            for tid in aics20.TASK_IDS
        ],
        "tests": [
            {
                "id": f"T-{tid}",
                "command": "run",
                "environment": "test",
                "expected": "минава",
                "inputs": [f"src/{tid}.txt"],
                "result": "NOT_RUN",
                "reason": "още не е пускан",
            }
            for tid in aics20.TASK_IDS
        ],
        "scenarios": [
            {"id": rid, "title": "сценарий", "tests": ["T-A01"], "result": "PASS", "reason": ""} for rid in aics20.SCENARIO_IDS
        ],
    }


class RegisterGate(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        aics20.register_path(self.root).parent.mkdir(parents=True)
        (self.root / "src").mkdir()
        (self.root / "reports").mkdir()
        self.write(clean_register())
        for tid in aics20.TASK_IDS:
            (self.root / "src" / f"{tid}.txt").write_text(tid, encoding="utf-8")
            (self.root / "reports" / f"{tid}.log").write_text("ok", encoding="utf-8")
            code, _ = self.run_gate("record", f"T-{tid}", "--log", f"reports/{tid}.log", "--exit", "0", "--actual", "минава")
            self.assertEqual(code, 0)

    def write(self, data: dict) -> None:
        aics20.register_path(self.root).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    def run_gate(self, *args: str) -> tuple[int, str]:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = aics20.main(["--root", str(self.root), *args])
        return code, out.getvalue()

    def change(self, edit) -> None:
        data = copy.deepcopy(aics20.load(self.root))
        edit(data)
        self.write(data)

    def refused(self, reason: str, *args: str) -> None:
        code, text = self.run_gate("check", *args)
        self.assertEqual(code, 1, text)
        self.assertIn(reason, text)

    def test_the_finished_register_passes(self) -> None:
        self.assertEqual(self.run_gate("check", "--strict"), (0, "OK\n"))

    def test_missing_module(self) -> None:
        self.change(lambda d: d["tasks"].pop())
        self.refused("A20: липсва")

    def test_duplicated_module(self) -> None:
        self.change(lambda d: d["tasks"].append(copy.deepcopy(d["tasks"][7])))
        self.refused("A08: повторен ID")

    def test_forged_result(self) -> None:
        def edit(d: dict) -> None:
            d["tests"][2].update(result="PASS", exit_code=1)

        self.change(edit)
        self.refused("T-A03: резултат PASS не отговаря на exit code 1")

    def test_verified_without_a_passing_test(self) -> None:
        self.change(lambda d: d["tests"][2].update(result="NOT_RUN", reason="няма телефон"))
        self.refused("A03.1: VERIFIED_LOCAL, но T-A03 е NOT_RUN")

    def test_verified_without_evidence(self) -> None:
        self.change(lambda d: d["tasks"][2]["criteria"][0].update(tests=[]))
        self.refused("A03.1: VERIFIED_LOCAL без доказателство")

    def test_code_changed_after_the_test(self) -> None:
        (self.root / "src" / "A04.txt").write_text("ново", encoding="utf-8")
        self.assertEqual(self.run_gate("check")[0], 0)
        self.refused("T-A04: кодът е променен след теста", "--strict")

    def test_a_new_file_also_counts_as_a_change(self) -> None:
        self.change(lambda d: d["tests"][3].update(inputs=["src"], inputs_sha256=aics20.inputs_hash(self.root, ["src"])))
        self.run_gate("render")
        self.assertEqual(self.run_gate("check", "--strict")[0], 0)
        (self.root / "src" / "new.txt").write_text("нов", encoding="utf-8")
        self.refused("T-A04: кодът е променен след теста", "--strict")

    def test_missing_log(self) -> None:
        (self.root / "reports" / "A03.log").unlink()
        self.assertEqual(self.run_gate("check")[0], 0)  # the public check never needs the private reports
        self.refused("T-A03: липсва лог", "--strict")

    def test_changed_log(self) -> None:
        (self.root / "reports" / "A03.log").write_text("подменен", encoding="utf-8")
        self.refused("T-A03: логът е променен", "--strict")

    def test_unfinished_module_fails_only_the_final_gate(self) -> None:
        self.change(lambda d: d["tasks"][0].update(status="PARTIAL"))
        self.run_gate("render")
        self.assertEqual(self.run_gate("check")[0], 0)
        self.refused("A01: статус PARTIAL", "--strict")

    def test_status_page_must_match(self) -> None:
        self.change(lambda d: d["tasks"][0].update(title="Друго"))
        self.refused("STATUS_BG.md не отговаря", "--strict")

    def test_blocked_and_failed_need_a_reason(self) -> None:
        self.change(lambda d: (d["tasks"][0].update(status="BLOCKED"), d["tests"][0].update(result="BLOCKED", reason="")))
        self.refused("A01: BLOCKED без описан блокер")
        self.refused("T-A01: BLOCKED без мотив")

    def test_scenario_cannot_pass_with_a_failed_test(self) -> None:
        self.change(lambda d: d["tests"][0].update(result="FAIL", exit_code=1, reason="грешка"))
        self.refused("R01: PASS, но свързан тест не е минал")


if __name__ == "__main__":
    unittest.main()
