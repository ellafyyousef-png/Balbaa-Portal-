from app.models import BeautySeller, Role, Target
from tests.conftest import login
from tests.test_uploads import SALES_HEADER, admin_headers, sale, upload, xlsx


def _h(client, code):
    return {"Authorization": "Bearer " + login(client, code).json()["access_token"]}


def _seed(client, make_user, db):
    h = admin_headers(client, make_user)
    rows = [
        sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/01", "1", 50), sale("B1", "2026/11/02", "2", 80),
        sale("B3", "2026/11/02", "3", 40), sale("B1", "2026/10/01", "4", 70),
    ]
    for r in rows:
        r[13] = "Medical Cosmetics"
    rows[1][16] = "بائعة أخرى"  # not a beauty advisor
    rows[2][12] = "cosmo must sales"
    rows[2][13] = "ادوية"
    upload(client, h, "sales", xlsx(rows, SALES_HEADER))
    db.add_all([BeautySeller(code="S1", name="بائع 1", branch_id=1), BeautySeller(code="S2", name="مريم", branch_id=2),
                Target(branch_id=1, period="2026-11", line="cosmetics", value=3000)])
    db.commit()
    return h


def test_beauty_manager_sees_advisor_share_and_kpis(client, make_user, db):
    _seed(client, make_user, db)
    make_user("300", Role.cosmetics_manager)
    r = client.get("/beauty/overview", headers=_h(client, "300")).json()
    assert r["through"] == "2026-11-02"
    b1 = next(b for b in r["branches"] if b["name"] == "B1")
    assert b1["lines"]["cosmetics"] == {"sales": 150.0, "target": 3000.0, "month_sales": 150.0, "last_same_days": 70.0, "advisors": 100.0}
    assert b1["lines"]["must"]["sales"] == 1.0 and b1["lines"]["must"]["advisors"] == 1.0
    assert b1["kpi"] == {"inv": 1, "items": 2, "ksales": 150.0, "a_inv": 1, "a_items": 1, "a_ksales": 100.0}
    adv = {(a["code"], a["branch_id"]): a for a in r["advisors"]}
    assert adv[("S1", 1)]["lines"]["cosmetics"] == 100.0 and adv[("S1", 3)]["lines"]["cosmetics"] == 40.0
    assert adv[("S2", 2)]["lines"]["cosmetics"] == 0.0  # registered, no sales yet
    assert {d["date"]: d["a_cosmetics"] for d in r["daily"]} == {"2026-11-01": 100.0, "2026-11-02": 40.0}


def test_supervisor_sees_own_area_only_and_others_are_refused(client, make_user, db):
    _seed(client, make_user, db)
    make_user("301", Role.supervisor, area_id=1)
    r = client.get("/beauty/overview", headers=_h(client, "301")).json()
    assert [b["name"] for b in r["branches"]] == ["B1", "B2"]
    make_user("302", Role.area_manager, area_id=1)
    assert client.get("/beauty/overview", headers=_h(client, "302")).status_code == 403


def test_tsf_counts_pieces_of_items_named_threesixfive(client, make_user, db):
    h = admin_headers(client, make_user)
    rows = [sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/01", "2", 60), sale("B1", "2026/11/02", "3", 30)]
    rows[0][2] = "THREESIXFIVE SERUM 30ML"
    rows[0][5] = 3  # pieces
    rows[1][2] = "Threesixfive cream"
    upload(client, h, "sales", xlsx(rows, SALES_HEADER))
    db.add(Target(branch_id=1, period="2026-11", line="tsf", value=40))
    db.commit()
    r = client.get("/beauty/overview", headers=h).json()
    b1 = next(b for b in r["branches"] if b["name"] == "B1")
    assert b1["lines"]["tsf"]["sales"] == 4.0 and b1["lines"]["tsf"]["target"] == 40.0
    s = client.get("/admin/settings/line-rules", headers=h).json()
    assert s["rules"]["tsf"] == ["Threesixfive"] and s["seen"]["item_name"] == [{"name": "Threesixfive", "rows": 2}]


def test_advisor_matches_sales_names_with_a_title(client, make_user, db):
    """The ERP writes sellers as "ا/اية الله مصطفي " or "د / ..."; the beauty sheet has the plain name."""
    h = admin_headers(client, make_user)
    rows = [sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/01", "2", 60), sale("B1", "2026/11/01", "3", 30)]
    for r in rows:
        r[13] = "مستحضرات تجميل"
    rows[0][16], rows[1][16], rows[2][16] = "ا/اية الله مصطفي ", "د / آية الله مصطفى", "أ - وليد وجيه"
    upload(client, h, "sales", xlsx(rows, SALES_HEADER))
    db.add(BeautySeller(code="S9", name="آية الله مصطفى", branch_id=1))
    db.commit()
    r = client.get("/beauty/overview", headers=h).json()
    b1 = next(b for b in r["branches"] if b["name"] == "B1")
    assert b1["lines"]["cosmetics"]["sales"] == 190.0 and b1["lines"]["cosmetics"]["advisors"] == 160.0
    assert next(a for a in r["advisors"] if a["code"] == "S9")["lines"]["cosmetics"] == 160.0
