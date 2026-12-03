"""Blank upload templates (Daily upload tab › Templates) and the sample sales file ("Try a sample file").
Headers come from the importers, so a template always matches what the upload reads."""
import datetime as dt
import io

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.importers import BRANCH_COLS, SELLER_COLS, TARGET_KEY_COLS, USER_COLS
from app.models import Branch

# The ERP export's column order (data/mappings/sales_items.md); date and time as two columns.
SALES_HEADER = ["كود", "كود الصنف", "اسم الصنف", "عبوات", "اجزاء", "الكمية", "سعر البيع", "المجموع", "مبيعات",
                "نوع البيع", "التاريخ", "الوقت", "القسم", "فئة التصنيف", "الرصيد الحالي", "الفرع", "البائع", "اسم العميل"]
HEADERS = {
    "sales": SALES_HEADER,
    "branches": BRANCH_COLS,
    "users": USER_COLS,
    "targets": TARGET_KEY_COLS + ["إجمالي المبيعات", "Pushing list", "Cosmo must sale", "Cosmetics", "TSF"],
    "sellers": SELLER_COLS,
}
FILE_NAMES = {"sales": "sales_template.xlsx", "branches": "branches_template.xlsx", "users": "users_template.xlsx",
              "targets": "targets_template.xlsx", "sellers": "beauty_sellers_template.xlsx"}


def _book(header: list[str], rows: list[list] = ()) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    ws.sheet_view.rightToLeft = True
    ws.append(header)
    for c in ws[1]:
        c.font = Font(bold=True)
        c.fill = PatternFill("solid", fgColor="F1EFF5")
    for r in rows:
        ws.append(r)
    for i, h in enumerate(header, start=1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = max(12, len(h) + 4)
    ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def template(kind: str) -> bytes:
    return _book(HEADERS[kind])


# Sample items: (code, name, department, category, price)
_ITEMS = [
    ("10021", "PANADOL EXTRA 24 TAB", "ادوية", "مسكنات", 54),
    ("20415", "VICHY MINERAL 89 50ML", "Pushing List", "medical cosmetics", 920),
    ("31007", "LA ROCHE ANTHELIOS SPF50", "Cosmo Must Sales", "medical cosmetics", 1150),
    ("40233", "L'OREAL EXCELLENCE 6.0", "اكسسوارات", "صبغات", 260),
    ("52110", "JOHNSON BABY SHAMPOO 500ML", "مستلزمات", "مستلزمات اطفال", 185),
]


def sample_sales(db: Session, today: dt.date | None = None) -> bytes:
    """A small sales file for yesterday with the portal's own branch names, so the preview has real matches.
    Only ever previewed: the screen never imports it."""
    day = (today or dt.date.today()) - dt.timedelta(days=1)
    names = list(db.scalars(select(Branch.name).order_by(Branch.id).limit(3))) or ["فرع تجريبي"]
    rows, inv = [], 900000
    for b, name in enumerate(names):
        for k, (code, item, dep, cat, price) in enumerate(_ITEMS):
            inv += 1
            ret = k == 4 and b == 0
            qty = -1 if ret else 1 + (k + b) % 2
            rows.append([str(inv), code, item, qty, 0, qty, price, price * qty, "[مرتجعات]" if ret else "مبيعات", "نقدي",
                         day.strftime("%Y/%m/%d"), f"{10 + k}:{15 + b * 10}", dep, cat, "12 : 1", name, "بائع تجريبي",
                         "private customer"])
    return _book(SALES_HEADER, rows)
