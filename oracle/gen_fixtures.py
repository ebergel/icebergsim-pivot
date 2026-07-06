"""Golden fixture generator (BUILD_PLAN 3.3/3.4).

datasets + specs (spec/cases.yaml) -> spec/goldens/*.json, plus the seeded
synthetic dataset spec/fixtures/synth5k.csv and the 12 seeded B2 specs
(spec/goldens/b2_specs.json). Frozen means byte-identical: `--check` recomputes
everything and fails on any drift (CI job).

Self-checks before writing anything:
  * the oracle's worked8_report grid must equal the hand-verified SPEC 2.5
    table encoded inline in cases.yaml (A1);
  * the oracle's worked12 grid must equal the dual-derivation values encoded
    inline in cases.yaml (A2) — the freeze condition of BUILD_PLAN 3.4.

Never imports perspective (oracle independence).
"""

from __future__ import annotations

import argparse
import datetime
import json
import math
import random
import sys
from pathlib import Path
from typing import Any

import yaml

from semantics import compute_grid, read_dataset

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "spec" / "fixtures"
GOLDENS = ROOT / "spec" / "goldens"
CASES_YAML = ROOT / "spec" / "cases.yaml"
ANC = ROOT / "apps" / "explorer" / "public" / "data" / "anc.csv.gz"

SEED = 20260706
TOL = 1e-9


def dumps(obj: Any) -> bytes:
    return (json.dumps(obj, sort_keys=True, indent=1) + "\n").encode("utf-8")


# ---------------------------------------------------------------------------
# synth5k (B2 dataset)
# ---------------------------------------------------------------------------


def gen_synth5k() -> bytes:
    """5,000 rows: numeric, categorical, yes/no, dates, bools, ~10% nulls.

    Uses only random.Random.random() so the byte stream is stable across
    Python versions (the oracle env is additionally uv-locked).
    """
    r = random.Random(SEED)

    def pick(options: list[str]) -> str:
        return options[int(r.random() * len(options)) % len(options)]

    def maybe_null(value: str, p: float) -> str:
        return "" if r.random() < p else value

    base = datetime.date(2023, 1, 1).toordinal()
    lines = ["region,product,channel,qty,price,happy,signup,active,score"]
    for _ in range(5000):
        region = pick(["North", "South", "East", "West"])
        product = maybe_null(pick(["P1", "P2", "P3", "P4", "P5", "P6"]), 0.05)
        channel = maybe_null(pick(["online", "store", "phone"]), 0.10)
        qty = maybe_null(str(int(r.random() * 51) % 51), 0.10)
        price = maybe_null(f"{r.random() * 500:.2f}", 0.10)
        happy = maybe_null(pick(["Yes", "No"]), 0.10)
        signup = maybe_null(
            datetime.date.fromordinal(base + int(r.random() * 730)).isoformat(),
            0.10,
        )
        active = maybe_null(pick(["true", "false"]), 0.10)
        score = maybe_null(f"{r.random() * 10 - 5:.6f}", 0.10)
        lines.append(
            ",".join(
                [region, product, channel, qty, price, happy, signup, active, score]
            )
        )
    return ("\n".join(lines) + "\n").encode("utf-8")


# ---------------------------------------------------------------------------
# B2 seeded specs
# ---------------------------------------------------------------------------


