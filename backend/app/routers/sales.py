"""Sales overview for managers: sales vs target per branch and line, scoped to what the user may see."""
import calendar
import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import Area, Branch, SalesLine, Sector, Target, User
from app.scope import allowed_branch_ids

router = APIRouter(prefix="/sales", tags=["sales"])

LINES = ["total", "pushing", "must", "cosmetics"]


def _is(col, *names: str):
    """Exact match on a sales column, ignoring case and spaces at the ends."""
    return func.lower(func.trim(col)).in_([n.lower() for n in names])


# How each target line is counted from sales lines (owner, 2026-11-30):
# pushing = القسم "pushing list"; must = القسم "cosmo must sales" (in pieces);
# cosmetics = فئة التصنيف one of medical cosmetics, صبغات, برفان, مستحضرات تجميل, مستلزمات اطفال.
COSMETIC_CATEGORIES = ("medical cosmetics", "صبغات", "برفان", "مستحضرات تجميل", "مستلزمات اطفال", "مستلزمات أطفال")
LINE_FILTER = {
    "total": None,
    "pushing": _is(SalesLine.department, "pushing list"),
    "must": _is(SalesLine.department, "cosmo must sales", "cosmo must sale"),
    "cosmetics": _is(SalesLine.category, *COSMETIC_CATEGORIES),
}
# "Cosmo must sale" targets are in pieces, the others in EGP.
LINE_VALUE = {"must": SalesLine.quantity}


def _amount(line: str):
    value = LINE_VALUE.get(line, SalesLine.net_amount)
    cond = LINE_FILTER[line]
    return func.coalesce(func.sum(value if cond is None else case((cond, value), else_=0)), 0)


def _period(kind: str, through: dt.date) -> tuple[dt.date, dt.date, str, list[str]]:
    """(start, end, target period key, month keys inside it)."""
    if kind == "month":
        start = through.replace(day=1)
        end = through.replace(day=calendar.monthrange(through.year, through.month)[1])
        key = f"{through:%Y-%m}"
        return start, end, key, [key]
    q = (through.month - 1) // 3
    start = dt.date(through.year, q * 3 + 1, 1)
    last_month = q * 3 + 3
    end = dt.date(through.year, last_month, calendar.monthrange(through.year, last_month)[1])
    months = [f"{through.year}-{m:02d}" for m in range(q * 3 + 1, q * 3 + 4)]
    return start, end, f"{through.year}-Q{q + 1}", months


def _same_days_last_month(through: dt.date) -> tuple[dt.date, dt.date]:
    first = through.replace(day=1)
    prev_end = first - dt.timedelta(days=1)
    prev_start = prev_end.replace(day=1)
    return prev_start, min(prev_end, prev_start.replace(day=1) + dt.timedelta(days=through.day - 1))


def _sum_by_branch(db: Session, ids: list[int], start: dt.date, end: dt.date) -> dict[int, dict[str, Decimal]]:
    q: Select = (
        select(SalesLine.branch_id, *[_amount(ln).label(ln) for ln in LINES])
        .where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, end))
        .group_by(SalesLine.branch_id)
    )
    return {r.branch_id: {ln: Decimal(getattr(r, ln)) for ln in LINES} for r in db.execute(q)}


def _sellers(db: Session, ids: list[int], start: dt.date, through: dt.date, lm: tuple[dt.date, dt.date],
             month_start: dt.date) -> list[dict]:
    """One row per (branch, seller): line sales for the period, invoices and item lines (sales only, returns
    left out), and the same-days-last-month figures for growth. Sellers are matched by name, as in the sheet."""
    name = func.trim(SalesLine.seller_name)
    sale_only = SalesLine.is_return.is_(False)

    def grouped(a: dt.date, b: dt.date, extra: bool = False):
        cols = [SalesLine.branch_id, name.label("seller"), *[_amount(ln).label(ln) for ln in LINES]]
        if extra:
            cols += [func.count(func.distinct(case((sale_only, SalesLine.invoice_no)))).label("invoices"),
                     func.coalesce(func.sum(case((sale_only, 1), else_=0)), 0).label("items")]
        q = (select(*cols).where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(a, b),
                                 SalesLine.seller_name.is_not(None), name != "")
             .group_by(SalesLine.branch_id, name))
        return {(r.branch_id, r.seller): r for r in db.execute(q)}

    now = grouped(start, through, extra=True)
    month = now if month_start == start else grouped(month_start, through)
    last = grouped(*lm)
    out = []
    for (bid, seller), r in now.items():
        m, lr = month.get((bid, seller)), last.get((bid, seller))
        out.append({
            "branch_id": bid, "name": seller, "invoices": int(r.invoices), "items": int(r.items),
            "lines": {ln: {"sales": _num(getattr(r, ln)), "month_sales": _num(getattr(m, ln)) if m else 0.0,
                           "last_same_days": _num(getattr(lr, ln)) if lr else 0.0} for ln in LINES},
        })
    return out


