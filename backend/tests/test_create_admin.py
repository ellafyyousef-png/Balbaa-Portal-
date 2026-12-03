import pytest
from sqlalchemy.orm import sessionmaker

from app import create_admin
from app.models import Role, User
from app.security import verify_password


@pytest.fixture
def cli(db, monkeypatch):
    monkeypatch.setattr(create_admin, "SessionLocal", sessionmaker(bind=db.get_bind(), expire_on_commit=False))
    def run(args, password="newpass123"):
        monkeypatch.setattr(create_admin.getpass, "getpass", lambda prompt="": password)
        create_admin.main(args)
    return run


def test_create_then_reset(cli, db, make_user):
    cli(["9100", "Second admin"])
    u = db.query(User).filter_by(employee_code="9100").one()
    assert u.role == Role.admin and verify_password("newpass123", u.password_hash)
    make_user("9000", Role.admin, active=False)
    cli(["--reset", "9000"], "another12")
    db.expire_all()
    u = db.query(User).filter_by(employee_code="9000").one()
    assert u.is_active and verify_password("another12", u.password_hash)


def test_reset_refuses_non_admin_and_short_password(cli, make_user):
    make_user("5", Role.owner)
    with pytest.raises(SystemExit):
        cli(["--reset", "5"])
    with pytest.raises(SystemExit):
        cli(["9200", "X"], "short")
