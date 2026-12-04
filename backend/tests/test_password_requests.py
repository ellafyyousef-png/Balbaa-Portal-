import datetime as dt

from app.models import AdminLog, PasswordRequest
from tests.conftest import login


def _admin(client, make_user):
    make_user("9000", "admin")
    return {"Authorization": "Bearer " + login(client, "9000").json()["access_token"]}


def test_full_flow(client, db, make_user):
    h = _admin(client, make_user)
    make_user("100", "branch_manager", branch_id=1)
    r = client.post("/auth/forgot", json={"employee_code": "100"})
    assert r.status_code == 201
    proof = {"id": r.json()["id"], "secret": r.json()["secret"]}
    assert client.post("/auth/forgot/status", json=proof).json() == {"status": "pending"}
    # Not approved yet: no reset.
    assert client.post("/auth/forgot/reset", json={**proof, "new": "newpass99"}).status_code == 409

    rows = client.get("/admin/password-requests", headers=h).json()
    assert [(x["code"], x["scope"]["name"]) for x in rows] == [("100", "B1")]
    assert client.post(f"/admin/password-requests/{proof['id']}/approve", headers=h).status_code == 204
    assert client.get("/admin/password-requests", headers=h).json() == []
    assert client.post("/auth/forgot/status", json=proof).json() == {"status": "approved"}

    assert client.post("/auth/forgot/reset", json={**proof, "new": "short"}).status_code == 422
    assert client.post("/auth/forgot/reset", json={**proof, "new": "newpass99"}).status_code == 204
    assert login(client, "100", "secret").status_code == 401
    assert login(client, "100", "newpass99").status_code == 200
    # Used once only.
    assert client.post("/auth/forgot/reset", json={**proof, "new": "another99"}).status_code == 409
    kinds = {x.kind for x in db.query(AdminLog)}
    assert {"pwok", "pwreset"} <= kinds


def test_wrong_secret_and_unknown_code(client, make_user):
    make_user("100", "branch_manager", branch_id=1)
    make_user("101", "branch_manager", active=False, branch_id=1)
    assert client.post("/auth/forgot", json={"employee_code": "999"}).status_code == 404
    assert client.post("/auth/forgot", json={"employee_code": "101"}).status_code == 403
    rid = client.post("/auth/forgot", json={"employee_code": "100"}).json()["id"]
    assert client.post("/auth/forgot/status", json={"id": rid, "secret": "x" * 40}).status_code == 404


def test_reject_new_request_and_expiry(client, db, make_user):
    h = _admin(client, make_user)
    make_user("100", "branch_manager", branch_id=1)
    first = client.post("/auth/forgot", json={"employee_code": "100"}).json()
    second = client.post("/auth/forgot", json={"employee_code": "100"}).json()
    # A new request replaces the open one.
    assert client.post("/auth/forgot/status", json={"id": first["id"], "secret": first["secret"]}).json()["status"] == "cancelled"
    assert len(client.get("/admin/password-requests", headers=h).json()) == 1
    assert client.post(f"/admin/password-requests/{second['id']}/reject", headers=h).status_code == 204
    assert client.post("/auth/forgot/status", json={"id": second["id"], "secret": second["secret"]}).json()["status"] == "rejected"
    assert client.post(f"/admin/password-requests/{second['id']}/approve", headers=h).status_code == 409

    third = client.post("/auth/forgot", json={"employee_code": "100"}).json()
    db.get(PasswordRequest, third["id"]).created_at = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=25)
    db.commit()
    assert client.post("/auth/forgot/status", json={"id": third["id"], "secret": third["secret"]}).json()["status"] == "expired"
    assert client.get("/admin/password-requests", headers=h).json() == []


def test_admin_only_and_cancel(client, make_user):
    make_user("100", "branch_manager", branch_id=1)
    h = {"Authorization": "Bearer " + login(client, "100").json()["access_token"]}
    assert client.get("/admin/password-requests", headers=h).status_code == 403
    r = client.post("/auth/forgot", json={"employee_code": "100"}).json()
    proof = {"id": r["id"], "secret": r["secret"]}
    assert client.post("/auth/forgot/cancel", json=proof).status_code == 204
    assert client.post("/auth/forgot/status", json=proof).json()["status"] == "cancelled"


def test_delete_account_with_request(client, make_user):
    h = _admin(client, make_user)
    make_user("100", "branch_manager", branch_id=1)
    client.post("/auth/forgot", json={"employee_code": "100"})
    assert client.delete("/admin/accounts/100", headers=h).status_code == 204
    assert client.get("/admin/password-requests", headers=h).json() == []
