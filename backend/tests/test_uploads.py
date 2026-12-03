import io

import pandas as pd
from sqlalchemy import func, select

from app.models import Branch, Role, SalesLine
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
