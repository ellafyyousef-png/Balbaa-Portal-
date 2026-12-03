"""Reports screen: turns a table the screen already built (from /sales/overview, in the viewer's language and
scope) into an Excel file. The numbers come from the same endpoint as the dashboards, so a report never
disagrees with what the screen shows."""
import io
from typing import Literal

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, Field
from urllib.parse import quote

from app.deps import get_current_user
from app.models import User

router = APIRouter(prefix="/reports", tags=["reports"])
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
HEAD = PatternFill("solid", fgColor="F1F0F5")


class Group(BaseModel):
    label: str = Field(max_length=100)
    span: int = Field(ge=1, le=50)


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


@router.post("/xlsx")
def to_xlsx(t: Table, _: User = Depends(get_current_user)) -> Response:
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
    name = t.file_name if t.file_name.endswith(".xlsx") else t.file_name + ".xlsx"
    return Response(buf.getvalue(), media_type=XLSX,
                    headers={"Content-Disposition": "attachment; filename=\"report.xlsx\"; filename*=UTF-8''" + quote(name)})
