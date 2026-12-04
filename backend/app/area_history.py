"""Which area each branch belonged to on which days, from the admin's branch moves.

A move "from a date" keeps the days before that date with the old area, so a branch can show up as more than
one row in a period: one per area it was in. Each row ("segment") carries the days it covers, and the sales
endpoints filter and group sales lines by those days instead of by branch id alone."""
import datetime as dt
from dataclasses import dataclass

from sqlalchemy import String, and_, case, cast, or_, select
from sqlalchemy.orm import Session

from app.models import GLOBAL_ROLES, Area, Branch, BranchMove, Role, SalesLine, Sector, User
from app.area_names import area_labels

DAY = dt.timedelta(days=1)


def timelines(db: Session) -> dict[int, list[tuple[dt.date | None, int]]]:
    """branch id -> [(first day or None, area id)], oldest first. Moves replay in the order they were made: a
    move of all history wipes the earlier timeline, a dated one drops what started on or after its date."""
    out: dict[int, list[tuple[dt.date | None, int]]] = {}
    for m in db.scalars(select(BranchMove).order_by(BranchMove.id)):
        tl = out.setdefault(m.branch_id, [(None, m.from_area_id)])
        if m.start is None:
            tl[:] = [(None, m.to_area_id)]
        else:
            tl[:] = [x for x in tl if x[0] is None or x[0] < m.start] + [(m.start, m.to_area_id)]
        merged: list[tuple[dt.date | None, int]] = []
        for x in tl:  # A -> B -> A on the same days collapses back
            if not merged or merged[-1][1] != x[1]:
                merged.append(x)
        tl[:] = merged
    for bid, area in db.execute(select(Branch.id, Branch.area_id)):
        tl = out.setdefault(bid, [(None, area)])
        if tl[-1][1] != area:  # the branch list sheet moved it since: the sheet's area holds for all days
            out[bid] = [(None, area)]
    return out


@dataclass
class Segment:
    key: str  # str(branch id) for the branch's first (or only) segment, "id@start" for later ones
    branch_id: int
    name: str
    area_id: int
    area: str
    sector_id: int
    sector: str
    start: dt.date | None
    end: dt.date | None

    def meta(self) -> dict:
        return {"id": self.branch_id, "row": self.key, "name": self.name, "area_id": self.area_id, "area": self.area,
                "sector_id": self.sector_id, "sector": self.sector,
                "from": self.start.isoformat() if self.start else None, "until": self.end.isoformat() if self.end else None}

    def overlaps(self, a: dt.date, b: dt.date) -> bool:
        return (self.start is None or self.start <= b) and (self.end is None or self.end >= a)

    def share(self, a: dt.date, b: dt.date) -> float:
        """Part of the days a..b this segment covers (used to split a target between two areas)."""
        lo, hi = max(a, self.start or a), min(b, self.end or b)
        return max((hi - lo).days + 1, 0) / ((b - a).days + 1)

    def days(self):
        """SQL condition: a sales line of this branch on this segment's days."""
        c = [SalesLine.branch_id == self.branch_id]
        if self.start is not None:
            c.append(SalesLine.sale_date >= self.start)
        if self.end is not None:
            c.append(SalesLine.sale_date <= self.end)
        return and_(*c)


def _in_scope(user: User, area_id: int, branch_id: int, sector_of: dict[int, int]) -> bool:
    if user.role in GLOBAL_ROLES or user.role == Role.cosmetics_manager:
        return True
    if user.branch_id is not None:
        return branch_id == user.branch_id
    if user.area_id is not None:
        return area_id == user.area_id
    if user.sector_id is not None:
        return sector_of.get(area_id) == user.sector_id
    return False


class Scope:
    """The branch segments a user may see. .where and .key turn them into SQL for sales lines."""

    def __init__(self, segments: list[Segment]):
        self.segments = segments
        self.branch_ids = sorted({s.branch_id for s in segments})
        whole = [s.branch_id for s in segments if s.start is None and s.end is None]
        parts = [s.days() for s in segments if s.start is not None or s.end is not None]
        self.where = or_(SalesLine.branch_id.in_(whole), *parts) if parts else SalesLine.branch_id.in_(whole)
        later = [(s.days(), s.key) for s in segments if s.start is not None]
        branch_key = cast(SalesLine.branch_id, String)
        self.key = (case(*later, else_=branch_key) if later else branch_key).label("row")

    def within(self, a: dt.date, b: dt.date) -> list[Segment]:
        return [s for s in self.segments if s.overlaps(a, b)]


def scope(db: Session, user: User) -> Scope:
    sector_of = dict(db.execute(select(Area.id, Area.sector_id)).all())
    labels = area_labels(db)
    areas = {a.id: (labels[a.id], a.sector_id) for a in db.scalars(select(Area))}
    sectors = dict(db.execute(select(Sector.id, Sector.name)).all())
    names = dict(db.execute(select(Branch.id, Branch.name)).all())
    segs: list[Segment] = []
    for bid, tl in timelines(db).items():
        for i, (start, area_id) in enumerate(tl):
            if not _in_scope(user, area_id, bid, sector_of):
                continue
            end = tl[i + 1][0] - DAY if i + 1 < len(tl) else None
            an, sid = areas[area_id]
            segs.append(Segment(str(bid) if i == 0 else f"{bid}@{start.isoformat()}", bid, names[bid], area_id, an,
                                sid, sectors[sid], start, end))
    segs.sort(key=lambda s: (s.name, s.start or dt.date.min))
    return Scope(segs)
