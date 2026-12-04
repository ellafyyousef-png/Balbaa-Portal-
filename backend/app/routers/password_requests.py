"""Forgot password without any message (no SMS, WhatsApp or email).

1. The user types their employee code; the portal stores a request and hands the browser a random secret.
2. An admin sees the request in Admin › Users and approves or rejects it.
3. The browser that holds the secret sets the new password. Nobody else can, even with the code.
A request waits 24 hours for the admin; after approval the user has 24 hours to set the password."""
import datetime as dt
import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.area_names import area_labels
from app.audit import log
from app.db import get_db
from app.importers import MIN_PASSWORD
from app.models import Area, Branch, PasswordRequest, Sector, User
from app.routers.admin import require_admin
from app.security import hash_password

router = APIRouter(prefix="/auth/forgot", tags=["auth"])
admin_router = APIRouter(prefix="/admin/password-requests", tags=["admin"])

VALID = dt.timedelta(hours=24)


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _aware(t: dt.datetime) -> dt.datetime:
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)  # SQLite drops the zone


def _hash(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def _state(r: PasswordRequest) -> str:
    """pending | approved | rejected | used | cancelled | expired"""
    if r.status == "pending" and _now() - _aware(r.created_at) > VALID:
        return "expired"
    if r.status == "approved" and r.decided_at and _now() - _aware(r.decided_at) > VALID:
        return "expired"
    return r.status


class AskIn(BaseModel):
    employee_code: str = Field(min_length=1, max_length=50)


class Proof(BaseModel):
    id: int
    secret: str = Field(min_length=10, max_length=200)


class ResetIn(Proof):
    new: str


def _own(db: Session, body: Proof) -> PasswordRequest:
    r = db.get(PasswordRequest, body.id)
    if r is None or not secrets.compare_digest(r.secret_hash, _hash(body.secret)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return r


@router.post("", status_code=status.HTTP_201_CREATED)
def ask(body: AskIn, db: Session = Depends(get_db)) -> dict:
    """Step 1. A new request replaces the user's open one."""
    u = db.scalar(select(User).where(User.employee_code == body.employee_code.strip()))
    if u is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown employee code")
    if not u.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "User is inactive")
    db.execute(update(PasswordRequest).where(PasswordRequest.user_id == u.id, PasswordRequest.status.in_(["pending", "approved"]))
               .values(status="cancelled"))
    secret = secrets.token_urlsafe(32)
    r = PasswordRequest(user_id=u.id, secret_hash=_hash(secret), status="pending", created_at=_now())
    db.add(r)
    db.commit()
    return {"id": r.id, "secret": secret, "status": "pending"}


@router.post("/status")
def check(body: Proof, db: Session = Depends(get_db)) -> dict:
    """Step 2. The browser asks whether the admin has answered."""
    r = _own(db, body)
    return {"status": _state(r)}


@router.post("/cancel", status_code=status.HTTP_204_NO_CONTENT)
def cancel(body: Proof, db: Session = Depends(get_db)) -> None:
    r = _own(db, body)
    if r.status in ("pending", "approved"):
        r.status = "cancelled"
        db.commit()


@router.post("/reset", status_code=status.HTTP_204_NO_CONTENT)
def reset(body: ResetIn, db: Session = Depends(get_db)) -> None:
    """Step 3. Only after approval, only once."""
    r = _own(db, body)
    st = _state(r)
    if st != "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, f"Request is {st}")
    if len(body.new) < MIN_PASSWORD:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Password shorter than {MIN_PASSWORD} characters")
    u = db.get(User, r.user_id)
    if u is None or not u.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "User is inactive")
    u.password_hash = hash_password(body.new)
    r.status = "used"
    log(db, u, "pwreset", u.name)


@admin_router.get("")
def pending(db: Session = Depends(get_db), _: User = Depends(require_admin)) -> list[dict]:
    """Requests waiting for an admin, oldest first."""
    since = _now() - VALID
    rows = db.execute(
        select(PasswordRequest, User).join(User, User.id == PasswordRequest.user_id)
        .where(PasswordRequest.status == "pending").order_by(PasswordRequest.created_at)
    ).all()
    out = []
    areas = area_labels(db) if rows else {}
    for r, u in rows:
        if _aware(r.created_at) < since:
            continue
        scope = None
        for level, model in (("branch", Branch), ("area", Area), ("sector", Sector)):
            sid = getattr(u, f"{level}_id")
            if sid is not None:
                obj = db.get(model, sid)
                name = areas.get(sid, "") if level == "area" else (obj.name if obj else "")
                scope = {"level": level, "name": name}
                break
        out.append({"id": r.id, "code": u.employee_code, "name": u.name, "role": u.role.value, "scope": scope,
                    "at": _aware(r.created_at).isoformat()})
    return out


def _decide(db: Session, rid: int, admin: User, ok: bool) -> None:
    r = db.get(PasswordRequest, rid)
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    if _state(r) != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "Request is no longer waiting")
    r.status = "approved" if ok else "rejected"
    r.decided_at = _now()
    r.decided_by_id = admin.id
    u = db.get(User, r.user_id)
    log(db, admin, "pwok" if ok else "pwno", u.name if u else "")


@admin_router.post("/{rid}/approve", status_code=status.HTTP_204_NO_CONTENT)
def approve(rid: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> None:
    _decide(db, rid, admin, True)


@admin_router.post("/{rid}/reject", status_code=status.HTTP_204_NO_CONTENT)
def reject(rid: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> None:
    _decide(db, rid, admin, False)