def gen_b2_specs() -> list[dict[str, Any]]:
    r = random.Random(SEED + 1)
    cats = ["region", "product", "channel"]
    nums = ["qty", "price", "score"]

    def pick(options: list[Any]) -> Any:
        return options[int(r.random() * len(options)) % len(options)]

    def sample(options: list[Any], k: int) -> list[Any]:
        pool = list(options)
        out: list[Any] = []
        for _ in range(k):
            v = pick(pool)
            pool.remove(v)
            out.append(v)
        return out

    def rand_measures() -> list[dict[str, Any]]:
        kinds = ["count", "agg", "rate", "n_of_N"]
        n = 1 + int(r.random() * 3) % 3
        out = []
        seen: set[str] = set()
        while len(out) < n:
            kind = pick(kinds)
            if kind == "count":
                m: dict[str, Any] = {"kind": "count"}
            elif kind == "agg":
                m = {
                    "kind": "agg",
                    "column": pick(nums),
                    "agg": pick(
                        ["sum", "avg", "min", "max", "median", "distinct count"]
                    ),
                }
            else:
                m = {"kind": kind, "column": "happy"}
            key = json.dumps(m, sort_keys=True)
            if key not in seen:
                seen.add(key)
                out.append(m)
        return out

    def rand_filters() -> list[dict[str, Any]]:
        n = int(r.random() * 3) % 3  # 0..2
        out = []
        for _ in range(n):
            choice = int(r.random() * 6) % 6
            if choice == 0:
                out.append(
                    {"column": "region", "op": "==", "value": pick(["North", "South", "East", "West"])}
                )
            elif choice == 1:
                out.append({"column": "qty", "op": ">", "value": int(r.random() * 40)})
            elif choice == 2:
                out.append(
                    {"column": "price", "op": "<=", "value": round(50 + r.random() * 400, 2)}
                )
            elif choice == 3:
                out.append({"column": "happy", "op": "is not null"})
            elif choice == 4:
                out.append(
                    {"column": "channel", "op": "in", "value": sorted(sample(["online", "store", "phone"], 2))}
                )
            else:
                out.append(
                    {"column": "product", "op": "!=", "value": pick(["P1", "P2", "P3", "P4", "P5", "P6"])}
                )
        return out

    specs = []
    for i in range(12):
        n_group = int(r.random() * 4) % 4 if i > 1 else (i + 1)  # 0..3
        remaining = [c for c in cats]
        group_by = sample(remaining, min(n_group, 3))
        remaining = [c for c in cats if c not in group_by]
        n_split = int(r.random() * 3) % 3  # 0..2
        split_by = sample(remaining, min(n_split, len(remaining)))
        specs.append(
            {
                "id": f"b2_{i:02d}",
                "groupBy": group_by,
                "splitBy": split_by,
                "measures": rand_measures(),
                "filters": rand_filters(),
            }
        )
    return specs


# ---------------------------------------------------------------------------
# self-checks (A1 / A2 freeze conditions)
# ---------------------------------------------------------------------------


def _close(a: float | int | None, b: float | int | None) -> bool:
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, int) and isinstance(b, int):
        return a == b
    fa, fb = float(a), float(b)
    return math.isclose(fa, fb, rel_tol=TOL, abs_tol=1e-12)


