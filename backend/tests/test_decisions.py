from app.engine.model import Model, Obs
from app.engine.optimize import Candidate, choose
from app.models import Decision, Role, Target
from tests.test_sales import headers
from tests.test_uploads import SALES_HEADER, admin_headers, sale, upload, xlsx


def days(branch, first, last, net, start_inv):
    return [sale(branch, f"2026/11/{d:02d}", str(start_inv + d), net) for d in range(first, last + 1)]


def test_decision_is_measured_and_learned(client, make_user, db):
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx(days("B1", 1, 7, 100, 0) + days("B2", 1, 7, 300, 100), SALES_HEADER))
    db.add_all([Target(branch_id=1, period="2026-11", line="total", value=30000),
                Target(branch_id=2, period="2026-11", line="total", value=9000)])
    db.commit()
    make_user("200", Role.area_manager, area_id=1)
    hh = headers(client, "200")

    rec = client.get("/decisions/recommend", headers=hh).json()
    assert rec["through"] == "2026-11-07" and rec["learned_from"] == 0
    assert {i["branch"] for i in rec["items"]} == {"B1"}  # B2 is above pace
    assert all(i["basis"] == "rule" for i in rec["items"])

    d = client.post("/decisions", headers=hh, json={"action": "transfer_stock", "branch_id": 1, "line": "total"})
    assert d.status_code == 201
    row = db.get(Decision, d.json()["id"])
    assert float(row.base_daily) == 100 and row.gap_band == "deep" and row.size_band == "small"
    assert client.post("/decisions", headers=hh, json={"action": "push_line", "branch_id": 4, "line": "pushing"}).status_code == 403
    assert client.post("/decisions", headers=hh, json={"action": "push_line", "branch_id": 1, "line": "total"}).status_code == 422
    note = client.post("/decisions", headers=hh, json={"action": "custom", "note": "مراجعة الطلبيات"}).json()
    assert [x["action"] for x in client.get("/decisions", headers=hh).json()] == ["transfer_stock", "custom"]
    assert client.delete(f"/decisions/{note['id']}", headers=hh).status_code == 204

    upload(client, h, "sales", xlsx(days("B1", 8, 14, 130, 200) + days("B2", 8, 14, 300, 300), SALES_HEADER))
    rec = client.get("/decisions/recommend", headers=hh).json()
    db.refresh(row)
    assert float(row.uplift) == 0.3 and rec["learned_from"] == 1


def test_model_shrinks_thin_cells_and_optimizer_respects_limits():
    m = Model([Obs("push_line", "pushing", "deep", "large", 0.30)] * 2)
    thin = m.effect("push_line", "pushing", "deep", "large").mean
    assert 0.06 < thin < 0.30  # two observations pull the rule up but not all the way
    cands = [Candidate(b, ln, "transfer_stock", 0.5) for b in range(10) for ln in ("total", "must")]
    picked = choose(cands, per_branch=2, budget={"transfer_stock": 3})
    assert len(picked) == 3
