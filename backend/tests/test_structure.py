import datetime as dt
from decimal import Decimal

from app.models import Role, SalesImport, SalesLine, Target, UnlistedSalesDay
from tests.conftest import login


def _admin(client, make_user):
    make_user("9000", Role.admin)
    return {"Authorization": "Bearer " + login(client, "9000").json()["access_token"]}


def _line(branch_id, day):
    return SalesLine(import_id=1, branch_id=branch_id, sale_date=day, sold_at=dt.datetime.combine(day, dt.time(10)),
                     invoice_no="1", item_code="x", item_name="x", packs=1, parts=0, quantity=Decimal(1),
                     unit_price=Decimal(10), net_amount=Decimal(10), is_return=False)


def test_tree_flags_and_unlisted(client, make_user, db):
    h = _admin(client, make_user)
    make_user("501", Role.branch_manager, branch_id=1)
    make_user("502", Role.branch_manager, active=False, branch_id=2)
    make_user("601", Role.area_manager, area_id=1)
    db.add(SalesImport(id=1, file_name="nov.xlsx", file_hash="h", date_from=dt.date(2026, 11, 1), date_to=dt.date(2026, 11, 21),
                       unknown_branches="Moharam 2, B3"))
    db.add_all([_line(1, dt.date(2026, 11, 5)), _line(2, dt.date(2026, 10, 5)), Target(branch_id=1, period="2026-11", line="total", value=Decimal(5000))])
    db.commit()
    r = client.get("/admin/structure", headers=h).json()
    assert r["months"] == ["2026-11", "2026-10", "2026-09"] and r["month"] == "2026-11"
    b = {x["name"]: x for s in r["sectors"] for a in s["areas"] for x in a["branches"]}
    assert b["B1"]["target"] == 5000 and b["B1"]["has_sales"] and not b["B2"]["has_sales"] and b["B2"]["target"] is None
    assert b["B1"]["manager"] == "User 501" and b["B2"]["manager"] is None  # inactive managers don't count
    assert {a["id"]: a["manager"] for s in r["sectors"] for a in s["areas"]}[1] == "User 601"
    assert [u["name"] for u in r["unlisted"]] == ["Moharam 2"]  # B3 is a branch now
    r = client.get("/admin/structure?month=2026-10", headers=h).json()
    b = {x["name"]: x for s in r["sectors"] for a in s["areas"] for x in a["branches"]}
    assert b["B2"]["has_sales"] and not b["B1"]["has_sales"]


def test_add_edit_move(client, make_user):
    h = _admin(client, make_user)
    r = client.post("/admin/structure/branches", json={"code": "501", "name": "Moharam 2", "area_id": 2}, headers=h)
    assert r.status_code == 201
    bid = r.json()["id"]
    assert client.post("/admin/structure/branches", json={"code": "502", "name": "Moharam 2", "area_id": 2}, headers=h).status_code == 409
    assert client.patch(f"/admin/structure/branches/{bid}", json={"code": "503", "name": "Moharam II"}, headers=h).json()["name"] == "Moharam II"
    assert client.post(f"/admin/structure/branches/{bid}/move", json={"area_id": 3}, headers=h).json()["area_id"] == 3
    assert client.post(f"/admin/structure/branches/{bid}/move", json={"area_id": 99}, headers=h).status_code == 422


def test_targets_grid(client, make_user, db):
    h = _admin(client, make_user)
    db.add_all([_line(1, dt.date(2026, 11, 5))] + [Target(branch_id=1, period=p, line="total", value=Decimal(100)) for p in ("2026-10", "2026-11", "2026-12")]
               + [Target(branch_id=2, period="2026-Q4", line="total", value=Decimal(900))])
    db.add(SalesImport(id=1, file_name="f", file_hash="h"))
    db.commit()
    r = client.get("/admin/structure/targets", headers=h).json()
    assert r["periods"] == ["2026-11", "2026-12", "2026-Q4"] and r["period"] == "2026-11"
    by = {x["name"]: x["lines"] for x in r["rows"]}
    assert by["B1"]["total"] == {"value": 100, "source": "sheet"} and by["B2"]["total"]["source"] == "missing"
    by = {x["name"]: x["lines"] for x in client.get("/admin/structure/targets?period=2026-Q4", headers=h).json()["rows"]}
    assert by["B1"]["total"] == {"value": 300, "source": "months"} and by["B2"]["total"] == {"value": 900, "source": "sheet"}


def test_overview_counts(client, make_user, db):
    h = _admin(client, make_user)
    make_user("2", Role.branch_manager)  # no scope -> an issue
    db.add(SalesImport(id=1, file_name="f", file_hash="h", unknown_branches="X"))
    db.add_all([_line(1, dt.date(2026, 11, 5)), _line(2, dt.date(2026, 11, 6)), _line(1, dt.date(2026, 10, 1)),
                Target(branch_id=1, period="2026-11", line="total", value=Decimal(1))])
    db.commit()
    r = client.get("/admin/structure/overview", headers=h).json()
    assert r["through"] == "2026-11-06" and r["users_with_issues"] == 1 and r["no_target"] == 3 and r["unlisted"] == 1
    assert r["periods"][0] == {"period": "2026-11", "days_loaded": 2, "days": 30}
    assert r["periods"][-1] == {"period": "2026-Q4", "days_loaded": 3, "days": 92}