def _grid_lookup(grid: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """Flatten a golden grid into 'kind:path' -> [cell per measure]."""
    out: dict[str, list[dict[str, Any]]] = {}
    for ri, rp in enumerate(grid["rowPaths"]):
        out["row:" + "|".join(str(c) for c in rp)] = grid["totals"]["row"][ri]
        for ci, cp in enumerate(grid["colPaths"]):
            key = "cell:" + "|".join(str(c) for c in list(rp) + list(cp))
            out[key] = grid["cells"][ri][ci]
    for ci, cp in enumerate(grid["colPaths"]):
        out["col:" + "|".join(str(c) for c in cp)] = grid["totals"]["col"][ci]
    for st in grid["subtotals"]:
        base = "|".join(str(c) for c in st["path"])
        out["subrow:" + base] = st["total"]
        for ci, cp in enumerate(grid["colPaths"]):
            out["subcell:" + base + "|" + "|".join(str(c) for c in cp)] = st["cells"][ci]
    out["grand:"] = grid["totals"]["grand"]
    return out


def _expected_triples(case: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    exp = case["expect"]
    mapping = [
        ("cells", "cell:"),
        ("row_totals", "row:"),
        ("subtotal_cells", "subcell:"),
        ("subtotal_totals", "subrow:"),
        ("col_totals", "col:"),
    ]
    items: list[tuple[str, dict[str, Any]]] = []
    for section, prefix in mapping:
        for path, values in exp.get(section, {}).items():
            items.append((prefix + str(path), values))
    items.append(("grand:", exp["grand"]))
    return items


def _cell_value(cells: list[dict[str, Any]], measures: list[dict[str, Any]], name: str) -> Any:
    """Pull a named expectation (count/sum/avg/rate/n/N) out of a cell row."""
    for m, cell in zip(measures, cells):
        mid = m["id"]
        if name == "count" and mid == "count":
            return cell["v"]
        if name in ("sum", "avg", "min", "max", "median") and mid.startswith(name + ":"):
            return cell["v"]
        if name == "rate" and (mid.startswith("rate:") or mid.startswith("n_of_N:")):
            return cell["v"]
        if name in ("n", "N") and mid.startswith("n_of_N:"):
            return cell[name]
    raise KeyError(f"no measure provides {name!r}")


def selfcheck_inline(case: dict[str, Any], grid: dict[str, Any]) -> list[str]:
    problems = []
    lookup = _grid_lookup(grid)
    for key, values in _expected_triples(case):
        if key not in lookup:
            problems.append(f"{case['id']}: path {key!r} missing from oracle grid")
            continue
        cells = lookup[key]
        for name, want in values.items():
            got = _cell_value(cells, grid["measures"], name)
            if not _close(got, want):
                problems.append(
                    f"{case['id']}: {key} {name}: oracle={got!r} expected={want!r}"
                )
    return problems


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------


def build_outputs() -> tuple[dict[Path, bytes], list[str]]:
    cases = yaml.safe_load(CASES_YAML.read_text(encoding="utf-8"))["cases"]
    outputs: dict[Path, bytes] = {}
    problems: list[str] = []

    synth = gen_synth5k()
    outputs[FIXTURES / "synth5k.csv"] = synth
    b2_specs = gen_b2_specs()
    outputs[GOLDENS / "b2_specs.json"] = dumps(b2_specs)

    datasets: dict[str, Any] = {}

    def dataset_for(case: dict[str, Any]) -> tuple[Any, Any, str]:
        if "fixture" in case:
            path, name = FIXTURES / case["fixture"], case["fixture"]
        else:
            path, name = ROOT / case["file"], Path(case["file"]).name
        if name == "synth5k.csv":
            tmp = FIXTURES / "synth5k.csv"
            tmp.parent.mkdir(parents=True, exist_ok=True)
            if not tmp.exists() or tmp.read_bytes() != synth:
                tmp.write_bytes(synth)  # ensure both sides read identical bytes
        if name not in datasets:
            datasets[name] = read_dataset(path)
        df, colmeta = datasets[name]
        return df, colmeta, name

    for case in cases:
        if "golden" not in case or "spec" not in case:
            continue
        df, colmeta, name = dataset_for(case)
        grid = compute_grid(df, colmeta, case["spec"], name)
        grid["case"] = case["id"]
        outputs[GOLDENS / case["golden"]] = dumps(grid)
        if case["id"] in ("A1_worked8_report", "A2_worked12_multilevel"):
            problems.extend(selfcheck_inline(case, grid))

    b2_case = next(c for c in cases if c["id"] == "B2_synth5k_differential")
    df, colmeta, name = dataset_for(b2_case)
    for s in b2_specs:
        grid = compute_grid(df, colmeta, s, name)
        grid["case"] = s["id"]
        outputs[GOLDENS / f"{s['id']}.json"] = dumps(grid)

    return outputs, problems


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="verify byte-identity, write nothing")
    args = parser.parse_args()

    outputs, problems = build_outputs()
    if problems:
        print("SELF-CHECK FAILURES (hand-verified values vs oracle):")
        for p in problems:
            print(" ", p)
        return 2

    if args.check:
        drift = []
        for path, payload in sorted(outputs.items()):
            if not path.exists():
                drift.append(f"MISSING {path.relative_to(ROOT)}")
            elif path.read_bytes() != payload:
                drift.append(f"DRIFT   {path.relative_to(ROOT)}")
        if drift:
            print("oracle --check: goldens are NOT byte-identical:")
            for d in drift:
                print(" ", d)
            return 1
        print(f"oracle --check: {len(outputs)} files byte-identical.")
        return 0

    GOLDENS.mkdir(parents=True, exist_ok=True)
    FIXTURES.mkdir(parents=True, exist_ok=True)
    for path, payload in sorted(outputs.items()):
        path.write_bytes(payload)
        print(f"wrote {path.relative_to(ROOT)}")
    print(f"{len(outputs)} files written; self-checks (A1/A2) passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
