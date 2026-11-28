"""Work out how many parts (strips/ampoules) are in one pack, per item, from sales lines.

The ERP gives packs, parts and quantity (= packs + parts / parts_per_pack) on each line,
so for any line with parts != 0:   parts_per_pack = parts / (quantity - packs)
part_price = unit_price / parts_per_pack

Items never sold by the part get no value (parts_per_pack stays empty); for them stock
is summed as packs and parts separately.

Usage:
    python data/scripts/derive_parts_per_pack.py <clean_sales.csv> [items_units.csv]
Input is the output of clean_sales_items.py.
"""
import sys
from pathlib import Path

import pandas as pd


def derive(df):
    lines = df[(df.parts != 0) & ((df.quantity - df.packs).abs() > 1e-9)].copy()
    lines["ppp"] = (lines.parts / (lines.quantity - lines.packs)).round(2)
    g = lines.groupby("item_code").agg(
        item_name=("item_name", "first"),
        parts_per_pack=("ppp", "median"),
        distinct_values=("ppp", "nunique"),
        lines_used=("ppp", "size"),
        unit_price=("unit_price", "last"),
    ).reset_index()
    g["parts_per_pack"] = g.parts_per_pack.round().astype(int)
    g["part_price"] = (g.unit_price / g.parts_per_pack).round(2)
    g["conflict"] = g.distinct_values > 1
    return g


if __name__ == "__main__":
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else src.with_name("items_units.csv")
    res = derive(pd.read_csv(src))
    res.to_csv(out, index=False, encoding="utf-8-sig")
    print(f"items with parts_per_pack: {len(res)}  conflicts: {int(res.conflict.sum())}  -> {out}")
