"""Admin › Settings: the line rules (which sales lines count as pushing / must / cosmetics) and the daily upload deadline."""
import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import line_rules
from app.audit import log
from app.db import get_db
from app.models import AppSetting, SalesLine, User
from app.routers.admin import require_admin

router = APIRouter(prefix="/admin/settings", tags=["admin"])
SEEN_DAYS = 92  # values offered come from the last ~3 months of sales
SEEN_LIMIT = 60


def _seen(db: Session, column: str) -> list[dict]:
    """Values of one sales column in recent files, most rows first, so the admin picks real names."""
    newest = db.scalar(select(func.max(SalesLine.sale_date)))
    if newest is None:
        return []
    col = func.trim(getattr(SalesLine, column))
    q = (select(col.label("name"), func.count().label("rows"))
         .where(SalesLine.sale_date >= newest - dt.timedelta(days=SEEN_DAYS), col.is_not(None), col != "")
         .group_by(col).order_by(func.count().desc()).limit(SEEN_LIMIT))
    merged: dict[str, dict] = {}
    for r in db.execute(q):
        k = r.name.lower()
        if k in merged:
            merged[k]["rows"] += r.rows
        else:
            merged[k] = {"name": r.name, "rows": r.rows}
    return sorted(merged.values(), key=lambda x: -x["rows"])


def _payload(db: Session) -> dict:
    rules = line_rules.load(db)
    return {"rules": rules, "defaults": line_rules.DEFAULT, "columns": line_rules.COLUMN,
            "seen": {c: _seen(db, c) for c in sorted(set(line_rules.COLUMN.values()))}}


@router.get("/line-rules")
def get_line_rules(db: Session = Depends(get_db), _: User = Depends(require_admin)) -> dict:
    return _payload(db)


class LineRules(BaseModel):
    pushing: list[str]
    must: list[str]
    cosmetics: list[str]


@router.put("/line-rules")
def put_line_rules(body: LineRules, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    rules = {k: line_rules.clean(v) for k, v in body.model_dump().items()}
    for k, v in rules.items():
        if not v:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{k}: add at least one name")
        if len(v) > line_rules.MAX_NAMES:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{k}: at most {line_rules.MAX_NAMES} names")
    before = line_rules.load(db)
    line_rules.save(db, rules)
    changed = [k for k in rules if [n.lower() for n in rules[k]] != [n.lower() for n in before[k]]]
    log(db, admin, "rules", ", ".join(changed) or "-")
    return _payload(db)


# ---------- Daily upload deadline: after this hour (portal's local time), a missing file for today is an issue.
DEADLINE_KEY = "upload_deadline_hour"
DEFAULT_DEADLINE = 12


def deadline_hour(db: Session) -> int:
    row = db.get(AppSetting, DEADLINE_KEY)
    try:
        return int(row.value) if row else DEFAULT_DEADLINE
    except ValueError:
        return DEFAULT_DEADLINE


@router.get("/upload-deadline")
def get_deadline(db: Session = Depends(get_db), _: User = Depends(require_admin)) -> dict:
    return {"hour": deadline_hour(db), "default": DEFAULT_DEADLINE}


class Deadline(BaseModel):
    hour: int = Field(ge=0, le=23)


@router.put("/upload-deadline")
def put_deadline(body: Deadline, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    row = db.get(AppSetting, DEADLINE_KEY)
    if row:
        row.value = str(body.hour)
    else:
        db.add(AppSetting(key=DEADLINE_KEY, value=str(body.hour)))
    log(db, admin, "deadline", f"{body.hour:02d}:00")
    return {"hour": body.hour, "default": DEFAULT_DEADLINE}
