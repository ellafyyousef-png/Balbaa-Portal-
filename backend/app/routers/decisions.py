"""Decisions managers take on weak branch lines, their measured outcome, and the engine's recommendations."""
import calendar
import datetime as dt
from statistics import median

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.engine.model import ACTIONS, HORIZON, LINES, Model, Obs, gap_band, size_band, uplift
from app.engine.optimize import Candidate, choose
from app.area_names import area_labels
from app.models import Branch, Decision, SalesLine, Target, User
from app.routers.sales import _amount
from app.scope import allowed_branch_ids

router = APIRouter(prefix="/decisions", tags=["decisions"])


class DecisionIn(BaseModel):
    action: str
    branch_id: int | None = None
    line: str | None = None
    note: str | None = Field(None, max_length=300)


def _through(db: Session, ids: list[int]) -> dt.date | None:
    return db.scalar(select(func.max(SalesLine.sale_date)).where(SalesLine.branch_id.in_(ids)))


def _daily(db: Session, ids: list[int], start: dt.date, end: dt.date) -> dict[int, dict[str, float]]:
    """Average daily sales per branch and line over the days that have sales in [start, end]."""
    q = (select(SalesLine.branch_id, func.count(func.distinct(SalesLine.sale_date)).label("days"),
                *[_amount(ln).label(ln) for ln in LINES])
         .where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, end))
         .group_by(SalesLine.branch_id))
    return {r.branch_id: {ln: float(getattr(r, ln)) / r.days for ln in LINES} for r in db.execute(q) if r.days}


def _state(db: Session, ids: list[int], through: dt.date) -> dict[int, dict]:
    """Per branch: month pace and daily target per line, recent daily sales, size band."""
    first = through.replace(day=1)
    days = calendar.monthrange(through.year, through.month)[1]
    q = (select(SalesLine.branch_id, *[_amount(ln).label(ln) for ln in LINES])
         .where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(first, through)).group_by(SalesLine.branch_id))
    mtd = {r.branch_id: {ln: float(getattr(r, ln)) for ln in LINES} for r in db.execute(q)}
    recent = _daily(db, ids, through - dt.timedelta(days=HORIZON - 1), through)
    targets: dict[tuple[int, str], float] = {}
    for t in db.scalars(select(Target).where(Target.branch_id.in_(ids), Target.period == f"{through:%Y-%m}")):
        targets[(t.branch_id, t.line)] = float(t.value)
    totals = [d["total"] for d in recent.values() if d["total"] > 0]
    med = median(totals) if totals else 0.0
    out = {}
    for bid in ids:
        r = recent.get(bid, {ln: 0.0 for ln in LINES})
        lines = {}
        for ln in LINES:
            tgt = targets.get((bid, ln))
            pace = None
            if tgt:
                pace = mtd.get(bid, {}).get(ln, 0.0) / (tgt * through.day / days) * 100
            lines[ln] = {"pace": pace, "daily": r[ln], "daily_target": tgt / days if tgt else None}
        out[bid] = {"lines": lines, "size": size_band(r["total"], med)}
    return out


def measure(db: Session, ids: list[int]) -> int:
    """Fill the outcome of decisions whose 7 following days are now loaded. Returns how many were filled."""
    open_ = db.scalars(select(Decision).where(Decision.branch_id.in_(ids), Decision.uplift.is_(None),
                                              Decision.action != "custom", Decision.base_daily.is_not(None))).all()
    last = dict(db.execute(select(SalesLine.branch_id, func.max(SalesLine.sale_date))
                           .where(SalesLine.branch_id.in_(ids)).group_by(SalesLine.branch_id)).all())
    filled = 0
    for d in open_:
        end = d.decided_on + dt.timedelta(days=HORIZON)
        if last.get(d.branch_id) is None or last[d.branch_id] < end:
            continue
        after = _daily(db, [d.branch_id], d.decided_on + dt.timedelta(days=1), end).get(d.branch_id)
        if not after:
            continue
        u = uplift(float(d.base_daily), after[d.line])
        if u is None:
            continue
        d.outcome_daily, d.uplift = round(after[d.line], 2), round(u, 4)
        filled += 1
    if filled:
        db.commit()
    return filled


