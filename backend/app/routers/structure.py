"""Admin › Branches tab: the sector → area → branch tree with per-month flags, branch names seen in sales
files that aren't branches yet, and add / edit / move one branch. Moving keeps all history with the branch
A move takes all history, or only the days from a date on (app/area_history.py); the latest move can be undone."""
import datetime as dt
import difflib
import re

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.area_history import timelines
from app.models import AdminLog, Area, Branch, BranchMove, SalesImport, SalesLine, Role, Sector, Target, UnlistedSalesDay, User
from app.normalize import name_key
from app.audit import log
from app.routers.admin import require_admin

router = APIRouter(prefix="/admin/structure", tags=["admin"])
MONTHS_SHOWN = 3


def _month_add(d: dt.date, n: int) -> dt.date:
    y, m = divmod(d.year * 12 + d.month - 1 + n, 12)
    return dt.date(y, m + 1, 1)


@router.get("")
def structure(month: str | None = None, db: Session = Depends(get_db), _: User = Depends(require_admin)) -> dict:
    newest = db.scalar(select(func.max(SalesLine.sale_date))) or dt.date.today()
    months = [_month_add(newest.replace(day=1), -i).strftime("%Y-%m") for i in range(MONTHS_SHOWN)]
    month = month if month in months else months[0]
    start = dt.date.fromisoformat(month + "-01")
    end = _month_add(start, 1)

    targets = dict(db.execute(select(Target.branch_id, Target.value).where(Target.period == month, Target.line == "total")).all())
    with_sales = set(db.scalars(select(distinct(SalesLine.branch_id)).where(SalesLine.sale_date >= start, SalesLine.sale_date < end)))

    managers: dict[int, str] = {}
    for bid, name in db.execute(select(User.branch_id, User.name).where(
            User.role == Role.branch_manager, User.is_active.is_(True), User.branch_id.is_not(None)).order_by(User.id)):
        managers.setdefault(bid, name)
    area_mgr: dict[int, str] = {}
    for aid, name in db.execute(select(User.area_id, User.name).where(
            User.role == Role.area_manager, User.is_active.is_(True), User.area_id.is_not(None)).order_by(User.id)):
        area_mgr.setdefault(aid, name)
    moves = {m.branch_id: m for m in db.scalars(select(BranchMove).order_by(BranchMove.id))}  # latest per branch
    sectors = []
    for s in db.scalars(select(Sector).order_by(Sector.name)):
        areas = []
        for a in sorted(s.areas, key=lambda x: x.name):
            areas.append({"id": a.id, "name": a.name, "manager": area_mgr.get(a.id), "branches": [
                {"id": b.id, "code": b.code, "name": b.name,
                 "target": float(targets[b.id]) if b.id in targets else None, "has_sales": b.id in with_sales,
                 "manager": managers.get(b.id),
                 "move": {"start": moves[b.id].start, "from": moves[b.id].from_area_id} if b.id in moves else None}
                for b in sorted(a.branches, key=lambda x: x.name)]})
        sectors.append({"id": s.id, "name": s.name, "areas": areas})

    return {"month": month, "months": months, "sectors": sectors, "unlisted": _unlisted(db)}


def _hint(name: str, branches: dict[str, str]) -> dict | None:
    """A likely match for a name that isn't a branch: 'Moharam 2' next to 'Moharam' is probably a second branch,
    a near spelling ('Smoha' for 'Smouha') is probably a typo."""
    key = name_key(name) or ""
    base = re.sub(r"\s*[\d٠-٩]+$", "", key).strip()
    if base != key and base in branches:
        return {"kind": "second", "branch": branches[base]}
    close = difflib.get_close_matches(key, list(branches), n=1, cutoff=0.75)
    return {"kind": "typo", "branch": branches[close[0]]} if close else None


