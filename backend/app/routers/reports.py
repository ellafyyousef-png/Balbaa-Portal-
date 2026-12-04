"""Reports screen: turns a table the screen already built (from /sales/overview, in the viewer's language and
scope) into an Excel or PDF file. The numbers come from the same endpoint as the dashboards, so a report never
disagrees with what the screen shows."""
import io
from typing import Literal

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, Field
from urllib.parse import quote
from zoneinfo import ZoneInfo

from app.db import get_db
from app.deps import get_current_user
from app.models import ReportFile, ReportSchedule, User
from app.report_pdf import table_pdf

router = APIRouter(prefix="/reports", tags=["reports"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
TYPES = {".xlsx": XLSX, ".pdf": "application/pdf"}
HEAD = PatternFill("solid", fgColor="F1F0F5")


class Group(BaseModel):
    label: str = Field(max_length=100)
    span: int = Field(ge=1, le=50)


class Run(BaseModel):
    report: Literal["month", "quarter"]
    run: dt.date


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



KEEP = 100  # files kept per user; older ones are dropped


@router.post("/xlsx")
def to_xlsx(t: Table, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    if t.schedule:
        sch = _schedule(db, user, t.schedule.report)
        if sch is None or (sch.last_run is not None and sch.last_run >= t.schedule.run) or t.schedule.run > _today():
            raise HTTPException(status.HTTP_409_CONFLICT, "This run is already made")  # e.g. a second open tab
        sch.last_run = t.schedule.run
    wb = Workbook()
    ws = wb.active
    ws.title = t.title[:31] or "Report"
    ws.sheet_view.rightToLeft = t.rtl
    ws.append([t.title])
    ws["A1"].font = Font(bold=True, size=14)
    ws.append([t.subtitle])
    row = 4  # row 3 stays empty
    if t.groups:
        col = 1
        for g in t.groups:
            ws.cell(row, col, g.label).font = Font(bold=True)
            ws.cell(row, col).alignment = Alignment(horizontal="center")
            ws.cell(row, col).fill = HEAD
            if g.span > 1:
                ws.merge_cells(start_row=row, start_column=col, end_row=row, end_column=col + g.span - 1)
            col += g.span
        row += 1
    head_row = row
    for i, v in enumerate(t.columns, start=1):
        c = ws.cell(head_row, i, v)
        c.font, c.fill = Font(bold=True), HEAD
    for r in t.rows:
        ws.append([v / 100 if k == "pct" and isinstance(v, (int, float)) else v for v, k in zip(r, t.kinds)])
    for i, k in enumerate(t.kinds, start=1):
        fmt = "0%" if k == "pct" else "#,##0" if k == "num" else None
        if fmt:
            for (c,) in ws.iter_rows(min_row=head_row + 1, min_col=i, max_col=i):
                c.number_format = fmt
        width = max([len(str(t.columns[i - 1]))] + [len(str(r[i - 1])) for r in t.rows[:200] if i - 1 < len(r) and r[i - 1] is not None])
        ws.column_dimensions[get_column_letter(i)].width = min(max(width + 2, 10), 40)
    if t.total_last and t.rows:
        for c in ws[ws.max_row]:
            c.font = Font(bold=True)
    ws.freeze_panes = ws.cell(head_row + 1, 2)
    buf = io.BytesIO()
    wb.save(buf)
    return _keep(db, user, t, ".xlsx", buf.getvalue())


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
