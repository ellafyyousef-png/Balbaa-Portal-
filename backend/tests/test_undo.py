from app.models import AdminLog, ReplacedSalesLine, SalesLine
from tests.test_uploads import SALES_HEADER, admin_headers, sale, upload, xlsx


def _total(db):
    return sum(float(x.net_amount) for x in db.query(SalesLine).all())


def _hist(client, h):
    return {r["file_name"]: r for r in client.get("/admin/uploads/history", headers=h).json()}


def test_undo_puts_back_replaced_days(client, make_user, db):
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx([sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/02", "2", 50)], SALES_HEADER), "a.xlsx")
    # b.xlsx replaces Nov 2 for B1 and adds Nov 3
    upload(client, h, "sales", xlsx([sale("B1", "2026/11/02", "3", 70), sale("B1", "2026/11/03", "4", 30)], SALES_HEADER), "b.xlsx")
    assert _total(db) == 200
    hist = _hist(client, h)
    assert hist["a.xlsx"]["status"] == "replaced" and not hist["a.xlsx"]["can_undo"]
    assert hist["b.xlsx"]["status"] == "imported" and hist["b.xlsx"]["can_undo"]

    r = client.post(f"/admin/uploads/history/{hist['b.xlsx']['id']}/undo", headers=h)
    assert r.json() == {"status": "undone", "rows_removed": 2, "rows_restored": 1}
    assert _total(db) == 150  # a.xlsx's Nov 2 is back
    assert db.query(ReplacedSalesLine).count() == 0
    hist = _hist(client, h)
    assert hist["b.xlsx"]["status"] == "undone" and hist["a.xlsx"]["status"] == "imported"
    assert not hist["a.xlsx"]["can_undo"]  # what a.xlsx replaced was not kept
    assert db.query(AdminLog).filter_by(kind="undo").one().subject == "b.xlsx"
    # undoing twice is refused, and the same file can be imported again
    assert client.post(f"/admin/uploads/history/{hist['b.xlsx']['id']}/undo", headers=h).status_code == 409
    again = upload(client, h, "sales", xlsx([sale("B1", "2026/11/02", "3", 70), sale("B1", "2026/11/03", "4", 30)], SALES_HEADER), "b.xlsx")
    assert again.json()["status"] == "imported"


def test_replaced_file_cannot_be_undone(client, make_user, db):
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx([sale("B1", "2026/11/01", "1", 100)], SALES_HEADER), "a.xlsx")
    upload(client, h, "sales", xlsx([sale("B1", "2026/11/01", "2", 60)], SALES_HEADER), "b.xlsx")
    a = _hist(client, h)["a.xlsx"]
    assert client.post(f"/admin/uploads/history/{a['id']}/undo", headers=h).status_code == 409
    # the lines a.xlsx kept aside are dropped once a.xlsx can't be undone; b.xlsx keeps a.xlsx's line
    assert [x.replaced_by_id for x in db.query(ReplacedSalesLine).all()] == [_hist(client, h)["b.xlsx"]["id"]]


def test_preview_keeps_nothing_aside(client, make_user, db):
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx([sale("B1", "2026/11/01", "1", 100)], SALES_HEADER), "a.xlsx")
    client.post("/admin/uploads/sales?dry_run=true", headers=h, files={"file": ("b.xlsx", xlsx([sale("B1", "2026/11/01", "2", 60)], SALES_HEADER))})
    assert db.query(ReplacedSalesLine).count() == 0 and _total(db) == 100
    assert _hist(client, h)["a.xlsx"]["can_undo"]
