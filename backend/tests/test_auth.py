import pytest

from app.models import Role
from tests.conftest import login


def me(client, code):
    token = login(client, code).json()["access_token"]
    return client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})


def test_login_ok(client, make_user):
    make_user("100", Role.branch_manager, branch_id=1)
    res = login(client, "100")
    assert res.status_code == 200
    assert res.json()["access_token"]


def test_login_wrong_password(client, make_user):
    make_user("100", Role.branch_manager, branch_id=1)
    assert login(client, "100", "nope").status_code == 401


def test_login_unknown_user(client):
    assert login(client, "999").status_code == 401


def test_login_inactive_user(client, make_user):
    make_user("100", Role.branch_manager, active=False, branch_id=1)
    assert login(client, "100").status_code == 403


def test_password_is_not_stored_plain(make_user):
    user = make_user("100", Role.admin, password="secret")
    assert user.password_hash != "secret"


def test_me_requires_token(client):
    assert client.get("/auth/me").status_code == 401


def test_me_bad_token(client):
    res = client.get("/auth/me", headers={"Authorization": "Bearer garbage"})
    assert res.status_code == 401


def test_me_returns_user(client, make_user):
    make_user("100", Role.branch_manager, branch_id=2)
    body = me(client, "100").json()
    assert body["employee_code"] == "100"
    assert body["role"] == "branch_manager"


@pytest.mark.parametrize(
    "role, scope, expected",
    [
        (Role.admin, {}, [1, 2, 3, 4]),
        (Role.top_management, {}, [1, 2, 3, 4]),
        (Role.owner, {}, [1, 2, 3, 4]),
        (Role.sector_manager, {"sector_id": 1}, [1, 2, 3]),
        (Role.area_manager, {"area_id": 1}, [1, 2]),
        (Role.branch_manager, {"branch_id": 3}, [3]),
        (Role.supervisor, {"area_id": 3}, [4]),
        (Role.branch_manager, {}, []),
    ],
)
def test_scope(client, make_user, role, scope, expected):
    make_user("100", role, **scope)
    assert me(client, "100").json()["allowed_branch_ids"] == expected