def _unlisted(db: Session) -> list[dict]:
    """Branch names in the sales files that aren't branches, biggest net sales first. For each (name, day) the
    newest file that isn't undone counts, so cumulative daily exports aren't added up twice."""
    newest = (select(UnlistedSalesDay.name, UnlistedSalesDay.sale_date, UnlistedSalesDay.rows, UnlistedSalesDay.net_amount,
                     UnlistedSalesDay.import_id,
                     func.row_number().over(partition_by=(UnlistedSalesDay.name, UnlistedSalesDay.sale_date),
                                            order_by=UnlistedSalesDay.import_id.desc()).label("rn"))
              .join(SalesImport, SalesImport.id == UnlistedSalesDay.import_id).where(SalesImport.undone_at.is_(None))
              .subquery())
    q = (select(newest.c.name, func.sum(newest.c.rows).label("rows"), func.sum(newest.c.net_amount).label("net"),
                func.max(newest.c.sale_date).label("last_date"), func.max(newest.c.import_id).label("last_import"))
         .where(newest.c.rn == 1).group_by(newest.c.name))
    branches: dict[str, str] = {}
    for b in db.scalars(select(Branch)):
        branches[name_key(b.name)] = b.name
        if b.code:
            branches.setdefault(name_key(b.code), b.name)
    out: dict[str, dict] = {}
    for r in db.execute(q):
        k = name_key(r.name)
        if k in branches:
            continue
        u = out.setdefault(k, {"name": r.name, "rows": 0, "net": 0.0, "last_date": None, "last_import": 0})
        u["rows"] += int(r.rows)
        u["net"] += float(r.net)
        u["last_date"] = max(filter(None, [u["last_date"], r.last_date.isoformat()]))
        u["last_import"] = max(u["last_import"], r.last_import)
    # Files imported before sizes were kept only list the names.
    for imp in db.scalars(select(SalesImport).where(SalesImport.unknown_branches.is_not(None), SalesImport.undone_at.is_(None))
                          .order_by(SalesImport.imported_at.desc())):
        for n in imp.unknown_branches.split(", "):
            k = name_key(n)
            if n and k not in branches and k not in out:
                out[k] = {"name": n, "rows": None, "net": None, "last_date": imp.date_to.isoformat() if imp.date_to else None,
                          "last_import": imp.id}
    files = dict(db.execute(select(SalesImport.id, SalesImport.file_name).where(
        SalesImport.id.in_({u["last_import"] for u in out.values()}))).all())
    rows = [{"name": u["name"], "rows": u["rows"], "net": None if u["net"] is None else round(u["net"], 2),
             "last_date": u["last_date"], "last_file": files.get(u["last_import"], ""), "hint": _hint(u["name"], branches)}
            for u in out.values()]
    return sorted(rows, key=lambda u: -(u["net"] if u["net"] is not None else float("-inf")))


class BranchIn(BaseModel):
    code: str = Field(pattern=r"^\d{1,50}$")
    name: str = Field(min_length=1, max_length=100)


class NewBranch(BranchIn):
    area_id: int


class MoveIn(BaseModel):
    area_id: int
    start: dt.date | None = None  # None = all history moves; a date keeps the days before it with the old area


def _clash(db: Session, body: BranchIn, skip_id: int | None = None) -> None:
    for col, val in ((Branch.code, body.code), (Branch.name, body.name.strip())):
        other = db.scalar(select(Branch).where(col == val))
        if other is not None and other.id != skip_id:
            raise HTTPException(status.HTTP_409_CONFLICT, f"{col.key} already used")


def _out(b: Branch) -> dict:
    return {"id": b.id, "code": b.code, "name": b.name, "area_id": b.area_id}


