"""Admin › Users tab: list, add, edit, set password, switch sign-in on/off, delete.
The users sheet upload (admin.py) stays the bulk path; this is the one-at-a-time path."""
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.db import get_db
from app.importers import MIN_PASSWORD, SCOPE_LEVEL
from app.area_names import area_labels
from app.models import AdminLog, Area, Branch, Decision, PasswordRequest, ReportFile, ReportSchedule, Role, SalesImport, Sector, User
from app.audit import log
from app.routers.admin import require_admin
from app.security import create_access_token, hash_password

router = APIRouter(prefix="/admin/accounts", tags=["admin"])

LEVEL_MODEL = {"sector": Sector, "area": Area, "branch": Branch}


def _issue(u: User) -> str | None:
    if not u.password_hash:
        return "no_password"
    level = SCOPE_LEVEL.get(u.role)
    if level is None:
        return None
    if not any((u.sector_id, u.area_id, u.branch_id)):
        return "scope_missing"
    if getattr(u, f"{level}_id") is None:  # role changed and the old scope is at another level
        return "scope_unknown"
    return None


def _scope(u: User, names: dict) -> dict | None:
    for level in ("branch", "area", "sector"):
        sid = getattr(u, f"{level}_id")
        if sid is not None:
            return {"level": level, "id": sid, "name": names[level].get(sid, "")}
    return None


def _out(u: User, names: dict) -> dict:
    return {"code": u.employee_code, "name": u.name, "role": u.role.value, "active": u.is_active,
            "scope": _scope(u, names), "issue": _issue(u)}


def _names(db: Session) -> dict:
    names = {lv: {x.id: x.name for x in db.scalars(select(m))} for lv, m in LEVEL_MODEL.items()}
    names["area"] = area_labels(db)
    return names


@router.get("")
def list_accounts(db: Session = Depends(get_db), _: User = Depends(require_admin)) -> dict:
    names = _names(db)
    users = db.scalars(select(User).order_by(User.employee_code)).all()
    scopes = {lv: [{"id": i, "name": n} for i, n in sorted(d.items(), key=lambda kv: kv[1])] for lv, d in names.items()}
    return {"users": [_out(u, names) for u in users], "scopes": scopes, "scope_level": {r.value: lv for r, lv in SCOPE_LEVEL.items()},
            "min_password": MIN_PASSWORD}


class AccountIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    role: Role
    scope_id: int | None = None
    active: bool = True
    password: str | None = None


class NewAccount(AccountIn):
    code: str = Field(pattern=r"^\d{1,50}$")


class PasswordIn(BaseModel):
    password: str


def _check_pw(pw: str | None, required: bool) -> None:
    if (pw is None or pw == "") and required:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Password is required")
    if pw and len(pw) < MIN_PASSWORD:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Password shorter than {MIN_PASSWORD} characters")


def _apply(db: Session, u: User, body: AccountIn) -> None:
    level = SCOPE_LEVEL.get(body.role)
    u.sector_id = u.area_id = u.branch_id = None
    if level:
        if body.scope_id is None or db.get(LEVEL_MODEL[level], body.scope_id) is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Choose a {level}")
        setattr(u, f"{level}_id", body.scope_id)
    u.name, u.role, u.is_active = body.name.strip(), body.role, body.active
    if body.password:
        u.password_hash = hash_password(body.password)


def _get(db: Session, code: str) -> User:
    u = db.scalar(select(User).where(User.employee_code == code))
    if u is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such user")
    return u


@router.post("", status_code=status.HTTP_201_CREATED)
def add_account(body: NewAccount, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    if db.scalar(select(User).where(User.employee_code == body.code)):
        raise HTTPException(status.HTTP_409_CONFLICT, "This code is already used")
    _check_pw(body.password, required=True)
    u = User(employee_code=body.code, password_hash="")
    _apply(db, u, body)
    db.add(u)
    db.commit()
    log(db, admin, "add", u.name)
    return _out(u, _names(db))


@router.patch("/{code}")
def edit_account(code: str, body: AccountIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    u = _get(db, code)
    if u.id == admin.id and (body.role != Role.admin or not body.active):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "You can't remove your own admin access")
    _check_pw(body.password, required=False)
    before = (u.name, u.role, u.sector_id, u.area_id, u.branch_id, u.is_active)
    was_active = u.is_active
    _apply(db, u, body)
    db.commit()
    if before[:5] != (u.name, u.role, u.sector_id, u.area_id, u.branch_id) or body.password:
        log(db, admin, "edit", u.name)
    if was_active != u.is_active:
        log(db, admin, "on" if u.is_active else "off", u.name)
    return _out(u, _names(db))


@router.put("/{code}/password")
def set_password(code: str, body: PasswordIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    u = _get(db, code)
    _check_pw(body.password, required=True)
    u.password_hash = hash_password(body.password)
    db.commit()
    log(db, admin, "pw", u.name)
    return _out(u, _names(db))


@router.delete("/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(code: str, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> Response:
    u = _get(db, code)
    if u.id == admin.id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "You can't delete your own account")
    # Decisions are the decision engine's training data, so an account that has them is switched off instead.
    if db.scalar(select(Decision.id).where(Decision.user_id == u.id).limit(1)) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This account has recorded decisions; switch it off instead")
    # Upload history keeps the file, just not who uploaded it.
    db.execute(update(SalesImport).where(SalesImport.imported_by_id == u.id).values(imported_by_id=None))
    db.execute(update(AdminLog).where(AdminLog.actor_id == u.id).values(actor_id=None))
    db.execute(delete(ReportSchedule).where(ReportSchedule.user_id == u.id))
    db.execute(delete(ReportFile).where(ReportFile.user_id == u.id))
    db.execute(update(PasswordRequest).where(PasswordRequest.decided_by_id == u.id).values(decided_by_id=None))
    db.execute(delete(PasswordRequest).where(PasswordRequest.user_id == u.id))
    name = u.name
    db.delete(u)
    db.commit()
    log(db, admin, "del", name)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{code}/view-as")
def view_as(code: str, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    """A read-only token (1 hour) to see the portal exactly as this user does."""
    u = _get(db, code)
    if u.role == Role.admin or not u.is_active or _issue(u):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This account can't be viewed")
    return {"access_token": create_access_token(u.id, viewer_id=admin.id), "token_type": "bearer"}
