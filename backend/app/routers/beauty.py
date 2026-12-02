"""Beauty screen (beauty manager, beauty supervisor, admin): the beauty lines per branch, what the beauty advisors
(the beauty sellers sheet) sold of them, and how advisors sell compared with the branch (AVT, NOI/T, RSP).

Advisors are matched to sales lines by name (the sales sheet has no seller code), ignoring a title such as
"د/" or "ا/" that the ERP puts before the name. Lines follow the admin's line rules (Settings): cosmetics, Cosmo must sale and TSF (both in pieces)."""
import calendar
import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from app import line_rules
from app.db import get_db
from app.deps import get_current_user
from app.models import GLOBAL_ROLES, Area, BeautySeller, Branch, Role, SalesLine, Sector, Target, User
from app.normalize import person_key
from app.routers.sales import LINE_VALUE, _amount, _filter, _invoice_counts, _num, _period, _same_days_last_month
from app.scope import allowed_branch_ids

router = APIRouter(prefix="/beauty", tags=["beauty"])

LINES = ["cosmetics", "must", "tsf"]
BEAUTY_ROLES = GLOBAL_ROLES | {Role.cosmetics_manager, Role.supervisor}


def _advisor_names(db: Session, ids: list[int], start: dt.date, end: dt.date) -> tuple[list[str], dict[str, BeautySeller]]:
    """Seller names as written in the sales lines that belong to a beauty advisor, and name key -> advisor."""
    advisors = {person_key(s.name): s for s in db.scalars(select(BeautySeller))}
    seen = db.scalars(select(func.trim(SalesLine.seller_name)).where(
        SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, end), SalesLine.seller_name.is_not(None)
    ).distinct())
    return [n for n in seen if n and person_key(n) in advisors], advisors


def _by_branch(db: Session, ids: list[int], start: dt.date, end: dt.date, adv: list[str], kpi: bool = False) -> dict:
    """Per branch: each line's sales and the advisors' part; with kpi, the cosmetics invoices / items / sales."""
    is_adv = func.trim(SalesLine.seller_name).in_(adv) if adv else None
    cols = [SalesLine.branch_id]
    for ln in LINES:
        cols.append(_amount(ln).label(ln))
        cols.append((_amount_if(ln, is_adv)).label("a_" + ln))
    if kpi:
        cos = _filter("cosmetics")
        sale = SalesLine.is_return.is_(False)
        for prefix, extra in (("", None), ("a_", is_adv)):
            if prefix and extra is None:  # no advisors in the scope
                cols += [func.sum(0).label(prefix + k) for k in ("inv", "items", "ksales")]
                continue
            both = and_(sale, cos, *([extra] if extra is not None else []))
            cols += [func.sum(0).label(prefix + "inv"),  # filled in below, counted per invoice
                     func.coalesce(func.sum(case((both, 1), else_=0)), 0).label(prefix + "items"),
                     func.coalesce(func.sum(case((both, SalesLine.net_amount), else_=0)), 0).label(prefix + "ksales")]
    q = (select(*cols).where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, end))
         .group_by(SalesLine.branch_id))
    out = {r.branch_id: r._asdict() for r in db.execute(q)}
    if kpi:
        inv = _invoice_counts(db, [SalesLine.branch_id], [SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, end),
                              SalesLine.is_return.is_(False), _filter("cosmetics")], is_adv)
        for bid, row in out.items():
            row["inv"], row["a_inv"] = inv.get((bid,), (0, 0))
    return out


def _amount_if(line: str, is_adv):
    """The line's amount counted only for advisors' sales lines."""
    if is_adv is None:
        return func.sum(0)
    value = LINE_VALUE.get(line, SalesLine.net_amount)
    cond = _filter(line)
    return func.coalesce(func.sum(case((and_(cond, is_adv), value), else_=0)), 0)


