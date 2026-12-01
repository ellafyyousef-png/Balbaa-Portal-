"""Admin › Settings: the line rules (which sales lines count as pushing / must / cosmetics)."""
import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import line_rules
from app.audit import log
from app.db import get_db
from app.models import SalesLine, User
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
