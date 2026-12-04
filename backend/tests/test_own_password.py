from app.models import AdminLog
from tests.conftest import login


def _auth(client, code, pw="secret"):
    return {"Authorization": "Bearer " + login(client, code, pw).json()["access_token"]}


def test_change_own_password(client, db, make_user):
    make_user("9000", "admin")
    h = _auth(client, "9000")
    r = client.put("/auth/password", json={"current": "secret", "new": "newpass99"}, headers=h)
    assert r.status_code == 204
    assert login(client, "9000", "secret").status_code == 401
    assert login(client, "9000", "newpass99").status_code == 200
    assert db.query(AdminLog).filter_by(kind="mypw").count() == 1


def test_wrong_current_or_short(client, make_user):
    make_user("9000", "admin")
    h = _auth(client, "9000")
    assert client.put("/auth/password", json={"current": "nope", "new": "newpass99"}, headers=h).status_code == 403
    assert client.put("/auth/password", json={"current": "secret", "new": "short"}, headers=h).status_code == 422
    assert login(client, "9000", "secret").status_code == 200


def test_view_as_token_cannot_change(client, make_user):
    make_user("9000", "admin")
    make_user("100", "branch_manager", branch_id=1)
    h = _auth(client, "9000")
    tok = client.post("/admin/accounts/100/view-as", headers=h).json()["access_token"]
    r = client.put("/auth/password", json={"current": "secret", "new": "newpass99"}, headers={"Authorization": "Bearer " + tok})
    assert r.status_code == 403
    assert login(client, "100", "secret").status_code == 200


def test_managers_and_beauty_roles_change_own_password(client, make_user):
    make_user("100", "branch_manager", branch_id=1)
    make_user("200", "cosmetics_manager")
    for code in ("100", "200"):
        h = _auth(client, code)
        assert client.put("/auth/password", json={"current": "secret", "new": "newpass99"}, headers=h).status_code == 204
        assert login(client, code, "newpass99").status_code == 200
