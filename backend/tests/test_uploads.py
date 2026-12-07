import io

import pandas as pd
from sqlalchemy import func, select

from app.models import Branch, Role, SalesLine, UnlistedSalesDay
from tests.conftest import login

SALES_HEADER = ["كود", "كود الصنف", "اسم الصنف", "عبوات", "اجزاء", "الكمية", "سعر البيع", "المجموع",
                "مبيعات", "نوع البيع", "التاريخ", "الوقت", "القسم", "فئة التصنيف", "الرصيد الحالي",
                "الفرع", "البائع", "اسم العميل"]


def xlsx(rows, columns) -> bytes:
    buf = io.BytesIO()
    pd.DataFrame(rows, columns=columns).to_excel(buf, index=False)
    return buf.getvalue()


def sale(branch="B1", day="2026/10/01", inv="1", net=45, ret=False, stock="12 : 1"):
    return [inv, "111", "TEST ITEM", -1 if ret else 1, 0, -1 if ret else 1, 50, -net if ret else net,
            "[مرتجعات]" if ret else "مبيعات", "نقدي", day, "10:15", "غير مخصص", "TABLETS",
            stock, branch, "بائع 1", "private customer"]


def admin_headers(client, make_user):
    make_user("9000", Role.admin)
    token = login(client, "9000").json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def upload(client, headers, kind, content, name="f.xlsx"):
    return client.post(f"/admin/uploads/{kind}", headers=headers, files={"file": (name, content)})


def test_non_admin_is_refused(client, make_user):
    make_user("100", Role.branch_manager, branch_id=1)
    token = login(client, "100").json()["access_token"]
    res = upload(client, {"Authorization": f"Bearer {token}"}, "sales", b"x")
    assert res.status_code == 403


def test_branches_upload_creates_and_updates(client, make_user, db):
    h = admin_headers(client, make_user)
    cols = ["كود الفرع", "اسم الفرع", "المنطقة", "القطاع"]
    res = upload(client, h, "branches", xlsx([["101", "B1", "A1", "S1"], ["201", "New", "NewA", "NewS"], ["", "x", "y", "z"]], cols))
    body = res.json()
    assert res.status_code == 200
    assert (body["created"], body["updated"], body["rows_bad"]) == (1, 1, 1)
    assert db.scalar(select(Branch).where(Branch.name == "B1")).code == "101"
    new = db.scalar(select(Branch).where(Branch.code == "201"))
    assert new.area.name == "NewA" and new.area.sector.name == "NewS"
    # Rename by code keeps the same branch.
    upload(client, h, "branches", xlsx([["201", "Renamed", "NewA", "NewS"]], cols))
    db.refresh(new)
    assert new.name == "Renamed"


def test_branches_missing_column(client, make_user):
    h = admin_headers(client, make_user)
    res = upload(client, h, "branches", xlsx([["101", "B1"]], ["كود الفرع", "اسم الفرع"]))
    assert res.status_code == 422


def test_sales_upload_flags_unknown_and_bad_rows(client, make_user, db):
    h = admin_headers(client, make_user)
    bad = sale(); bad[6] = "abc"
    rows = [sale(), sale(ret=True, net=10), sale(branch="Nowhere"), bad]
    body = upload(client, h, "sales", xlsx(rows, SALES_HEADER)).json()
    assert body["status"] == "imported"
    assert (body["rows_ok"], body["rows_bad"]) == (2, 1)
    assert body["unknown_branches"] == [{"name": "Nowhere", "rows": 1}]
    kept = db.execute(select(UnlistedSalesDay.name, UnlistedSalesDay.rows, UnlistedSalesDay.net_amount)).all()
    assert [(n, r, float(v)) for n, r, v in kept] == [("Nowhere", 1, 45.0)]
    total = db.scalar(select(func.sum(SalesLine.net_amount)))
    assert float(total) == 35
    line = db.scalar(select(SalesLine).where(SalesLine.is_return.is_(False)))
    assert (line.stock_packs, line.stock_parts, line.seller_name) == (12, 1, "بائع 1")


def test_same_file_twice_is_skipped(client, make_user, db):
    h = admin_headers(client, make_user)
    content = xlsx([sale()], SALES_HEADER)
    upload(client, h, "sales", content)
    assert upload(client, h, "sales", content).json()["status"] == "skipped_duplicate"
    assert db.scalar(select(func.count(SalesLine.id))) == 1


def test_newer_file_replaces_only_its_branch_days(client, make_user, db):
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx([sale(day="2026/10/01"), sale(day="2026/10/02"), sale(branch="B2")], SALES_HEADER))
    # Next day's export: B1 only, day 1 changed, day 2 same, day 3 new.
    upload(client, h, "sales", xlsx([sale(day="2026/10/01", net=100), sale(day="2026/10/02"),
                                     sale(day="2026/10/03")], SALES_HEADER))
    rows = db.execute(select(SalesLine.branch_id, SalesLine.sale_date, SalesLine.net_amount)
                      .order_by(SalesLine.branch_id, SalesLine.sale_date)).all()
    assert [(b, d.day, float(n)) for b, d, n in rows] == [(1, 1, 100), (1, 2, 45), (1, 3, 45), (2, 1, 45)]


