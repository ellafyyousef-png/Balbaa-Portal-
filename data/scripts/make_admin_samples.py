"""Build fake admin sheets (branches, users, beauty sellers) in data/samples/.
All names and codes are invented. Run: python data/scripts/make_admin_samples.py"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font

OUT = Path(__file__).resolve().parents[1] / "samples"

# sector -> area -> [(branch_code, branch_name)]
STRUCTURE = {
    "قطاع الغرب": {
        "منطقة العجمي": [("101", "البيطاش"), ("102", "الهانوفيل"), ("103", "أبو يوسف")],
        "منطقة المكس": [("104", "المكس"), ("105", "الدخيلة")],
    },
    "قطاع الوسط": {
        "منطقة محطة الرمل": [("201", "محطة الرمل"), ("202", "الشاطبي"), ("203", "الإبراهيمية")],
        "منطقة سموحة": [("204", "سموحة"), ("205", "محرم بك")],
    },
    "قطاع الشرق": {
        "منطقة سيدي بشر": [("301", "سيدي بشر"), ("302", "العصافرة"), ("303", "ميامي")],
        "منطقة المنتزه": [("304", "المنتزه"), ("305", "أبو قير")],
    },
}

# code, name, role, scope (sector/area/branch name, empty = all), password
USERS = [
    ("9000", "مسؤول النظام", "مسؤول النظام", "", "demo-9000"),
    ("1001", "أحمد كمال", "المالك", "", "demo-1001"),
    ("1002", "هالة سمير", "الإدارة العليا", "", "demo-1002"),
    ("1101", "طارق فؤاد", "مدير قطاع", "قطاع الغرب", "demo-1101"),
    ("1102", "منى عادل", "مدير قطاع", "قطاع الوسط", "demo-1102"),
    ("1103", "شريف نبيل", "مدير قطاع", "قطاع الشرق", "demo-1103"),
    ("1201", "رانيا مجدي", "مدير منطقة", "منطقة العجمي", "demo-1201"),
    ("1202", "عمرو حسني", "مدير منطقة", "منطقة محطة الرمل", "demo-1202"),
    ("1203", "دينا رأفت", "مدير منطقة", "منطقة سيدي بشر", "demo-1203"),
    ("1301", "كريم ممدوح", "مدير فرع", "البيطاش", "demo-1301"),
    ("1302", "نهى جلال", "مدير فرع", "محطة الرمل", "demo-1302"),
    ("1303", "باسم وجدي", "مدير فرع", "سموحة", "demo-1303"),
    ("1304", "سارة لطفي", "مدير فرع", "العصافرة", "demo-1304"),
    ("1401", "ياسمين شكري", "مدير التجميل", "", "demo-1401"),
    ("1501", "مي حمدي", "سوبرفايزر تجميل", "منطقة محطة الرمل", "demo-1501"),
    ("1502", "ريم أشرف", "سوبرفايزر تجميل", "منطقة سيدي بشر", "demo-1502"),
]

# seller_code, name, branch_code
SELLERS = [
    ("5001", "آية محمود", "101"), ("5002", "نورهان سعيد", "102"), ("5003", "هبة عاطف", "104"),
    ("5004", "مريم خالد", "201"), ("5005", "شيماء فتحي", "203"), ("5006", "إسراء طه", "204"),
    ("5007", "ندى يسري", "301"), ("5008", "سلمى رضا", "302"), ("5009", "رحمة إيهاب", "304"),
    ("5010", "دعاء ناصر", "201"),
]


def save(name, headers, rows):
    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    ws.sheet_view.rightToLeft = True
    ws.append(headers)
    for c in ws[1]:
        c.font = Font(bold=True)
    for r in rows:
        ws.append(list(r))
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width = 20
    wb.save(OUT / name)


branches = [
    (code, bname, area, sector)
    for sector, areas in STRUCTURE.items()
    for area, items in areas.items()
    for code, bname in items
]
save("branches_fake.xlsx", ["كود الفرع", "اسم الفرع", "المنطقة", "القطاع"], branches)
save("users_fake.xlsx", ["كود الموظف", "الاسم", "الدور", "النطاق", "كلمة المرور"], USERS)
save("beauty_sellers_fake.xlsx", ["كود البائع", "اسم البائع", "كود الفرع"], SELLERS)
# Targets: Oct–Dec months plus the quarter for every branch; two branches miss December, one has no Cosmetics.
TARGET_HEAD = ["كود الفرع", "الفترة", "إجمالي المبيعات", "Pushing list", "Cosmo must sale", "الكوزمتكس"]
targets = []
for n, (code, *_rest) in enumerate(branches):
    month = 300000 + (n * 37000) % 340000
    for i, period in enumerate(["2026-10", "2026-11", "2026-12"]):
        if period == "2026-12" and n in (3, 9):
            continue
        m = round(month * (0.97 + 0.04 * i), -3)
        targets.append((code, period, m, round(m * 0.08, -2), round(m * 0.064 / 90), None if n == 5 else round(m * 0.12, -2)))
    targets.append((code, "Q4 2026", round(month * 3.06, -3), round(month * 3.06 * 0.08, -2), round(month * 3.06 * 0.064 / 90), round(month * 3.06 * 0.12, -2)))
save("targets_fake.xlsx", TARGET_HEAD, targets)
print(len(branches), "branches,", len(USERS), "users,", len(SELLERS), "sellers")