def _num(v: Decimal | float | int) -> float:
    return round(float(v), 2)


@router.get("/overview")
def overview(
    period: str = Query("month", pattern="^(month|quarter)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Everything the manager screen needs for one period. Sales up to the newest loaded day in the user's scope."""
    ids = allowed_branch_ids(db, user)
    if not ids:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No branches in your scope")
    through = db.scalar(select(func.max(SalesLine.sale_date)).where(SalesLine.branch_id.in_(ids)))
    branches = db.execute(
        select(Branch.id, Branch.name, Area.id.label("area_id"), Area.name.label("area"), Sector.id.label("sector_id"),
               Sector.name.label("sector"))
        .join(Area, Branch.area_id == Area.id).join(Sector, Area.sector_id == Sector.id)
        .where(Branch.id.in_(ids)).order_by(Branch.name)
    ).all()
    if through is None:
        return {"through": None, "branches": [
            {"id": b.id, "name": b.name, "area_id": b.area_id, "area": b.area, "sector_id": b.sector_id, "sector": b.sector}
            for b in branches]}

    start, end, key, months = _period(period, through)
    now = _sum_by_branch(db, ids, start, through)
    lm_start, lm_end = _same_days_last_month(through)
    last = _sum_by_branch(db, ids, lm_start, lm_end)
    month_now = now if period == "month" else _sum_by_branch(db, ids, through.replace(day=1), through)

    # Targets: the period's own row; a quarter without one is the sum of its months.
    tg: dict[tuple[int, str, str], Decimal] = {}
    for t in db.scalars(select(Target).where(Target.branch_id.in_(ids), Target.period.in_([key, *months]))):
        tg[(t.branch_id, t.period, t.line)] = t.value

    def target(bid: int, ln: str) -> float | None:
        if (bid, key, ln) in tg:
            return _num(tg[(bid, key, ln)])
        parts = [tg.get((bid, m, ln)) for m in months]
        return _num(sum(parts)) if period == "quarter" and all(p is not None for p in parts) else None

    zero = {ln: Decimal(0) for ln in LINES}
    out_branches = []
    for b in branches:
        s, l, mn = now.get(b.id, zero), last.get(b.id, zero), month_now.get(b.id, zero)
        out_branches.append({
            "id": b.id, "name": b.name, "area_id": b.area_id, "area": b.area, "sector_id": b.sector_id, "sector": b.sector,
            "lines": {ln: {"sales": _num(s[ln]), "target": target(b.id, ln), "month_sales": _num(mn[ln]),
                           "last_same_days": _num(l[ln])} for ln in LINES},
        })

    # Daily series for the period, summed over the scope (the screen draws one line at a time).
    daily_q = (
        select(SalesLine.sale_date, *[_amount(ln).label(ln) for ln in LINES])
        .where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, through))
        .group_by(SalesLine.sale_date).order_by(SalesLine.sale_date)
    )
    daily = [{"date": r.sale_date, **{ln: _num(getattr(r, ln)) for ln in LINES}} for r in db.execute(daily_q)]

    return {
        "through": through,
        "period": {"kind": period, "key": key, "start": start, "end": end,
                   "days": (end - start).days + 1, "elapsed": (through - start).days + 1},
        "month": {"days": calendar.monthrange(through.year, through.month)[1], "elapsed": through.day},
        "branches": out_branches,
        "daily": daily,
        "sellers": _sellers(db, ids, start, through, (lm_start, lm_end), through.replace(day=1)),
    }
