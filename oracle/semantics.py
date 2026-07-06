"""The oracle proper: S-1..S-5 (spec/SPEC.md 2.3) implemented directly in pandas.

Computes golden grid JSONs from (dataset, spec). This module NEVER imports
perspective (any flavor) and never calls into Node/JS — it is the independent
side of the differential (CLAUDE.md, oracle independence).

Ingestion here mirrors SPEC 2.1 so oracle and engine read identical bytes with
identical typing: null tokens ('', NA, N/A, null; case-insensitive, trimmed),
canonical-form numeric literals (no leading zeros / no leading '+'), ISO-8601
dates, true/false booleans, yes/no detection (lowercase+trim subset test).
"""

from __future__ import annotations

import csv
import gzip
import re
from pathlib import Path
from typing import Any

import pandas as pd

NULL_TOKENS = {"", "na", "n/a", "null"}
INT_RE = re.compile(r"^-?(0|[1-9][0-9]*)$")
FLOAT_RE = re.compile(r"^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$"
)


def is_null_token(raw: str) -> bool:
    return raw.strip().lower() in NULL_TOKENS


def infer_column_type(values: list[str]) -> str:
    """SPEC 2.1 inference order on non-null raw strings."""
    non_null = [v for v in values if not is_null_token(v)]
    if not non_null:
        return "string"  # all-null column (SPEC 2.10)
    if all(INT_RE.match(v) for v in non_null):
        return "integer"
    if all(FLOAT_RE.match(v) for v in non_null):
        return "float"
    if all(DATE_RE.match(v) for v in non_null):
        return "date"
    if all(DATETIME_RE.match(v) for v in non_null):
        return "datetime"
    if all(v.lower() in ("true", "false") for v in non_null):
        return "boolean"
    return "string"


def is_yesno(values: list[str]) -> bool:
    non_null = [v.strip().lower() for v in values if not is_null_token(v)]
    return bool(non_null) and set(non_null) <= {"yes", "no"}


def read_dataset(path: Path) -> tuple[pd.DataFrame, dict[str, dict[str, Any]]]:
    """Read a fixture CSV (optionally .gz) into typed pandas columns.

    Returns (df, colmeta) where colmeta[name] = {"type": ..., "yesno": bool}.
    Column names are trimmed (SPEC 2.1); values are NOT trimmed except for
    null-token detection and yes/no matching.
    """
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8", newline="") as fh:
        rows = list(csv.reader(fh))
    header = [h.strip() for h in rows[0]]
    if len(set(header)) != len(header):
        raise ValueError(f"duplicate columns after trim in {path.name}")
    data = rows[1:]

    df = pd.DataFrame()
    colmeta: dict[str, dict[str, Any]] = {}
    for i, name in enumerate(header):
        raw = [(r[i] if i < len(r) else "") for r in data]
        ctype = infer_column_type(raw)
        cells = [None if is_null_token(v) else v for v in raw]
        if ctype == "integer":
            series = pd.array(
                [int(v) if v is not None else None for v in cells], dtype="Int64"
            )
        elif ctype == "float":
            series = pd.array(
                [float(v) if v is not None else None for v in cells],
                dtype="Float64",
            )
        elif ctype == "boolean":
            series = pd.array(
                [
                    (v.lower() == "true") if v is not None else None
                    for v in cells
                ],
                dtype="boolean",
            )
        else:  # string, date, datetime kept as canonical strings
            series = pd.array(cells, dtype="object")
        df[name] = series
        colmeta[name] = {
            "type": ctype,
            "yesno": ctype == "string" and is_yesno(raw),
        }
    return df, colmeta


# ---------------------------------------------------------------------------
# S-rules
# ---------------------------------------------------------------------------


def rate100(series: pd.Series) -> pd.Series:
    """S-3 derived column: 'yes'→100, 'no'→0, null→NaN (lowercase+trim)."""

    def m(v: Any) -> float | None:
        if v is None or (isinstance(v, float) and pd.isna(v)):
            return None
        s = str(v).strip().lower()
        if s == "yes":
            return 100.0
        if s == "no":
            return 0.0
        return None

    return pd.array([m(v) for v in series], dtype="Float64")


def yes01(series: pd.Series) -> pd.Series:
    r = rate100(series)
    return r / 100.0


def apply_filters(
    df: pd.DataFrame, filters: list[dict[str, Any]]
) -> pd.DataFrame:
    """SPEC 2.2 ops with 2.10 null semantics (comparisons never match null)."""
    if not filters:
        return df
    mask = pd.Series(True, index=df.index)
    for f in filters:
        s = df[f["column"]]
        op = f["op"]
        val = f.get("value")
        if op == "is null":
            m = s.isna()
        elif op == "is not null":
            m = s.notna()
        else:
            nn = s.notna()
            if op == "==":
                m = nn & (s == val)
            elif op == "!=":
                m = nn & (s != val)
            elif op == "in":
                m = nn & s.isin(list(val))
            elif op == "not in":
                m = nn & ~s.isin(list(val))
            elif op == ">":
                m = nn & (s > val)
            elif op == "<":
                m = nn & (s < val)
            elif op == ">=":
                m = nn & (s >= val)
            elif op == "<=":
                m = nn & (s <= val)
            else:
                raise ValueError(f"unknown filter op {op!r}")
        mask &= pd.Series(m, index=df.index).fillna(False).astype(bool)
    return df[mask]


def measure_id(m: dict[str, Any]) -> str:
    kind = m["kind"]
    if kind == "count":
        return "count"
    if kind == "agg":
        return f"{m['agg']}:{m['column']}"
    return f"{kind}:{m['column']}"


