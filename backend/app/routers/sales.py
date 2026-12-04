"""Sales overview for managers: sales vs target per branch and line, scoped to what the user may see."""
import calendar
import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.orm import Session

from app import line_rules
from app.db import get_db
from app.deps import get_current_user
from app.area_history import Scope, Segment, scope
from app.models import Role, SalesLine, Target, User

router = APIRouter(prefix="/sales", tags=["sales"])

LINES = ["total", "pushing", "must", "cosmetics"]
# Beauty roles only see the beauty lines (the owner's rule: they follow cosmetics, not the whole branch).
BEAUTY_ROLES = {Role.cosmetics_manager, Role.supervisor}
BEAUTY_LINES = ["cosmetics", "must"]


def lines_for(user: User) -> list[str]:
    return BEAUTY_LINES if user.role in BEAUTY_ROLES else LINES


def _is(col, *names: str):
    """Exact match on a sales column, ignoring case and spaces at the ends."""
    return func.lower(func.trim(col)).in_([n.lower() for n in names])


def _filter(line: str):
    """The condition for one line, from the admin's line rules (app/line_rules.py). None = every sales line."""
    if line == "total":
        return None
    col, names = getattr(SalesLine, line_rules.COLUMN[line]), line_rules.current()[line]
    if line in line_rules.CONTAINS:
        return or_(*[func.lower(col).contains(n.lower(), autoescape=True) for n in names])
    return _is(col, *names)


# "Cosmo must sale" and TSF targets are in pieces, the others in EGP.
LINE_VALUE = {"must": SalesLine.quantity, "tsf": SalesLine.quantity}


def _amount(line: str):
    value = LINE_VALUE.get(line, SalesLine.net_amount)
    cond = _filter(line)
    return func.coalesce(func.sum(value if cond is None else case((cond, value), else_=0)), 0)


def _period(kind: str, through: dt.date) -> tuple[dt.date, dt.date, str, list[str]]:
    """(start, end, target period key, month keys inside it). A day uses its month's target."""
    if kind == "day":
        key = f"{through:%Y-%m}"
        return through, through, key, [key]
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


def _sum_by_row(db: Session, sc: Scope, start: dt.date, end: dt.date,
                lines: list[str] = LINES) -> dict[str, dict[str, Decimal]]:
    """Line totals per branch row (a branch moved "from a date" has one row per area)."""
    q: Select = (
        select(sc.key, *[_amount(ln).label(ln) for ln in lines])
        .where(sc.where, SalesLine.sale_date.between(start, end))
        .group_by(sc.key)
    )
    return {r.row: {ln: Decimal(getattr(r, ln)) for ln in lines} for r in db.execute(q)}


def targets_for(db: Session, segs: list[Segment], key: str, months: list[str], lines: list[str]):
    """target(segment, line): the period's own target, else (quarter) the sum of its months. A branch that moved
    inside the period gets the part of each target that matches its days in that area."""
    ids = sorted({s.branch_id for s in segs})
    tg: dict[tuple[int, str, str], Decimal] = {}
    for t in db.scalars(select(Target).where(Target.branch_id.in_(ids), Target.period.in_([key, *months]),
                                             Target.line.in_(lines))):
        tg[(t.branch_id, t.period, t.line)] = t.value

    def bounds(p: str) -> tuple[dt.date, dt.date]:
        if "Q" in p:
            y, q = int(p[:4]), int(p[-1])
            return dt.date(y, q * 3 - 2, 1), dt.date(y, q * 3, calendar.monthrange(y, q * 3)[1])
        y, m = int(p[:4]), int(p[5:7])
        return dt.date(y, m, 1), dt.date(y, m, calendar.monthrange(y, m)[1])

    def target(s: Segment, ln: str) -> float | None:
        bid = s.branch_id
        if (bid, key, ln) in tg:
            return _num(float(tg[(bid, key, ln)]) * s.share(*bounds(key)))
        parts = [tg.get((bid, m, ln)) for m in months]
        if len(months) > 1 and all(p is not None for p in parts):
            return _num(sum(float(p) * s.share(*bounds(m)) for p, m in zip(parts, months)))
        return None
    return target


def _invoice_counts(db: Session, keys: list, where: list, flag=None) -> dict[tuple, tuple[int, int]]:
    """Distinct invoices per key (and how many of them have a line matching flag), counted in two steps: group the
    lines by invoice first, then count. COUNT(DISTINCT ...) made Postgres sort every line of the period, which
    is what made the quarter slow."""
    inner_cols = [*keys, SalesLine.invoice_no]
    if flag is not None:
        inner_cols.append(func.max(case((flag, 1), else_=0)).label("f"))
    inner = select(*inner_cols).where(*where).group_by(*keys, SalesLine.invoice_no).subquery()
    outer_keys = [inner.c[k.name] for k in keys]
    flagged = func.coalesce(func.sum(inner.c.f), 0) if flag is not None else func.sum(0)
    q = select(*outer_keys, func.count().label("n"), flagged.label("f")).group_by(*outer_keys)
    return {tuple(r[:len(keys)]): (int(r.n), int(r.f or 0)) for r in db.execute(q)}


