# Verify queue totals without starting a browser or contacting Manuscript Central.
# The parser accepts single and multiple picker ranges with ordinary whitespace.
# Malformed ranges must fail without exponential regular-expression backtracking.
# The adversarial regression runs in a real subprocess with a bounded timeout.
# All examples are invented queue text; make mc-watch-test runs this module.
import subprocess
import sys
from pathlib import Path

import pytest
from mc_queue import queue_total


@pytest.mark.parametrize(("text", "total"), [
    ("Manuscripts 1-10 of 14", 14),
    ("Manuscripts\n1 - 10\n11-14\nof 14", 14),
    ("Manuscripts 0-0 of 0", 0),
    ("Manuscripts 1-10", None),
    ("Manuscripts 1-1020-30 of 40", None),
])
def test_queue_total(text, total):
    assert queue_total(text) == total


def test_malformed_ranges_finish_promptly():
    result = subprocess.run(
        [sys.executable, "-c", "import sys; from mc_queue import queue_total; print(queue_total(sys.stdin.read()))"],
        input="Manuscripts 9-" + "999-" * 10000 + "of 10",
        text=True, capture_output=True, timeout=3, check=True,
        cwd=Path(__file__).parent,
    )
    assert result.stdout.strip() == "None"