@router.get("/overview")
def overview(
    period: str = Query("month", pattern="^(month|quarter)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    if user.role not in BEAUTY_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "The beauty screen is for the beauty team and admins")
    line_rules.refresh(db)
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
    base = [{"id": b.id, "name": b.name, "area_id": b.area_id, "area": b.area, "sector_id": b.sector_id,
             "sector": b.sector} for b in branches]
    if through is None:
        return {"through": None, "branches": base, "advisors": []}

    start, end, key, months = _period(period, through)
    lm_start, lm_end = _same_days_last_month(through)
    adv, advisors = _advisor_names(db, ids, min(start, lm_start), through)
    now = _by_branch(db, ids, start, through, adv, kpi=True)
    last = _by_branch(db, ids, lm_start, lm_end, adv)
    month_now = now if period == "month" else _by_branch(db, ids, through.replace(day=1), through, adv)

    tg: dict[tuple[int, str, str], Decimal] = {}
    for t in db.scalars(select(Target).where(Target.branch_id.in_(ids), Target.period.in_([key, *months]),
                                             Target.line.in_(LINES))):
        tg[(t.branch_id, t.period, t.line)] = t.value

    def target(bid: int, ln: str) -> float | None:
        if (bid, key, ln) in tg:
            return _num(tg[(bid, key, ln)])
        parts = [tg.get((bid, m, ln)) for m in months]
        return _num(sum(parts)) if period == "quarter" and all(p is not None for p in parts) else None

    def g(row, col) -> float:
        return _num(row[col]) if row is not None else 0.0

    out = []
    for b in base:
        s, l, mn = now.get(b["id"]), last.get(b["id"]), month_now.get(b["id"])
        out.append({**b,
            "lines": {ln: {"sales": g(s, ln), "target": target(b["id"], ln), "month_sales": g(mn, ln),
                           "last_same_days": g(l, ln), "advisors": g(s, "a_" + ln)} for ln in LINES},
            "kpi": {k: g(s, k) for k in ("inv", "items", "ksales", "a_inv", "a_items", "a_ksales")}})

    # Daily series over the scope: each line's total and the advisors' part.
    is_adv = func.trim(SalesLine.seller_name).in_(adv) if adv else None
    daily_q = (select(SalesLine.sale_date, *[_amount(ln).label(ln) for ln in LINES],
                      *[_amount_if(ln, is_adv).label("a_" + ln) for ln in LINES])
               .where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, through))
               .group_by(SalesLine.sale_date).order_by(SalesLine.sale_date))
    daily = [{"date": r.sale_date, **{ln: _num(getattr(r, ln)) for ln in LINES},
              **{"a_" + ln: _num(getattr(r, "a_" + ln)) for ln in LINES}} for r in db.execute(daily_q)]

    return {
        "through": through,
        "period": {"kind": period, "key": key, "start": start, "end": end,
                   "days": (end - start).days + 1, "elapsed": (through - start).days + 1},
        "month": {"days": calendar.monthrange(through.year, through.month)[1], "elapsed": through.day},
        "branches": out,
        "daily": daily,
        "advisors": _advisors(db, ids, start, through, adv, advisors),
    }


def _advisors(db: Session, ids: list[int], start: dt.date, end: dt.date, adv: list[str],
              advisors: dict[str, BeautySeller]) -> list[dict]:
    """One row per advisor and branch they sold in, plus registered advisors of the scope with no sales yet."""
    out: dict[tuple[int, str], dict] = {}
    if adv:
        name = func.trim(SalesLine.seller_name)
        sale = SalesLine.is_return.is_(False)
        cos = and_(sale, _filter("cosmetics"))
        q = (select(SalesLine.branch_id, name.label("seller"), *[_amount(ln).label(ln) for ln in LINES],
                    func.coalesce(func.sum(case((cos, 1), else_=0)), 0).label("items"),
                    func.coalesce(func.sum(case((cos, SalesLine.net_amount), else_=0)), 0).label("ksales"))
             .where(SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, end), name.in_(adv))
             .group_by(SalesLine.branch_id, name))
        inv = _invoice_counts(db, [SalesLine.branch_id, name.label("seller")],
                              [SalesLine.branch_id.in_(ids), SalesLine.sale_date.between(start, end), name.in_(adv), cos])
        for r in db.execute(q):
            s = advisors[person_key(r.seller)]
            k = (r.branch_id, s.code)
            row = out.setdefault(k, {"code": s.code, "name": s.name, "branch_id": r.branch_id,
                                     "lines": {ln: 0.0 for ln in LINES}, "inv": 0, "items": 0, "ksales": 0.0})
            for ln in LINES:
                row["lines"][ln] += _num(getattr(r, ln))
            row["inv"] += inv.get((r.branch_id, r.seller), (0, 0))[0]; row["items"] += int(r.items); row["ksales"] += _num(r.ksales)
    have = {code for _, code in out}
    for s in db.scalars(select(BeautySeller).where(BeautySeller.branch_id.in_(ids))):
        if s.code not in have:
            out[(s.branch_id, s.code)] = {"code": s.code, "name": s.name, "branch_id": s.branch_id,
                                          "lines": {ln: 0.0 for ln in LINES}, "inv": 0, "items": 0, "ksales": 0.0}
    return sorted(out.values(), key=lambda x: -x["lines"]["cosmetics"])