def _model(db: Session) -> Model:
    """Learn from every measured decision in the company: effects carry over between branches."""
    rows = db.scalars(select(Decision).where(Decision.uplift.is_not(None))).all()
    return Model([Obs(r.action, r.line, r.gap_band, r.size_band, float(r.uplift)) for r in rows
                  if r.action in ACTIONS and r.gap_band and r.size_band])


def _out(d: Decision) -> dict:
    return {"id": d.id, "action": d.action, "branch_id": d.branch_id, "line": d.line, "note": d.note,
            "decided_on": d.decided_on, "uplift": float(d.uplift) if d.uplift is not None else None}


@router.post("", status_code=status.HTTP_201_CREATED)
def record(body: DecisionIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    ids = allowed_branch_ids(db, user)
    if not ids:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No branches in your scope")
    through = _through(db, ids) or dt.date.today()
    if body.action == "custom":
        if not (body.note and body.note.strip()):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A custom task needs a note")
        d = Decision(user_id=user.id, action="custom", note=body.note.strip(), decided_on=through,
                     branch_id=body.branch_id if body.branch_id in ids else None)
    else:
        spec = ACTIONS.get(body.action)
        if spec is None or body.line not in spec["lines"]:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown action or line")
        if body.branch_id not in ids:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Branch outside your scope")
        st = _state(db, ids, through)[body.branch_id]
        ln = st["lines"][body.line]
        d = Decision(user_id=user.id, branch_id=body.branch_id, line=body.line, action=body.action, decided_on=through,
                     pace=round(ln["pace"], 2) if ln["pace"] is not None else None,
                     gap_band=gap_band(ln["pace"]) if ln["pace"] is not None else None, size_band=st["size"],
                     base_daily=round(ln["daily"], 2))
    db.add(d)
    db.commit()
    return _out(d)


@router.get("")
def mine(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict]:
    """The user's decisions for the latest data day (what they ticked today)."""
    ids = allowed_branch_ids(db, user)
    through = _through(db, ids) if ids else None
    if through is None:
        return []
    rows = db.scalars(select(Decision).where(Decision.user_id == user.id, Decision.decided_on == through)
                      .order_by(Decision.id)).all()
    return [_out(d) for d in rows]


@router.delete("/{decision_id}", status_code=status.HTTP_204_NO_CONTENT)
def undo(decision_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> None:
    d = db.get(Decision, decision_id)
    if d is None or d.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    if d.uplift is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Already measured")
    db.delete(d)
    db.commit()


@router.get("/recommend")
def recommend(limit: int = Query(6, ge=1, le=50), db: Session = Depends(get_db),
              user: User = Depends(get_current_user)) -> dict:
    """Best actions for today's weak branch lines in the user's scope, chosen with OR-Tools."""
    ids = allowed_branch_ids(db, user)
    if not ids:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No branches in your scope")
    through = _through(db, ids)
    if through is None:
        return {"through": None, "learned_from": 0, "items": []}
    measure(db, ids)
    model = _model(db)
    state = _state(db, ids, through)
    cands, info = [], {}
    for bid, st in state.items():
        for ln, x in st["lines"].items():
            if x["pace"] is None or x["pace"] >= 100 or not x["daily_target"]:
                continue
            g = gap_band(x["pace"])
            for action, spec in ACTIONS.items():
                if ln not in spec["lines"]:
                    continue
                eff = model.effect(action, ln, g, st["size"])
                gain = eff.mean * x["daily"] / x["daily_target"]
                cands.append(Candidate(bid, ln, action, gain))
                info[(bid, ln, action)] = (eff, x["pace"])
    picked = choose(cands)[:limit]
    labels = area_labels(db)
    names = {b.id: (b.name, labels[b.area_id]) for b in db.execute(
        select(Branch.id, Branch.name, Branch.area_id).where(Branch.id.in_(ids)))}
    items = []
    for c in picked:
        eff, pace = info[(c.branch_id, c.line, c.action)]
        items.append({"branch_id": c.branch_id, "branch": names[c.branch_id][0], "area": names[c.branch_id][1],
                      "line": c.line, "action": c.action, "pace": round(pace, 1), "expected_uplift": round(eff.mean, 4),
                      "evidence": eff.n, "basis": eff.basis, "gain": round(c.gain, 4)})
    learned = db.scalar(select(func.count()).select_from(Decision).where(Decision.uplift.is_not(None))) or 0
    return {"through": through, "learned_from": learned, "items": items}
