from app import line_rules
from app.models import AdminLog, Role
from tests.conftest import login
from tests.test_uploads import SALES_HEADER, admin_headers, sale, upload, xlsx


def _h(client, code):
    return {"Authorization": "Bearer " + login(client, code).json()["access_token"]}


def test_defaults_and_seen_values(client, make_user):
    h = admin_headers(client, make_user)
    rows = [sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/02", "2", 50)]
    rows[0][12] = "Pushing List"
    rows[1][13] = "عطور"
    upload(client, h, "sales", xlsx(rows, SALES_HEADER))
    r = client.get("/admin/settings/line-rules", headers=h).json()
    assert r["rules"] == line_rules.DEFAULT
    assert r["columns"]["cosmetics"] == "category"
    assert "Pushing List" in [x["name"] for x in r["seen"]["department"]]
    assert {"name": "عطور", "rows": 1} in r["seen"]["category"]


def test_save_changes_sales_counting(client, make_user, db):
    h = admin_headers(client, make_user)
    rows = [sale("B1", "2026/11/01", "1", 100), sale("B1", "2026/11/02", "2", 50)]
    rows[1][13] = "عطور"
    upload(client, h, "sales", xlsx(rows, SALES_HEADER))
    make_user("200", Role.area_manager, area_id=1)
    cos = lambda: client.get("/sales/overview", headers=_h(client, "200")).json()["branches"][0]["lines"]["cosmetics"]["sales"]
    assert cos() == 0.0

    body = {"pushing": ["pushing list"], "must": ["cosmo must sales"], "cosmetics": [" عطور ", "عطور", "برفان", ""]}
    r = client.put("/admin/settings/line-rules", json=body, headers=h)
    assert r.status_code == 200
    assert r.json()["rules"]["cosmetics"] == ["عطور", "برفان"]
    assert cos() == 50.0
    assert db.query(AdminLog).filter_by(kind="rules").one().subject == "must, cosmetics"


def test_empty_line_rejected_and_admin_only(client, make_user):
    h = admin_headers(client, make_user)
    bad = {"pushing": [" "], "must": ["x"], "cosmetics": ["y"]}
    assert client.put("/admin/settings/line-rules", json=bad, headers=h).status_code == 422
    make_user("200", Role.area_manager, area_id=1)
    assert client.get("/admin/settings/line-rules", headers=_h(client, "200")).status_code == 403


def test_upload_deadline(client, make_user, db):
    h = admin_headers(client, make_user)
    assert client.get("/admin/settings/upload-deadline", headers=h).json() == {"hour": 12, "default": 12}
    assert client.put("/admin/settings/upload-deadline", json={"hour": 24}, headers=h).status_code == 422
    assert client.put("/admin/settings/upload-deadline", json={"hour": 10}, headers=h).json()["hour"] == 10
    assert client.get("/admin/settings/upload-deadline", headers=h).json()["hour"] == 10
    assert db.query(AdminLog).filter_by(kind="deadline").one().subject == "10:00"
