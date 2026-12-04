from app.models import Role, Target
from tests.conftest import login
from tests.test_uploads import SALES_HEADER, admin_headers, sale, upload, xlsx


def headers(client, code):
    return {"Authorization": "Bearer " + login(client, code).json()["access_token"]}


def test_overview_scopes_targets_and_growth(client, make_user, db):
    h = admin_headers(client, make_user)
    rows = [
        sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/02", "2", 50),
        sale("B2", "2026/11/02", "3", 30), sale("B3", "2026/11/02", "4", 999),
        sale("B1", "2026/10/01", "5", 40), sale("B1", "2026/10/03", "6", 1000),  # Oct 3 is outside "same days"
        sale("B1", "2026/11/02", "7", 20, ret=True),
    ]
    rows[1][12] = "pushing list"  # department of invoice 2
    rows[0][13] = "Medical Cosmetics"  # category of invoice 1
    rows[2][12] = "cosmo must sales"  # department of invoice 3 (B2), counted in pieces
    upload(client, h, "sales", xlsx(rows, SALES_HEADER))
    db.add_all([Target(branch_id=1, period="2026-11", line="total", value=3000),
                Target(branch_id=1, period="2026-Q4", line="total", value=9000),
                Target(branch_id=2, period="2026-10", line="total", value=1000),
                Target(branch_id=2, period="2026-11", line="total", value=1000),
                Target(branch_id=2, period="2026-12", line="total", value=1000)])
    db.commit()

    make_user("200", Role.area_manager, area_id=1)
    res = client.get("/sales/overview", headers=headers(client, "200")).json()
    assert res["through"] == "2026-11-02"
    assert res["period"] == {"kind": "month", "key": "2026-11", "start": "2026-11-01", "end": "2026-11-30", "days": 30, "elapsed": 2}
    b1, b2 = res["branches"]
    assert [b["name"] for b in res["branches"]] == ["B1", "B2"]  # B3 is another area
    assert b1["lines"]["total"] == {"sales": 130.0, "target": 3000.0, "month_sales": 130.0, "last_same_days": 40.0}
    assert b1["lines"]["pushing"]["sales"] == 50.0
    assert b1["lines"]["cosmetics"]["sales"] == 100.0
    assert b2["lines"]["must"]["sales"] == 1.0 and b1["lines"]["must"]["sales"] == 0.0
    assert [d["total"] for d in res["daily"]] == [100.0, 60.0]

    sellers = {(x["branch_id"], x["name"]): x for x in res["sellers"]}
    s1 = sellers[(1, "بائع 1")]
    assert s1["invoices"] == 2 and s1["items"] == 2  # the return (invoice 7) is not an invoice or item
    assert s1["lines"]["total"] == {"sales": 130.0, "month_sales": 130.0, "last_same_days": 40.0}
    assert {k[0] for k in sellers} == {1, 2}  # B3 is another area

    q = client.get("/sales/overview?period=quarter", headers=headers(client, "200")).json()
    t = {b["name"]: b["lines"]["total"] for b in q["branches"]}
    assert t["B1"]["sales"] == 1170.0 and t["B1"]["target"] == 9000.0
    assert t["B2"]["target"] == 3000.0  # quarter = sum of months


def test_overview_needs_scope(client, make_user):
    make_user("300", Role.area_manager)
    assert client.get("/sales/overview", headers=headers(client, "300")).status_code == 403


def test_overview_beauty_roles_get_beauty_lines_only(client, make_user):
    h = admin_headers(client, make_user)
    rows = [sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/02", "2", 50)]
    rows[0][13] = "Medical Cosmetics"
    upload(client, h, "sales", xlsx(rows, SALES_HEADER))

    make_user("400", Role.cosmetics_manager)
    res = client.get("/sales/overview", headers=headers(client, "400")).json()
    assert res["lines"] == ["cosmetics", "must"]
    b1 = next(b for b in res["branches"] if b["name"] == "B1")
    assert set(b1["lines"]) == {"must", "cosmetics"} and b1["lines"]["cosmetics"]["sales"] == 100.0
    assert all(set(d) == {"date", "must", "cosmetics"} for d in res["daily"])
    assert all(set(s["lines"]) == {"must", "cosmetics"} for s in res["sellers"])

    make_user("401", Role.area_manager, area_id=1)
    assert client.get("/sales/overview", headers=headers(client, "401")).json()["lines"] == ["total", "pushing", "must", "cosmetics"]