def _sellers(db: Session, sc: Scope, start: dt.date, through: dt.date, lm: tuple[dt.date, dt.date],
             month_start: dt.date, lines: list[str] = LINES) -> list[dict]:
    """One row per (branch, seller): line sales for the period, invoices and item lines (sales only, returns
    left out), and the same-days-last-month figures for growth. Sellers are matched by name, as in the sheet."""
    name = func.trim(SalesLine.seller_name)
    sale_only = SalesLine.is_return.is_(False)

    def grouped(a: dt.date, b: dt.date, extra: bool = False):
        cols = [sc.key, name.label("seller"), *[_amount(ln).label(ln) for ln in lines]]
        if extra:
            cols.append(func.coalesce(func.sum(case((sale_only, 1), else_=0)), 0).label("items"))
        q = (select(*cols).where(sc.where, SalesLine.sale_date.between(a, b),
                                 SalesLine.seller_name.is_not(None), name != "")
             .group_by(sc.key, name))
        return {(r.row, r.seller): r for r in db.execute(q)}

    now = grouped(start, through, extra=True)
    invoices = _invoice_counts(db, [sc.key, name.label("seller")],
                               [sc.where, SalesLine.sale_date.between(start, through),
                                SalesLine.seller_name.is_not(None), name != "", sale_only])
    month = now if month_start == start else grouped(month_start, through)
    last = grouped(*lm)
    out = []
    for (row, seller), r in now.items():
        m, lr = month.get((row, seller)), last.get((row, seller))
        out.append({
            "branch_id": int(row.split("@")[0]), "row": row, "name": seller,
            "invoices": invoices.get((row, seller), (0, 0))[0], "items": int(r.items),
            "lines": {ln: {"sales": _num(getattr(r, ln)), "month_sales": _num(getattr(m, ln)) if m else 0.0,
                           "last_same_days": _num(getattr(lr, ln)) if lr else 0.0} for ln in lines},
        })
    return out


def _num(v: Decimal | float | int) -> float:
    return round(float(v), 2)


@router.get("/overview")
def overview(
    period: str = Query("month", pattern="^(month|quarter|day)$"),
    through: dt.date | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Everything the manager screen needs for one period. Sales up to the newest loaded day in the user's scope,
    or up to `through` when it is earlier (the reports builder asks for last month this way)."""
    line_rules.refresh(db)
    lines = lines_for(user)
    sc = scope(db, user)
    if not sc.segments:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No branches in your scope")
    asked = through
    through = db.scalar(select(func.max(SalesLine.sale_date)).where(SalesLine.branch_id.in_(sc.branch_ids)))
    if through is None:
        return {"through": None, "branches": [s.meta() for s in sc.segments if s.end is None]}
    if asked is not None and asked < through:
        through = asked

    start, end, key, months = _period(period, through)
    lm_start, lm_end = _same_days_last_month(through)
    rows = sc.within(start, through)
    sc = Scope(sc.within(min(start, lm_start), through))
    now = _sum_by_row(db, sc, start, through, lines)
    last = _sum_by_row(db, sc, lm_start, lm_end, lines)
    month_now = now if period == "month" else _sum_by_row(db, sc, through.replace(day=1), through, lines)
    target = targets_for(db, rows, key, months, lines)

    zero = {ln: Decimal(0) for ln in lines}
    out_branches = []
    for b in rows:
        s, l, mn = now.get(b.key, zero), last.get(b.key, zero), month_now.get(b.key, zero)
        out_branches.append({**b.meta(),
            "lines": {ln: {"sales": _num(s[ln]), "target": target(b, ln), "month_sales": _num(mn[ln]),
                           "last_same_days": _num(l[ln])} for ln in lines},
        })

    # Daily series for the period, summed over the scope (the screen draws one line at a time).
    daily_q = (
        select(SalesLine.sale_date, *[_amount(ln).label(ln) for ln in lines])
        .where(sc.where, SalesLine.sale_date.between(start, through))
        .group_by(SalesLine.sale_date).order_by(SalesLine.sale_date)
    )
    daily = [{"date": r.sale_date, **{ln: _num(getattr(r, ln)) for ln in lines}} for r in db.execute(daily_q)]

    return {
        "through": through,
        "lines": lines,
        # A day's target is its month's target spread over the month: target × elapsed ÷ days.
        "period": {"kind": period, "key": key, "start": start, "end": end,
                   "days": calendar.monthrange(through.year, through.month)[1] if period == "day" else (end - start).days + 1,
                   "elapsed": 1 if period == "day" else (through - start).days + 1},
        "month": {"days": calendar.monthrange(through.year, through.month)[1], "elapsed": through.day},
        "branches": out_branches,
        "daily": daily,
        "sellers": _sellers(db, sc, start, through, (lm_start, lm_end), through.replace(day=1), lines),
    }