@router.post("/branches", status_code=status.HTTP_201_CREATED)
def add_branch(body: NewBranch, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    if db.get(Area, body.area_id) is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown area")
    _clash(db, body)
    b = Branch(code=body.code, name=body.name.strip(), area_id=body.area_id)
    db.add(b)
    db.commit()
    log(db, admin, "addB", b.name)
    return _out(b)


def _branch(db: Session, branch_id: int) -> Branch:
    b = db.get(Branch, branch_id)
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such branch")
    return b


@router.patch("/branches/{branch_id}")
def edit_branch(branch_id: int, body: BranchIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    b = _branch(db, branch_id)
    _clash(db, body, b.id)
    b.code, b.name = body.code, body.name.strip()
    db.commit()
    log(db, admin, "editB", b.name)
    return _out(b)


@router.post("/branches/{branch_id}/move")
def move_branch(branch_id: int, body: MoveIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    b = _branch(db, branch_id)
    area = db.get(Area, body.area_id)
    if area is None or area.id == b.area_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown area")
    last_start = timelines(db)[b.id][-1][0]
    if body.start is not None and last_start is not None and body.start <= last_start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "start must be after the last move")
    db.add(BranchMove(branch_id=b.id, from_area_id=b.area_id, to_area_id=area.id, start=body.start))
    b.area_id = area.id
    db.commit()
    where = f"{area.sector.name} · {area.name}"
    log(db, admin, "move", b.name, where if body.start is None else f"{where} · {body.start.isoformat()}")
    return _out(b)


@router.post("/branches/{branch_id}/move/undo")
def undo_move(branch_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    """Cancel the branch's latest move: it goes back to the area it came from, with all its days."""
    b = _branch(db, branch_id)
    m = db.scalar(select(BranchMove).where(BranchMove.branch_id == b.id).order_by(BranchMove.id.desc()).limit(1))
    if m is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This branch has no move to undo")
    b.area_id = m.from_area_id
    db.delete(m)
    db.commit()
    area = db.get(Area, b.area_id)
    log(db, admin, "unmove", b.name, f"{area.sector.name} · {area.name}")
    return _out(b)


# ---------- Admin › Targets tab: read-only grid of what the targets sheet loaded.
LINES = ("total", "pushing", "must", "cosmetics")


def _quarter(d: dt.date) -> tuple[str, list[str]]:
    q = (d.month - 1) // 3
    return f"{d.year}-Q{q + 1}", [f"{d.year}-{q * 3 + i + 1:02d}" for i in range(3)]


@router.get("/targets")
def targets(period: str | None = None, db: Session = Depends(get_db), _: User = Depends(require_admin)) -> dict:
    newest = db.scalar(select(func.max(SalesLine.sale_date))) or dt.date.today()
    this = newest.replace(day=1)
    qkey, qmonths = _quarter(this)
    periods = [this.strftime("%Y-%m"), _month_add(this, 1).strftime("%Y-%m"), qkey]
    period = period if period in periods else periods[0]
    is_q = period == qkey
    keys = [period, *qmonths] if is_q else [period]

    tg = {(t.branch_id, t.period, t.line): float(t.value) for t in db.scalars(select(Target).where(Target.period.in_(keys)))}
    rows = []
    for b in db.scalars(select(Branch).order_by(Branch.name)):
        cells = {}
        for ln in LINES:
            v = tg.get((b.id, period, ln))
            if v is not None:
                cells[ln] = {"value": v, "source": "sheet"}
            elif is_q and all((b.id, m, ln) in tg for m in qmonths):
                cells[ln] = {"value": sum(tg[(b.id, m, ln)] for m in qmonths), "source": "months"}
            else:
                cells[ln] = {"value": None, "source": "missing"}
        rows.append({"id": b.id, "name": b.name, "area": b.area.name, "sector_id": b.area.sector_id, "lines": cells})
    sectors = [{"id": s.id, "name": s.name} for s in db.scalars(select(Sector).order_by(Sector.name))]
    return {"period": period, "periods": periods, "sectors": sectors, "rows": rows}


# ---------- Admin › Overview tab: data health counts and the periods the dashboards can show.
@router.get("/overview")
def overview(db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    from app.routers.accounts import _issue  # local import: accounts imports admin, not structure

    newest = db.scalar(select(func.max(SalesLine.sale_date)))
    tree = structure(None, db, admin)
    branches = [b for s in tree["sectors"] for a in s["areas"] for b in a["branches"]]
    periods = []
    if newest is not None:
        for m in tree["months"]:
            start = dt.date.fromisoformat(m + "-01")
            end = _month_add(start, 1)
            days = db.scalar(select(func.count(distinct(SalesLine.sale_date))).where(SalesLine.sale_date >= start, SalesLine.sale_date < end))
            periods.append({"period": m, "days_loaded": days, "days": (end - start).days})
        qkey, qmonths = _quarter(newest)
        qstart = dt.date.fromisoformat(qmonths[0] + "-01")
        qend = _month_add(dt.date.fromisoformat(qmonths[-1] + "-01"), 1)
        qdays = db.scalar(select(func.count(distinct(SalesLine.sale_date))).where(SalesLine.sale_date >= qstart, SalesLine.sale_date < qend))
        periods.append({"period": qkey, "days_loaded": qdays, "days": (qend - qstart).days})
    return {
        "through": newest.isoformat() if newest else None, "month": tree["month"], "periods": periods,
        "users_with_issues": sum(1 for u in db.scalars(select(User)) if _issue(u)),
        "no_target": sum(1 for b in branches if b["target"] is None),
        "unlisted": len(tree["unlisted"]), "branches": len(branches),
    }


@router.get("/log")
def change_log(limit: int = 20, db: Session = Depends(get_db), _: User = Depends(require_admin)) -> list[dict]:
    """Recent admin changes, newest first."""
    rows = db.execute(select(AdminLog, User.name).outerjoin(User, User.id == AdminLog.actor_id)
                      .order_by(AdminLog.id.desc()).limit(min(max(limit, 1), 100))).all()
    return [{"at": g.at, "by": by, "kind": g.kind, "subject": g.subject, "detail": g.detail} for g, by in rows]