def test_branch_name_matching_ignores_small_differences(client, make_user, db):
    db.add(Branch(name="أبو يوسف", area_id=1)); db.commit()
    h = admin_headers(client, make_user)
    body = upload(client, h, "sales", xlsx([sale(branch="ابو  يوسف")], SALES_HEADER)).json()
    assert body["rows_ok"] == 1 and body["unknown_branches"] == []


def test_history_and_days(client, make_user):
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx([sale(day="2026/10/01"), sale(day="2026/10/02", branch="B2")], SALES_HEADER), "day1.xlsx")
    hist = client.get("/admin/uploads/history", headers=h).json()
    assert hist[0]["file_name"] == "day1.xlsx" and hist[0]["imported_by"] == "User 9000" and hist[0]["rows_ok"] == 2
    cal = client.get("/admin/uploads/days?end=2026-10-03&days=3", headers=h).json()
    assert cal["total_branches"] == 4
    assert [d["branches_loaded"] for d in cal["days"]] == [1, 1, 0]


def test_history_admin_only(client, make_user):
    make_user("100", Role.branch_manager, branch_id=1)
    token = login(client, "100").json()["access_token"]
    assert client.get("/admin/uploads/history", headers={"Authorization": f"Bearer {token}"}).status_code == 403


def test_dry_run_changes_nothing(client, make_user, db):
    h = admin_headers(client, make_user)
    content = xlsx([sale(), sale(ret=True, net=10)], SALES_HEADER)
    res = client.post("/admin/uploads/sales?dry_run=true", headers=h, files={"file": ("f.xlsx", content)}).json()
    assert res["status"] == "preview" and res["rows_ok"] == 2 and res["net_sales"] == "35"
    assert (res["branches"], res["sellers"], res["days_already_loaded"]) == (1, 1, 0)
    assert db.scalar(select(func.count(SalesLine.id))) == 0
    # The real import still goes through afterwards, and a second preview sees the day as loaded.
    assert upload(client, h, "sales", content).json()["status"] == "imported"
    other = xlsx([sale(net=50)], SALES_HEADER)
    res = client.post("/admin/uploads/sales?dry_run=true", headers=h, files={"file": ("g.xlsx", other)}).json()
    assert res["days_already_loaded"] == 1
    assert db.scalar(select(func.count(SalesLine.id))) == 2


USER_COLS = ["كود الموظف", "الاسم", "الدور", "النطاق", "كلمة المرور"]


def test_users_upload_creates_updates_and_hashes(client, make_user, db):
    from app.models import User
    h = admin_headers(client, make_user)
    rows = [
        ["101", "Area boss", "مدير منطقة", "A1", "pass1010"],
        ["102", "Branch boss", "مدير فرع", "B3", "pass1020"],
        ["103", "Owner", "المالك", "", "pass1030"],
        ["104", "No scope", "مدير قطاع", "", "pass104"],      # scope required
        ["105", "Bad role", "طباخ", "", "pass105"],           # unknown role
        ["106", "Ghost area", "مدير منطقة", "Nowhere", "x1234"],  # unknown area
        ["107", "Short", "المالك", "", "12"],                 # password too short
        ["108", "No pass", "المالك", "", None],               # new user needs a password
        ["9000", "Me", "مدير فرع", "B1", None],               # can't drop own admin role
    ]
    preview = upload(client, h, "users?dry_run=true", xlsx(rows, USER_COLS)).json()
    assert db.scalar(select(func.count()).select_from(User)) == 1
    res = upload(client, h, "users", xlsx(rows, USER_COLS)).json()
    assert (preview["created"], preview["rows_bad"]) == (res["created"], res["rows_bad"]) == (3, 6)
    assert [e["row"] for e in res["errors"]] == [5, 6, 7, 8, 9, 10]

    u = db.scalar(select(User).where(User.employee_code == "101"))
    assert (u.role, u.area_id, u.branch_id) == (Role.area_manager, 1, None)
    assert u.password_hash != "pass1010"
    assert login(client, "101", "pass1010").status_code == 200
    assert login(client, "102", "pass1020").status_code == 200

    # Empty password keeps the old one; scope and name change.
    res = upload(client, h, "users", xlsx([["101", "Renamed", "مدير قطاع", "S2", None]], USER_COLS)).json()
    assert (res["created"], res["updated"], res["rows_bad"]) == (0, 1, 0)
    db.refresh(u)
    assert (u.name, u.sector_id, u.area_id) == ("Renamed", 2, None)
    assert login(client, "101", "pass1010").status_code == 200
    me = client.get("/auth/me", headers={"Authorization": "Bearer " + login(client, "101", "pass1010").json()["access_token"]}).json()
    assert me["allowed_branch_ids"] == [4]


