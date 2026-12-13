#!/usr/bin/env python3
"""F6 guard: the 13th/14th axis arithmetic exists in exactly one place.

`shared/rules/axis-scores.js` is the only copy of the Tolerance and Certainty
formulas. This check fails when a consumer starts carrying its own copy again:

  - scripts/build_precomputed.js must require the shared module and must not
    accumulate a weighted sum itself;
  - theocompass-api/src/axis-scores.ts must delegate to it;
  - theocompass-api/src/index.ts must not re-introduce the inline tolerance
    loop that F6 removed.

Exit 0 when one formula, several consumers. Exit 1 with the offending file and
line otherwise. Dependency-free; run with any python3.
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHARED = "shared/rules/axis-scores.js"

# The two axis adapters in the precompute engine must only shape data; the
# arithmetic itself may not appear inside them.
PRECOMPUTE = "scripts/build_precomputed.js"
PRECOMPUTE_FUNCTIONS = ("computeToleranceScore", "computeCertaintyScore")


def function_body(text, name):
    match = re.search(r"function " + name + r"\([\s\S]*?\n\}", text)
    return match.group(0) if match else None


def main():
    problems = []

    precompute = ROOT / PRECOMPUTE
    if not precompute.exists():
        problems.append(f"{PRECOMPUTE}: missing")
    else:
        text = precompute.read_text(encoding="utf-8")
        if "'axis-scores.js'" not in text or "toleranceScore(samples)" not in text:
            problems.append(f"{PRECOMPUTE}: no longer imports the shared axis module")
        for name in PRECOMPUTE_FUNCTIONS:
            body = function_body(text, name)
            if body is None:
                problems.append(f"{PRECOMPUTE}: {name} is gone")
                continue
            for pattern in (r"weightedSum\s*\+=", r"\*\s*\(100\s*/\s*3\)", r"Math\.pow\(Math\.abs\("):
                if re.search(pattern, body):
                    problems.append(
                        f"{PRECOMPUTE}: {name} carries its own axis arithmetic "
                        f"({pattern!r}); use {SHARED}"
                    )

        for name in ("toleranceImportance(", "certaintyImportance("):
            if name not in text:
                problems.append(
                    f"{PRECOMPUTE}: no longer uses the shared {name[:-1]} amplitude (F17)"
                )
        for name in ("certAmp", "tolAmp"):
            if f"function {name}(" in text:
                problems.append(
                    f"{PRECOMPUTE}: re-introduced its own {name} amplitude; use {SHARED}"
                )

    wrapper = ROOT / "theocompass-api/src/axis-scores.ts"
    if not wrapper.exists():
        problems.append("theocompass-api/src/axis-scores.ts: missing")
    else:
        text = wrapper.read_text(encoding="utf-8")
        if SHARED not in text:
            problems.append(f"theocompass-api/src/axis-scores.ts: no longer imports {SHARED}")
        for name in ("certaintyScore(", "toleranceScore("):
            if name not in text:
                problems.append(f"theocompass-api/src/axis-scores.ts: no longer delegates to {name}")
        if "weightedSum +=" in text:
            problems.append("theocompass-api/src/axis-scores.ts: carries its own axis arithmetic")

    worker = ROOT / "theocompass-api/src/index.ts"
    if not worker.exists():
        problems.append("theocompass-api/src/index.ts: missing")
    else:
        text = worker.read_text(encoding="utf-8")
        if "computeToleranceAxis(" not in text:
            problems.append("theocompass-api/src/index.ts: no longer uses computeToleranceAxis")
        for pattern in (r"tolWeightedSum\s*\+=", r"Math\.pow\(Math\.abs\(tVal"):
            if re.search(pattern, text):
                problems.append(
                    "theocompass-api/src/index.ts: re-introduced the inline 13th-axis loop; "
                    f"use {SHARED}"
                )

    if problems:
        for message in problems:
            print(f"FAIL {message}")
        return 1

    print(
        f"ok: one axis formula in {SHARED} "
        f"({PRECOMPUTE}, theocompass-api/src/axis-scores.ts, theocompass-api/src/index.ts checked)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