def path_label(value: Any, ctype: str) -> str | None:
    if value is None or (not isinstance(value, str) and pd.isna(value)):
        return None
    if ctype == "integer":
        return str(int(value))
    if ctype == "float":
        return repr(float(value))
    if ctype == "boolean":
        return "true" if value else "false"
    return str(value)


def _agg_value(values: pd.Series, agg: str) -> float | int | None:
    vals = values.dropna()
    if agg == "distinct count":
        return int(vals.nunique())
    if len(vals) == 0:
        return None  # S-2: all-null cell -> null
    if agg == "sum":
        return float(vals.sum())
    if agg == "avg":
        return float(vals.mean())
    if agg == "min":
        return float(vals.min())
    if agg == "max":
        return float(vals.max())
    if agg == "median":
        return float(vals.median())
    raise ValueError(f"unknown aggregator {agg!r}")


def cell_for(
    sub: pd.DataFrame,
    measure: dict[str, Any],
    derived: dict[str, pd.Series],
) -> dict[str, Any]:
    kind = measure["kind"]
    if kind == "count":
        return {"v": int(len(sub))}  # S-1: nulls included
    if kind == "agg":
        return {"v": _agg_value(sub[measure["column"]], measure["agg"])}
    col = measure["column"]
    r100 = derived[f"rate100:{col}"].loc[sub.index].dropna()
    if kind == "rate":
        return {"v": (float(r100.mean()) if len(r100) else None)}  # S-3
    if kind == "n_of_N":  # S-4: three independent aggregates
        y01 = derived[f"yes01:{col}"].loc[sub.index].dropna()
        return {
            "v": (float(r100.mean()) if len(r100) else None),
            "n": int(y01.sum()) if len(y01) else 0,
            "N": int(len(r100)),
        }
    raise ValueError(f"unknown measure kind {kind!r}")


def _label_series(
    df: pd.DataFrame, dims: list[str], colmeta: dict[str, dict[str, Any]]
) -> dict[str, list[str | None]]:
    return {
        d: [path_label(v, colmeta[d]["type"]) for v in df[d]] for d in dims
    }


def _unique_paths(labels: dict[str, list[str | None]], dims: list[str]) -> list[tuple[Any, ...]]:
    if not dims:
        return []
    labeled = set(zip(*[labels[d] for d in dims]))
    return sorted(
        labeled,
        key=lambda p: tuple((c is None, c or "") for c in p),
    )


def _mask_for_path(
    index: pd.Index,
    labels: dict[str, list[str | None]],
    dims: list[str],
    path: tuple[Any, ...],
) -> pd.Series:
    mask = pd.Series(True, index=index)
    for d, want in zip(dims, path):
        col = pd.Series(labels[d], index=index, dtype="object")
        mask &= col.isna() if want is None else (col == want)
    return mask


def compute_grid(
    df: pd.DataFrame,
    colmeta: dict[str, dict[str, Any]],
    spec: dict[str, Any],
    dataset_name: str,
) -> dict[str, Any]:
    """The oracle: spec -> golden grid dict (SPEC 2.6 + 2.10 shape)."""
    total_rows = int(len(df))
    group_by: list[str] = list(spec.get("groupBy", []))
    split_by: list[str] = list(spec.get("splitBy", []))
    measures: list[dict[str, Any]] = list(spec["measures"])
    fdf = apply_filters(df, list(spec.get("filters", [])))

    derived: dict[str, pd.Series] = {}
    for m in measures:
        if m["kind"] in ("rate", "n_of_N"):
            col = m["column"]
            key = f"rate100:{col}"
            if key not in derived:
                r = pd.Series(rate100(df[col]), index=df.index)
                derived[key] = r
                derived[f"yes01:{col}"] = r / 100.0

    labels = _label_series(fdf, list(dict.fromkeys(group_by + split_by)), colmeta)
    row_paths = _unique_paths(labels, group_by)
    col_paths = _unique_paths(labels, split_by)

    row_masks = [
        _mask_for_path(fdf.index, labels, group_by, p) for p in row_paths
    ]
    col_masks = [
        _mask_for_path(fdf.index, labels, split_by, p) for p in col_paths
    ]

    def cells_at(mask: pd.Series) -> list[dict[str, Any]]:
        sub = fdf[mask]
        return [cell_for(sub, m, derived) for m in measures]

    all_mask = pd.Series(True, index=fdf.index)

    cells = [
        [cells_at(rm & cm) for cm in col_masks]
        for rm in row_masks
    ]
    totals_row = [cells_at(rm) for rm in row_masks]
    totals_col = [cells_at(cm) for cm in col_masks]
    grand = cells_at(all_mask)

    subtotals = []
    for depth in range(1, len(group_by)):
        prefix_dims = group_by[:depth]
        for prefix in _unique_paths(labels, prefix_dims):
            pm = _mask_for_path(fdf.index, labels, prefix_dims, prefix)
            subtotals.append(
                {
                    "path": list(prefix),
                    "cells": [cells_at(pm & cm) for cm in col_masks],
                    "total": cells_at(pm),
                }
            )

    return {
        "schema": "ism.pivot.golden/1",
        "dataset": dataset_name,
        "rows": total_rows,
        "rowDims": group_by,
        "colDims": split_by,
        "measures": [{"id": measure_id(m), "kind": m["kind"]} for m in measures],
        "rowPaths": [list(p) for p in row_paths],
        "colPaths": [list(p) for p in col_paths],
        "cells": cells,
        "totals": {"row": totals_row, "col": totals_col, "grand": grand},
        "subtotals": subtotals,
    }