TARGET_COLS = ["كود الفرع", "الفترة", "إجمالي المبيعات", "Pushing list", "Cosmo must sale", "الكوزمتكس"]


def test_parse_period():
    from app.importers import parse_period
    assert parse_period("2026-11") == parse_period("11/2026") == parse_period("2026-11-01 00:00:00") == "2026-11"
    assert parse_period("Q4 2026") == parse_period("2026-Q4") == parse_period("الربع الرابع 2026") == "2026-Q4"
    assert parse_period("نوفمبر") is None and parse_period("2026-13") is None


def test_targets_upload_replaces_by_branch_and_period(client, make_user, db):
    from app.models import Target
    for b in db.scalars(select(Branch)):
        b.code = str(100 + b.id)
    db.commit()
    h = admin_headers(client, make_user)
    rows = [
        ["101", "2026-11", 500000, 40000, 300, 60000],
        ["102", "2026-11", 400000, None, None, None],
        ["101", "Q4 2026", 1500000, 120000, 900, 180000],
        ["999", "2026-11", 1, 1, 1, 1],          # unknown branch
        ["103", "نوفمبر", 1, 1, 1, 1],           # bad period
        ["101", "2026-11", 1, 1, 1, 1],          # repeated
        ["103", "2026-11", "abc", 1, 1, 1],      # bad value
    ]
    res = upload(client, h, "targets", xlsx(rows, TARGET_COLS)).json()
    assert (res["rows_ok"], res["rows_bad"], res["branches"]) == (3, 4, 2)
    assert res["periods"] == ["2026-11", "2026-Q4"]
    assert res["missing"] == 3  # Nov: 103, 104 have none; Q4: 102, 103, 104 → 3 branches overall
    assert db.scalar(select(func.count()).select_from(Target)) == 4 + 1 + 4

    # Re-upload replaces that branch+period only; an empty cell drops that line.
    upload(client, h, "targets", xlsx([["101", "2026-11", 550000, None, None, None]], TARGET_COLS))
    nov = {t.line: t.value for t in db.scalars(select(Target).where(Target.branch_id == 1, Target.period == "2026-11"))}
    assert nov == {"total": 550000}
    assert db.scalar(select(func.count()).select_from(Target).where(Target.period == "2026-Q4")) == 4


SELLER_COLS = ["كود البائع", "اسم البائع", "كود الفرع"]


def test_sellers_upload(client, make_user, db):
    from app.models import BeautySeller
    for b in db.scalars(select(Branch)):
        b.code = str(100 + b.id)
    db.commit()
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx([sale()], SALES_HEADER))  # seller "بائع 1" has sales
    rows = [["5001", "بائع 1", "101"], ["5002", "منى", "102"], ["5003", "x", "999"], ["5001", "dup", "101"], ["", "y", "101"]]
    res = upload(client, h, "sellers", xlsx(rows, SELLER_COLS)).json()
    assert (res["created"], res["updated"], res["rows_bad"]) == (2, 0, 3)
    assert res["no_sales"] == ["منى"]
    res = upload(client, h, "sellers", xlsx([["5002", "منى علي", "103"]], SELLER_COLS)).json()
    assert (res["created"], res["updated"]) == (0, 1)
    s = db.scalar(select(BeautySeller).where(BeautySeller.code == "5002"))
    assert (s.name, s.branch_id) == ("منى علي", 3)


def test_sales_upload_keeps_customer_code_and_name(client, make_user, db):
    from app.models import Customer
    h = admin_headers(client, make_user)
    header = SALES_HEADER + ["كود العميل"]
    rows = [sale(inv="1") + ["C9"], sale(inv="2") + ["C9"], sale(inv="3") + [None]]
    rows[0][17] = rows[1][17] = "next care"
    rows[2][17] = None
    body = upload(client, h, "sales", xlsx(rows, header)).json()
    assert (body["customers"], body["walk_in_rows"]) == (1, 1)
    assert [(c.code, c.name) for c in db.scalars(select(Customer))] == [("C9", "next care")]
    ids = db.scalars(select(SalesLine.customer_id).order_by(SalesLine.invoice_no)).all()
    assert ids[0] == ids[1] is not None and ids[2] is None
    # A later file with a new name for the same code updates the name, no duplicate customer.
    rows = [sale(day="2026/10/02", inv="4") + ["C9"]]
    rows[0][17] = "NextCare Egypt"
    upload(client, h, "sales", xlsx(rows, header))
    assert [(c.code, c.name) for c in db.scalars(select(Customer))] == [("C9", "NextCare Egypt")]
    res = client.get("/admin/uploads/customers", headers=h).json()["branches"]
    assert res[0]["branch"] == "B1"
    assert res[0]["customers"][0] | {"last_day": None} == {
        "code": "C9", "name": "NextCare Egypt", "net": 135.0, "invoices": 3, "monthly": 135.0, "last_day": None}
