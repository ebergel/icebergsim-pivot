"""Convert the original ANCMozambique appData.rds to the bundled demo CSV.

appData.rds (repo root) -> apps/explorer/public/data/anc.csv.gz

Asserts the exact shape (218,277 x 16) and column list from SPEC 2.1, casts the
whole-numbered design variables to integers, keeps `Study Month` as its original
zero-padded strings, and writes a byte-deterministic gzip (mtime=0) so the
committed file's sha256 is stable. Prints the sha256 recorded in spec/SPEC.md.

Never imports perspective (oracle independence, CLAUDE.md).
"""

from __future__ import annotations

import gzip
import hashlib
import io
import sys
from pathlib import Path

import pyreadr

ROOT = Path(__file__).resolve().parent.parent
RDS_PATH = ROOT / "appData.rds"
OUT_PATH = ROOT / "apps" / "explorer" / "public" / "data" / "anc.csv.gz"

EXPECTED_ROWS = 218_277
EXPECTED_COLUMNS = [
    "Clinics",
    "Year",
    "Month",
    "Study Month",
    "Is Intervention Step",
    "Steps",
    "Is First Visit",
    "Screening: High Blood Pressure",
    "Screening: Proteinuria",
    "Screening: Syphilis",
    "Screening: HIV",
    "Screening: Anemia",
    "Treatment: Syphilis",
    "Treatment: HIV",
    "Treatment: Worms",
    "Treatment: Malaria",
]
INTEGER_COLUMNS = ["Clinics", "Year", "Month", "Steps"]
OUTCOME_COLUMNS = EXPECTED_COLUMNS[7:]


def main() -> int:
    df = pyreadr.read_r(str(RDS_PATH))[None]

    assert df.shape == (EXPECTED_ROWS, 16), f"unexpected shape {df.shape}"
    assert list(df.columns) == EXPECTED_COLUMNS, f"unexpected columns {list(df.columns)}"

    for col in INTEGER_COLUMNS:
        series = df[col]
        assert series.notna().all(), f"{col} has nulls; expected none"
        assert ((series % 1) == 0).all(), f"{col} is not whole-numbered"
        df[col] = series.astype("int64")

    for col in OUTCOME_COLUMNS + ["Is Intervention Step", "Is First Visit"]:
        values = set(df[col].dropna().astype(str).unique())
        assert values <= {"Yes", "No"}, f"{col} has non-yes/no values {values}"

    csv_text = df.to_csv(index=False)
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as gz:
        gz.write(csv_text.encode("utf-8"))
    payload = buf.getvalue()

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_bytes(payload)

    sha = hashlib.sha256(payload).hexdigest()
    print(f"wrote {OUT_PATH.relative_to(ROOT)}")
    print(f"rows={len(df)} cols={len(df.columns)}")
    print(f"sha256={sha}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
