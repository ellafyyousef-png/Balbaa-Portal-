"""Read and clean the ERP "sales items" export (e.g. "KPIS 4-10 ITEMS.xlsx").

Usage:
    python data/scripts/clean_sales_items.py <input.xlsx> [output.csv]

Writes clean rows to output.csv (default: <input>_clean.csv) and bad rows to
<output>_errors.csv with the reason. Mapping: data/mappings/sales_items.md
"""
import re
import sys
from pathlib import Path

import pandas as pd

# The 16 columns the portal uses (owner, 2026-11-30). Every other column is ignored,
# including discount, offer, expiry, order taker, customer data, tax and notes.
COLUMNS = {
    "كود": "invoice_no",
    "كود الصنف": "item_code",
    "اسم الصنف": "item_name",
    "عبوات": "packs",
    "اجزاء": "parts",
    "الكمية": "quantity",
    "سعر البيع": "unit_price",
    "المجموع": "net_amount",
    "مبيعات": "line_type",
    "نوع البيع": "sale_type",
    "القسم": "department",
    "فئة التصنيف": "category",
    "الرصيد الحالي": "current_stock_raw",
    "الفرع": "branch",
    "البائع": "seller",
}
# Date and time: one column "التاريخ + الوقت", or two columns "التاريخ" and "الوقت".
DATETIME_COL, DATE_COL, TIME_COL = "التاريخ + الوقت", "التاريخ", "الوقت"
REQUIRED = ["invoice_no", "item_code", "item_name", "quantity", "unit_price",
            "net_amount", "line_type", "branch"]
ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def to_text(v):
    if pd.isna(v):
        return None
    s = re.sub(r"\s+", " ", str(v).translate(ARABIC_DIGITS)).strip()
    return s or None


def to_num(v):
    s = to_text(v)
    if s is None:
        return None
    try:
        return float(s.replace(",", ""))
    except ValueError:
        return "BAD"


def parse_stock(v):
    """'36 : 2' -> (36 packs, 2 parts); '9' -> (9, 0)."""
    s = to_text(v)
    if s is None:
        return None, None
    m = re.fullmatch(r"(-?\d+)\s*:\s*(-?\d+)", s)
    if m:
        return int(m[1]), int(m[2])
    if re.fullmatch(r"-?\d+", s):
        return int(s), 0
    return "BAD", "BAD"


def clean(path):
    raw = pd.read_excel(path, dtype=object)
    missing = [c for c in COLUMNS if c not in raw.columns]
    if missing:
        raise SystemExit(f"Not a sales-items sheet. Missing columns: {missing}")
    if DATETIME_COL in raw.columns:
        stamps = raw[DATETIME_COL]
    elif DATE_COL in raw.columns and TIME_COL in raw.columns:
        stamps = raw[DATE_COL].astype(str) + " " + raw[TIME_COL].fillna("00:00").astype(str)
    else:
        raise SystemExit(f"Not a sales-items sheet. Missing column: {DATETIME_COL}")
    df = raw[list(COLUMNS)].rename(columns=COLUMNS)

    good, bad = [], []
    for i, r in df.iterrows():
        row, errors = {}, []
        for col in df.columns:
            row[col] = to_text(r[col])
        for col in ["packs", "parts", "quantity", "unit_price", "net_amount"]:
            n = to_num(r[col])
            if n == "BAD":
                errors.append(f"{col} not a number")
            row[col] = None if n == "BAD" else n
        for col in ["invoice_no", "item_code"]:
            if row[col] is not None:
                row[col] = row[col].removesuffix(".0")
        row["is_return"] = "مرتجعات" in (row["line_type"] or "")
        stamp = (to_text(stamps[i]) or "").replace("-", "/")
        row["sold_at"] = pd.to_datetime(stamp, format="%Y/%m/%d %H:%M", errors="coerce")
        if pd.isna(row["sold_at"]):
            row["sold_at"] = pd.to_datetime(stamp, format="%Y/%m/%d", errors="coerce")
        if pd.isna(row["sold_at"]):
            errors.append("bad date/time")
        else:
            row["sale_date"] = row["sold_at"].date()
        row["stock_packs"], row["stock_parts"] = parse_stock(r["current_stock_raw"])
        if row["stock_packs"] == "BAD":
            errors.append("bad current stock")
        errors += [f"{c} is empty" for c in REQUIRED if row[c] in (None, "")]
        if row["quantity"] is not None and (row["quantity"] < 0) != row["is_return"]:
            errors.append("quantity sign does not match sale/return")
        (bad if errors else good).append({**row, "excel_row": i + 2,
                                          **({"errors": "; ".join(errors)} if errors else {})})
    return pd.DataFrame(good), pd.DataFrame(bad)


if __name__ == "__main__":
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else src.with_name(src.stem + "_clean.csv")
    good, bad = clean(src)
    good.to_csv(out, index=False, encoding="utf-8-sig")
    if len(bad):
        bad.to_csv(out.with_name(out.stem + "_errors.csv"), index=False, encoding="utf-8-sig")
    print(f"clean rows: {len(good)}  bad rows: {len(bad)}  -> {out}")
