from app.models import Role
from tests.conftest import login


def _admin(client, make_user):
    make_user("9000", Role.admin)
    return {"Authorization": "Bearer " + login(client, "9000").json()["access_token"]}


def test_list_shows_scope_and_issues(client, make_user, db):
    h = _admin(client, make_user)
    make_user("1", Role.area_manager, area_id=2)
    make_user("2", Role.branch_manager)                 # no scope
    make_user("3", Role.branch_manager, area_id=1)      # scope at the wrong level
    r = client.get("/admin/accounts", headers=h).json()
    by = {u["code"]: u for u in r["users"]}
    assert by["1"]["scope"] == {"level": "area", "id": 2, "name": "User 1"}  # areas are named after their manager and by["1"]["issue"] is None
    assert by["2"]["issue"] == "scope_missing"
    assert by["3"]["issue"] == "scope_unknown"
    assert [b["name"] for b in r["scopes"]["branch"]] == ["B1", "B2", "B3", "B4"]
    assert r["scope_level"]["supervisor"] == "area"


def test_non_admin_is_refused(client, make_user):
    make_user("5", Role.owner)
    h = {"Authorization": "Bearer " + login(client, "5").json()["access_token"]}
    assert client.get("/admin/accounts", headers=h).status_code == 403


def test_add_edit_password_delete(client, make_user):
    h = _admin(client, make_user)
    body = {"code": "77", "name": "New One", "role": "branch_manager", "scope_id": 3, "password": "pass1234"}
    r = client.post("/admin/accounts", json=body, headers=h)
    assert r.status_code == 201 and r.json()["scope"]["name"] == "B3"
    assert client.post("/admin/accounts", json=body, headers=h).status_code == 409
    assert login(client, "77", "pass1234").status_code == 200

    r = client.patch("/admin/accounts/77", json={"name": "New One", "role": "owner", "active": False}, headers=h)
    assert r.json()["scope"] is None and r.json()["active"] is False
    assert login(client, "77", "pass1234").status_code != 200

    client.patch("/admin/accounts/77", json={"name": "New One", "role": "owner", "active": True}, headers=h)
    assert client.put("/admin/accounts/77/password", json={"password": "x"}, headers=h).status_code == 422
    assert client.put("/admin/accounts/77/password", json={"password": "newpass99"}, headers=h).status_code == 200
    assert login(client, "77", "newpass99").status_code == 200

    assert client.delete("/admin/accounts/77", headers=h).status_code == 204
    assert client.get("/admin/accounts", headers=h).json()["users"][-1]["code"] == "9000"


def test_scope_required_and_self_protected(client, make_user):
    h = _admin(client, make_user)
    bad = {"code": "8", "name": "X", "role": "area_manager", "password": "pass1234"}
    assert client.post("/admin/accounts", json=bad, headers=h).status_code == 422
    assert client.patch("/admin/accounts/9000", json={"name": "Me", "role": "owner"}, headers=h).status_code == 422
    assert client.delete("/admin/accounts/9000", headers=h).status_code == 422


def test_account_with_decisions_is_kept(client, make_user, db):
    import datetime as dt
    from app.models import Decision
    h = _admin(client, make_user)
    u = make_user("12", Role.branch_manager, branch_id=1)
    db.add(Decision(user_id=u.id, branch_id=1, action="custom", decided_on=dt.date(2026, 11, 1)))
    db.commit()
    assert client.delete("/admin/accounts/12", headers=h).status_code == 409


def test_view_as_is_read_only(client, make_user):
    h = _admin(client, make_user)
    make_user("20", Role.area_manager, area_id=1)
    make_user("21", Role.branch_manager)  # scope missing -> can't be viewed
    tok = client.post("/admin/accounts/20/view-as", headers=h).json()["access_token"]
    v = {"Authorization": "Bearer " + tok}
    assert client.get("/auth/me", headers=v).json()["employee_code"] == "20"
    assert client.post("/decisions", json={"action": "custom", "note": "x"}, headers=v).status_code == 403
    assert client.get("/admin/accounts", headers=v).status_code == 403
    assert client.post("/admin/accounts/21/view-as", headers=h).status_code == 422
    assert client.post("/admin/accounts/9000/view-as", headers=h).status_code == 422
