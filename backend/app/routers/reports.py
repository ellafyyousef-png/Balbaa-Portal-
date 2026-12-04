"""Reports screen: turns a table the screen already built (from /sales/overview, in the viewer's language and
scope) into an Excel or PDF file. The numbers come from the same endpoint as the dashboards, so a report never
disagrees with what the screen shows."""
from typing import Literal

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field, model_validator
from urllib.parse import quote
from zoneinfo import ZoneInfo

from app.db import get_db
from app.deps import get_current_user
from app.models import ReportFile, ReportSchedule, User
from app.report_pdf import table_pdf
from app.report_xlsx import table_xlsx

router = APIRouter(prefix="/reports", tags=["reports"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
TYPES = {".xlsx": XLSX, ".pdf": "application/pdf"}


class Group(BaseModel):
    label: str = Field(max_length=100)
    span: int = Field(ge=1, le=50)


class Run(BaseModel):
    report: Literal["month", "quarter"]
    run: dt.date


class Ratio(BaseModel):
    """How a percent column is worked out on total rows: num / den, or num / den - 1 for a change."""
    num: int = Field(ge=0)
    den: int = Field(ge=0)
    change: bool = False


class Table(BaseModel):
    file_name: str = Field(min_length=1, max_length=150)
    title: str = Field(max_length=200)
    subtitle: str = Field("", max_length=200)
    rtl: bool = False
    groups: list[Group] = []  # optional header row above the columns, e.g. one group per sales line
    columns: list[str] = Field(min_length=1, max_length=60)
    kinds: list[Literal["text", "num", "pct"]]  # per column: pct values are percents (87.5 = 87.5%)
    rows: list[list[str | float | None]] = Field(max_length=5000)
    total_last: bool = False  # the last row is a totals row (bold)
    custom: bool = False  # made with "Build a report" (shown as "Custom report" in recent files)
    schedule: Run | None = None  # made by a schedule: that run is marked done
    # Excel only: columns that group the rows (e.g. sector, then area) for subtotals and slicers, and per column
    # the ratio behind each percent column so total rows can recompute it.
    group_by: list[int] = Field([], max_length=3)
    ratios: list[Ratio | None] = []

    @model_validator(mode="after")
    def _indexes(self):
        n = len(self.columns)
        if len(self.kinds) != n or any(i >= n or self.kinds[i] != "text" for i in self.group_by) or \
                any(r and (r.num >= n or r.den >= n) for r in self.ratios):
            raise ValueError("kinds, group_by and ratios must point at the table's columns")
        return self



KEEP = 100  # files kept per user; older ones are dropped


@router.post("/xlsx")
def to_xlsx(t: Table, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    if t.schedule:
        sch = _schedule(db, user, t.schedule.report)
        if sch is None or (sch.last_run is not None and sch.last_run >= t.schedule.run) or t.schedule.run > _today():
            raise HTTPException(status.HTTP_409_CONFLICT, "This run is already made")  # e.g. a second open tab
        sch.last_run = t.schedule.run
    data = table_xlsx(t, dt.datetime.now(CAIRO))
    return _keep(db, user, t, ".xlsx", data)


@router.post("/pdf")
def to_pdf(t: Table, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    """The same table as /xlsx, written as a PDF (A4 landscape, Arabic shaped right to left when rtl)."""
    if t.schedule:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Scheduled reports are made as Excel")
    data = table_pdf(t.title, t.subtitle, t.rtl, [(g.label, g.span) for g in t.groups], t.columns, t.kinds, t.rows, t.total_last)
    return _keep(db, user, t, ".pdf", data)


def _keep(db: Session, user: User, t: Table, ext: str, data: bytes) -> Response:
    """Saves the file in the user's recent files (the newest KEEP), then sends it."""
    name = t.file_name if t.file_name.endswith(ext) else t.file_name + ext
    db.add(ReportFile(user_id=user.id, name=name, title=t.title, custom=t.custom, size=len(data), content=data))
    db.flush()
    old = select(ReportFile.id).where(ReportFile.user_id == user.id).order_by(ReportFile.id.desc()).offset(KEEP)
    db.execute(delete(ReportFile).where(ReportFile.id.in_(old.scalar_subquery())))
    db.commit()
    return _file(name, data)


def _file(name: str, data: bytes) -> Response:
    ext = ".pdf" if name.endswith(".pdf") else ".xlsx"
    return Response(data, media_type=TYPES[ext],
                    headers={"Content-Disposition": f"attachment; filename=\"report{ext}\"; filename*=UTF-8''" + quote(name)})


@router.get("/files")
def files(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """The user's recent report files, newest first, and when each file of the last 7 days was made (the screen groups them by local day)."""
    q = select(ReportFile.id, ReportFile.name, ReportFile.title, ReportFile.custom, ReportFile.size, ReportFile.created_at) \
        .where(ReportFile.user_id == user.id).order_by(ReportFile.id.desc()).limit(50)
    week = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=7)
    made = list(db.scalars(select(ReportFile.created_at).where(ReportFile.user_id == user.id, ReportFile.created_at >= week)))
    return {"week": len(made), "week_at": made, "files": [{"id": r.id, "name": r.name, "title": r.title, "custom": r.custom, "size": r.size,
                                        "created_at": r.created_at} for r in db.execute(q)]}


@router.get("/files/{file_id}")
def get_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    f = db.get(ReportFile, file_id)
    if f is None or f.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such file")
    return _file(f.name, f.content)


# ---------- Scheduled reports. Nothing is sent anywhere (owner, 2026-12-04): a due run is made into the user's
# recent files the next time the Reports screen opens, from the data as it stood on the run's last day, so a
# late run gives the same file. Only the newest due run is made; older missed ones would hold the same numbers.
CAIRO = ZoneInfo("Africa/Cairo")


def _today() -> dt.date:
    return dt.datetime.now(CAIRO).date()


def _runs(report: str, today: dt.date) -> tuple[dt.date, dt.date]:
    """(latest run on or before today, the run after it). month: the 1st; quarter: Sunday."""
    if report == "month":
        last = today.replace(day=1)
        return last, (last + dt.timedelta(days=32)).replace(day=1)
    last = today - dt.timedelta(days=(today.weekday() + 1) % 7)
    return last, last + dt.timedelta(days=7)


def _schedule(db: Session, user: User, report: str) -> ReportSchedule | None:
    return db.scalar(select(ReportSchedule).where(ReportSchedule.user_id == user.id, ReportSchedule.report == report))


def _state(db: Session, user: User) -> dict:
    today, items = _today(), []
    for s in db.scalars(select(ReportSchedule).where(ReportSchedule.user_id == user.id)):
        last, nxt = _runs(s.report, today)
        due = last >= s.since and (s.last_run is None or last > s.last_run)
        # The file covers up to the day before the run: the month just ended, or the quarter to Saturday.
        items.append({"report": s.report, "next": last if due else nxt, "due": last if due else None,
                      "through": last - dt.timedelta(days=1) if due else None})
    return {"today": today, "schedules": items}


@router.get("/schedules")
def schedules(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    return _state(db, user)


class Switch(BaseModel):
    on: bool


@router.put("/schedules/{report}")
def switch(report: Literal["month", "quarter"], body: Switch, db: Session = Depends(get_db),
           user: User = Depends(get_current_user)) -> dict:
    s = _schedule(db, user, report)
    if body.on and s is None:
        db.add(ReportSchedule(user_id=user.id, report=report, since=_today()))
    elif not body.on and s is not None:
        db.delete(s)
    db.commit()
    return _state(db, user)