def test_change_log(client, make_user):
    h = _admin(client, make_user)
    client.post("/admin/accounts", json={"code": "77", "name": "Nour", "role": "owner", "password": "pass1234"}, headers=h)
    client.patch("/admin/accounts/77", json={"name": "Nour", "role": "owner", "active": False}, headers=h)
    bid = client.post("/admin/structure/branches", json={"code": "9", "name": "B9", "area_id": 1}, headers=h).json()["id"]
    client.post(f"/admin/structure/branches/{bid}/move", json={"area_id": 3}, headers=h)
    rows = client.get("/admin/structure/log", headers=h).json()
    assert [(r["kind"], r["subject"]) for r in rows] == [("move", "B9"), ("addB", "B9"), ("off", "Nour"), ("add", "Nour")]
    assert rows[0]["detail"] == "S2 · A3" and rows[0]["by"] == "User 9000"


def test_unlisted_size_newest_file_wins(client, make_user, db):
    h = _admin(client, make_user)
    d1, d2 = dt.date(2026, 11, 1), dt.date(2026, 11, 2)
    db.add_all([SalesImport(id=1, file_name="a.xlsx", file_hash="a", unknown_branches="B1 2, Smal"),
                SalesImport(id=2, file_name="b.xlsx", file_hash="b", unknown_branches="B1 2"),
                SalesImport(id=3, file_name="c.xlsx", file_hash="c", unknown_branches="B1 2", undone_at=dt.datetime(2026, 11, 3)),
                SalesImport(id=4, file_name="old.xlsx", file_hash="d", unknown_branches="Legacy")])
    db.add_all([UnlistedSalesDay(import_id=1, name="B1 2", sale_date=d1, rows=10, net_amount=Decimal(100)),
                UnlistedSalesDay(import_id=2, name="B1 2", sale_date=d1, rows=12, net_amount=Decimal(150)),  # replaces file 1's day
                UnlistedSalesDay(import_id=2, name="B1 2", sale_date=d2, rows=5, net_amount=Decimal(-20)),
                UnlistedSalesDay(import_id=3, name="B1 2", sale_date=d2, rows=99, net_amount=Decimal(9999)),  # undone
                UnlistedSalesDay(import_id=1, name="Smal", sale_date=d1, rows=3, net_amount=Decimal(500))])
    db.commit()
    u = client.get("/admin/structure", headers=h).json()["unlisted"]
    assert [x["name"] for x in u] == ["Smal", "B1 2", "Legacy"]  # biggest net first, names without sizes last
    assert u[1] | {} == {"name": "B1 2", "rows": 17, "net": 130.0, "last_date": "2026-11-02", "last_file": "b.xlsx",
                         "hint": {"kind": "second", "branch": "B1"}}
    assert u[0]["hint"] is None and u[2]["rows"] is None and u[2]["net"] is None


def test_move_from_a_date_splits_history(client, make_user, db):
    from app.models import Role, Target
    from tests.test_sales import headers
    h = _admin(client, make_user)
    db.add_all([_line(1, dt.date(2026, 10, 10)), _line(1, dt.date(2026, 11, 5)), _line(1, dt.date(2026, 11, 20)),
                Target(branch_id=1, period="2026-11", line="total", value=Decimal(3000))])
    db.add(SalesImport(id=1, file_name="f", file_hash="h"))
    db.commit()
    assert client.post("/admin/structure/branches/1/move", json={"area_id": 1}, headers=h).status_code == 422  # same area
    r = client.post("/admin/structure/branches/1/move", json={"area_id": 2, "start": "2026-11-16"}, headers=h)
    assert r.json()["area_id"] == 2
    assert client.post("/admin/structure/branches/1/move", json={"area_id": 3, "start": "2026-11-01"}, headers=h).status_code == 422

    make_user("201", Role.area_manager, area_id=1)
    make_user("202", Role.area_manager, area_id=2)
    make_user("203", Role.owner)
    old = {b["row"]: b for b in client.get("/sales/overview", headers=headers(client, "201")).json()["branches"]}
    new = {b["row"]: b for b in client.get("/sales/overview", headers=headers(client, "202")).json()["branches"]}
    assert old["1"]["until"] == "2026-11-15" and old["1"]["lines"]["total"]["sales"] == _line(1, dt.date(2026, 11, 5)).net_amount
    assert old["1"]["lines"]["total"]["last_same_days"] == float(_line(1, dt.date(2026, 10, 10)).net_amount)
    b = new["1@2026-11-16"]
    assert b["area_id"] == 2 and b["lines"]["total"]["last_same_days"] == 0.0
    assert old["1"]["lines"]["total"]["target"] + b["lines"]["total"]["target"] == 3000.0  # split by days: 15 + 15
    both = client.get("/sales/overview", headers=headers(client, "203")).json()["branches"]
    assert [x["row"] for x in both if x["id"] == 1] == ["1", "1@2026-11-16"]
    beauty = client.get("/beauty/overview", headers=headers(client, "203")).json()["branches"]
    assert [x["row"] for x in beauty if x["id"] == 1] == ["1", "1@2026-11-16"]

    tree = client.get("/admin/structure", headers=h).json()
    moved = [b for s in tree["sectors"] for a in s["areas"] for b in a["branches"] if b["id"] == 1][0]
    assert moved["move"] == {"start": "2026-11-16", "from": 1}
    assert client.post("/admin/structure/branches/1/move/undo", headers=h).json()["area_id"] == 1
    assert [x["row"] for x in client.get("/sales/overview", headers=headers(client, "203")).json()["branches"] if x["id"] == 1] == ["1"]
    assert client.post("/admin/structure/branches/1/move/undo", headers=h).status_code == 404
