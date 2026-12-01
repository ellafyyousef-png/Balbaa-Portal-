import os

os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough-123")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import line_rules
from app.db import Base, get_db
from app.main import app
from app.models import Area, Branch, Role, Sector, User
from app.security import hash_password


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    line_rules.reset_cache()
    session = sessionmaker(bind=engine, expire_on_commit=False)()

    # Sector 1 -> Area 1 (branches 1, 2) + Area 2 (branch 3); Sector 2 -> Area 3 (branch 4)
    s1, s2 = Sector(id=1, name="S1"), Sector(id=2, name="S2")
    a1, a2, a3 = Area(id=1, name="A1", sector=s1), Area(id=2, name="A2", sector=s1), Area(id=3, name="A3", sector=s2)
    session.add_all([
        s1, s2, a1, a2, a3,
        Branch(id=1, name="B1", area=a1), Branch(id=2, name="B2", area=a1),
        Branch(id=3, name="B3", area=a2), Branch(id=4, name="B4", area=a3),
    ])
    session.commit()
    yield session
    session.close()


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def make_user(db):
    def _make(code, role, password="secret", active=True, **scope):
        user = User(
            employee_code=code, name=f"User {code}", password_hash=hash_password(password),
            role=role, is_active=active, **scope,
        )
        db.add(user)
        db.commit()
        return user
    return _make


def login(client, code, password="secret"):
    return client.post("/auth/login", json={"employee_code": code, "password": password})
