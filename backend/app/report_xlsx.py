"""Writes a report table as a branded Excel file (layout agreed with the owner, 2026-12-04, option B):

1. Summary sheet: logo and title, then the branches grouped by sector and area, with a total row for each area,
   each sector and the whole report. Areas fold with Excel's +/- buttons. Totals are formulas, so a changed
   number updates them. Percent columns are coloured: green from 100%, amber from 90%, red below.
2. Details sheet (only when the table is grouped): one row per branch as an Excel table with filters and slicers
   (sector, area, branch) and a total row that follows what is picked.

openpyxl cannot write slicers, so they are added to the saved file's XML (_add_slicers)."""
import datetime as dt
import io
import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

from openpyxl import Workbook
from openpyxl.drawing.image import Image
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as col_letter
from openpyxl.worksheet.properties import PageSetupProperties
from openpyxl.worksheet.table import Table as XlTable, TableStyleInfo

LOGO = Path(__file__).parent / "assets" / "logo.png"
RED, INK, MUTED, PANEL, BG, LINE, STRIPE = "B64B43", "16161A", "6E6E7A", "F3F2F7", "ECEBF1", "D9D8E0", "FAFAFC"
FONT = "Arial"
EDGE = Side(style="thin", color=LINE)
BOX = Border(top=EDGE, bottom=EDGE, left=EDGE, right=EDGE)
NUM, PCT = "#,##0;[Red]-#,##0", "0.0%"
FIRST = 9  # first data row of the summary sheet (logo 1-4, rule 5, group labels 7, column names 8)
SLICER_TOP, SLICER_ROWS = 7, 9  # details sheet: slicers fill rows 7-15, the total row is 17, the table starts at 18

TEXT = {
    True: {"summary": "الملخص", "details": "التفاصيل", "exported": "تاريخ التصدير", "total_of": "إجمالي", "total": "الإجمالي العام",
           "picked": "الإجمالي حسب الاختيار", "brand": "صيدليات بلبع", "page": "صفحة &P من &N",
           "hint": "اختر من المقسمات لتصفية الجدول، ويُحسب صف الإجمالي وفق الاختيار.",
           "fold": "استخدم أزرار + و − بجانب الصفوف لعرض الفروع أو إخفائها.",
           "fallback": "يظهر هذا المقسم في Excel 2013 أو أحدث.", "am": "ص", "pm": "م"},
    False: {"summary": "Summary", "details": "Details", "exported": "Exported", "total_of": "Total", "total": "Grand total",
            "picked": "Total of the selection", "brand": "Balbaa Pharmacies", "page": "Page &P of &N",
            "hint": "Pick from the slicers to filter the table; the total row follows the selection.",
            "fold": "Use the + and − buttons beside the rows to show or hide branches.",
            "fallback": "This slicer needs Excel 2013 or later.", "am": "AM", "pm": "PM"},
}


def _fill(c: str) -> PatternFill:
    return PatternFill("solid", fgColor=c)


def _stamp(rtl: bool, now: dt.datetime) -> str:
    h = now.hour % 12 or 12
    return f"{now:%d-%m-%Y} {h:02d}:{now:%M} " + TEXT[rtl]["am" if now.hour < 12 else "pm"]


def _head(ws, t, ncol: int, title: str, now: dt.datetime, note: str = "") -> None:
    ws.sheet_view.rightToLeft = t.rtl
    ws.sheet_view.showGridLines = False
    tx = TEXT[t.rtl]
    img = Image(str(LOGO))
    img.width, img.height = round(80 * img.width / img.height), 80
    ws.add_image(img, "A1")
    for r in range(1, 5):
        ws.row_dimensions[r].height = 21
    tc = 3 if ncol >= 3 else 2
    ws.cell(2, tc, title).font = Font(name=FONT, bold=True, size=16, color=INK)
    ws.cell(3, tc, t.subtitle).font = Font(name=FONT, size=10, color=MUTED)
    ws.cell(4, tc, f"{tx['exported']}: {_stamp(t.rtl, now)}" + (f" · {note}" if note else "")).font = Font(name=FONT, size=9, color=MUTED)
    for i in range(1, max(ncol, tc) + 1):
        ws.cell(5, i).border = Border(bottom=Side(style="medium", color=RED))


def _columns_head(ws, t, row: int, names: list[str], groups: bool) -> None:
    if groups and t.groups:
        c0 = 1
        for g in t.groups:
            for i in range(c0, c0 + g.span):
                ws.cell(row - 1, i).fill, ws.cell(row - 1, i).border = _fill(PANEL), BOX
            if g.span > 1:
                ws.merge_cells(start_row=row - 1, start_column=c0, end_row=row - 1, end_column=c0 + g.span - 1)
            x = ws.cell(row - 1, c0, g.label)
            x.font, x.alignment = Font(name=FONT, bold=True, color=RED), Alignment(horizontal="center")
            c0 += g.span
    for i, v in enumerate(names, 1):
        x = ws.cell(row, i, v)
        x.font, x.fill, x.border = Font(name=FONT, bold=True, color="FFFFFF"), _fill(RED), BOX
        x.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[row].height = 36


def _put(ws, row: int, values: list, kinds: list[str], bold=False, bg: str | None = None, color=INK) -> None:
    for i, (v, k) in enumerate(zip(values, kinds), 1):
        x = ws.cell(row, i, v)
        x.border, x.font = BOX, Font(name=FONT, bold=bold, color=color)
        if k == "num":
            x.number_format = NUM
        elif k == "pct":
            x.number_format = PCT
        if bg:
            x.fill = _fill(bg)
        x.alignment = Alignment(horizontal="center" if k == "pct" else None, vertical="center", indent=0 if k == "pct" else 1)
    ws.row_dimensions[row].height = 22


def _value(v, kind: str):
    return v / 100 if kind == "pct" and isinstance(v, (int, float)) else v


def _ratio(t, i: int, cell) -> str | None:
    """Formula for percent column i on a total row; cell(j) gives the address of column j on that row."""
    r = t.ratios[i] if i < len(t.ratios) else None
    if r is None:
        return None
    return f'=IFERROR({cell(r.num)}/{cell(r.den)}{"-1" if r.change else ""},"")'


def _colours(ws, t, first: int, last: int) -> None:
    for i, k in enumerate(t.kinds):
        if k != "pct" or last < first:
            continue
        c = col_letter(i + 1)
        rng, a = f"{c}{first}:{c}{last}", f"{c}{first}"
        r = t.ratios[i] if i < len(t.ratios) else None
        rules = ((f"AND(ISNUMBER({a}),{a}>=0)", "2E7D3E", "E7F3E9"), (f"AND(ISNUMBER({a}),{a}<0)", "B42318", "FBE9E7")) if r and r.change else (
            (f"AND(ISNUMBER({a}),{a}>=1)", "2E7D3E", "E7F3E9"),
            (f"AND(ISNUMBER({a}),{a}>=0.9,{a}<1)", "8A6100", "FFF4D6"),
            (f"AND(ISNUMBER({a}),{a}<0.9)", "B42318", "FBE9E7"))
        for f, fg, bg in rules:
            ws.conditional_formatting.add(rng, FormulaRule(formula=[f], fill=_fill(bg), font=Font(color=fg, bold=True)))


def _widths(ws, t, names: list[str], rows: list[list]) -> None:
    for i in range(len(names)):
        w = max([len(str(names[i])) * 0.9] + [len(f"{v:,.0f}" if isinstance(v, (int, float)) else str(v)) for r in rows[:300]
                                             if i < len(r) and (v := r[i]) is not None])
        ws.column_dimensions[col_letter(i + 1)].width = min(max(w + 6, 16 if i == 0 else 13), 40)


def _page(ws, t, title_rows: str) -> None:
    ws.page_setup.orientation, ws.page_setup.paperSize = "landscape", 9
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.print_title_rows = title_rows
    ws.oddFooter.center.text = TEXT[t.rtl]["page"]
    (ws.oddFooter.left if t.rtl else ws.oddFooter.right).text = TEXT[t.rtl]["brand"] + " · &D"


def _tree(t, rows: list[list]) -> list:
    """((sector, ((area, [rows]),)),) in the order they first appear; one level when only one column groups."""
    out: dict = {}
    for r in rows:
        keys = [str(r[g] or "—") for g in t.group_by]
        node = out
        for k in keys[:-1]:
            node = node.setdefault(k, {})
        node.setdefault(keys[-1], []).append(r)

    def walk(n):  # a level of groups is a tuple; an area's branch rows stay a list
        return tuple((k, walk(v) if isinstance(v, dict) else v) for k, v in n.items())
    return walk(out)


def _summary(ws, t, rows: list[list], total: list | None) -> None:
    tx, kinds, n = TEXT[t.rtl], t.kinds, len(t.columns)
    nums = [i for i, k in enumerate(kinds) if k == "num"]
    cell = lambda r: (lambda j: f"{col_letter(j + 1)}{r}")

    def total_row(r: int, parts: list[str], label: str, bg: str, color=INK):
        """parts: Excel ranges or cells to add up for each number column (given for column A, shifted per column)."""
        v: list = [None] * n
        v[0] = label
        for j in nums:
            c = col_letter(j + 1)
            v[j] = "=SUM(" + ",".join(p.replace("§", c) for p in parts) + ")"
        for j, k in enumerate(kinds):
            if k == "pct":
                v[j] = _ratio(t, j, cell(r))
        _put(ws, r, v, kinds, bold=True, bg=bg, color=color)

    r = FIRST
    if not t.group_by:
        for i, row in enumerate(rows):
            _put(ws, r, [_value(v, k) for v, k in zip(row, kinds)], kinds, bg=STRIPE if i % 2 else None)
            r += 1
        if total is not None:
            _put(ws, r, [_value(v, k) for v, k in zip(total, kinds)], kinds, bold=True, bg=INK, color="FFFFFF")
        _colours(ws, t, FIRST, r - 1)
        return

    def level(nodes, depth: int) -> list[str]:
        nonlocal r
        made = []
        for name, kids in nodes:
            if isinstance(kids, list):  # an area: its branches, then its total
                start = r
                for row in kids:
                    _put(ws, r, [_value(v, k) for v, k in zip(row, kinds)], kinds)
                    ws.row_dimensions[r].outlineLevel = depth + 1
                    r += 1
                total_row(r, [f"§{start}:§{r - 1}"], f"{tx['total_of']} {name}", PANEL if depth else BG)
            else:  # a sector: a heading row, its areas, then its total
                x = ws.cell(r, 1, name)
                x.font = Font(name=FONT, bold=True, size=12, color=RED)
                r += 1
                subs = level(kids, depth + 1)
                total_row(r, subs, f"{tx['total_of']} {name}", BG)
            if depth:
                ws.row_dimensions[r].outlineLevel = depth
            made.append(f"§{r}")
            r += 1
        return made

    tops = level(_tree(t, rows), 0)
    total_row(r, tops, tx["total"], INK, color="FFFFFF")
    _colours(ws, t, FIRST, r - 1)
    ws.sheet_properties.outlinePr.summaryBelow = True


def _unique(names: list[str], t) -> list[str]:
    """Excel table headers must differ: 'Sales' under two lines becomes 'Sales · Pushing list' etc."""
    owner = []
    for g in t.groups or []:
        owner += [g.label] * g.span
    out, seen = [], set()
    for i, c in enumerate(names):
        g = owner[i] if i < len(owner) else ""
        name = re.sub(r"[\[\]#'@]", "", f"{c} · {g}" if g and names.count(c) > 1 else c).strip() or f"Column{i + 1}"
        while name in seen:
            name += " "
        seen.add(name)
        out.append(name)
    return out


def _details(ws, t, rows: list[list]) -> tuple[list[str], int]:
    tx, kinds = TEXT[t.rtl], t.kinds
    names = _unique(t.columns, t)
    ws.cell(6, 3 if len(names) >= 3 else 2, tx["hint"]).font = Font(name=FONT, size=9, color=MUTED)
    tot = SLICER_TOP + SLICER_ROWS + 1
    head, first = tot + 1, tot + 2
    last = first + len(rows) - 1
    for i in range(SLICER_TOP, tot):
        ws.row_dimensions[i].height = 18
    _columns_head(ws, t, head, names, groups=False)
    for i, row in enumerate(rows):
        _put(ws, first + i, [_value(v, k) for v, k in zip(row, kinds)], kinds, bg=STRIPE if i % 2 else None)
    v: list = [None] * len(names)
    v[0] = tx["picked"]
    for j, k in enumerate(kinds):
        if k == "num":
            v[j] = f"=SUBTOTAL(109,Report[{names[j]}])"
        elif k == "pct":
            v[j] = _ratio(t, j, lambda c: f"{col_letter(c + 1)}{tot}")
    _put(ws, tot, v, kinds, bold=True, bg=INK, color="FFFFFF")
    _colours(ws, t, first, last)
    table = XlTable(displayName="Report", ref=f"A{head}:{col_letter(len(names))}{last}")
    table.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=False)
    ws.add_table(table)
    ws.freeze_panes = ws.cell(first, 2)
    return names, head


def _add_slicers(data: bytes, sheet: int, slicers: list[tuple[str, int]], rtl: bool) -> bytes:
    """Adds table slicers (column name, 1-based column) for table 1 on worksheet `sheet`, and paints the theme's
    first accent in the brand red so the slicers match the file."""
    X14 = "http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"
    X15 = "http://schemas.microsoft.com/office/spreadsheetml/2010/11/main"
    MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
    R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    A = "http://schemas.openxmlformats.org/drawingml/2006/main"
    X = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    zin = zipfile.ZipFile(io.BytesIO(data))
    files = {n: zin.read(n) for n in zin.namelist()}
    text = lambda n: files[n].decode("utf-8")
    sheet_xml, sheet_rels = f"xl/worksheets/sheet{sheet}.xml", f"xl/worksheets/_rels/sheet{sheet}.xml.rels"
    drawing = re.search(r'Target="/?(xl/drawings/drawing\d+\.xml)"', text(sheet_rels)).group(1)
    table_id = re.search(r'<table[^>]* id="(\d+)"', text("xl/tables/table1.xml")).group(1)
    caches, wb_rels, anchors, defined = [], text("xl/_rels/workbook.xml.rels"), "", ""
    for i, (name, col) in enumerate(slicers, 1):
        files[f"xl/slicerCaches/slicerCache{i}.xml"] = (
            f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<slicerCacheDefinition xmlns="{X14}" xmlns:mc="{MC}" '
            f'mc:Ignorable="x" xmlns:x="{X}" name="Slicer_{i}" sourceName={quoteattr(name)}><extLst>'
            f'<x:ext uri="{{2F2917AC-EB37-4324-AD4E-5DD8C200BD13}}" xmlns:x15="{X15}"><x15:tableSlicerCache tableId="{table_id}" column="{col}"/>'
            f'</x:ext></extLst></slicerCacheDefinition>').encode()
        wb_rels = wb_rels.replace("</Relationships>", f'<Relationship Id="rIdSlicerCache{i}" Type="http://schemas.microsoft.com/office/2007/'
                                                      f'relationships/slicerCache" Target="slicerCaches/slicerCache{i}.xml"/></Relationships>')
        caches.append(f'<x14:slicerCache r:id="rIdSlicerCache{i}"/>')
        defined += f'<definedName name="Slicer_{i}">#N/A</definedName>'
        c0 = (i - 1) * 3
        anchors += (
            f'<twoCellAnchor editAs="oneCell"><from><col>{c0}</col><colOff>38100</colOff><row>{SLICER_TOP - 1}</row><rowOff>0</rowOff></from>'
            f'<to><col>{c0 + 3}</col><colOff>0</colOff><row>{SLICER_TOP - 1 + SLICER_ROWS}</row><rowOff>0</rowOff></to>'
            f'<mc:AlternateContent xmlns:mc="{MC}"><mc:Choice xmlns:sle15="http://schemas.microsoft.com/office/drawing/2012/slicer" Requires="sle15">'
            f'<graphicFrame macro=""><nvGraphicFramePr><cNvPr id="{1000 + i}" name={quoteattr(name)}/><cNvGraphicFramePr/></nvGraphicFramePr>'
            f'<xfrm><a:off xmlns:a="{A}" x="0" y="0"/><a:ext xmlns:a="{A}" cx="0" cy="0"/></xfrm><a:graphic xmlns:a="{A}">'
            f'<a:graphicData uri="http://schemas.microsoft.com/office/drawing/2010/slicer"><sle:slicer xmlns:sle="http://schemas.microsoft.com/office/'
            f'drawing/2010/slicer" name={quoteattr(name)}/></a:graphicData></a:graphic></graphicFrame></mc:Choice><mc:Fallback>'
            f'<sp macro="" textlink=""><nvSpPr><cNvPr id="0" name=""/><cNvSpPr><a:spLocks xmlns:a="{A}" noTextEdit="1"/></cNvSpPr></nvSpPr>'
            f'<spPr><a:prstGeom xmlns:a="{A}" prst="rect"><a:avLst/></a:prstGeom></spPr><txBody><a:bodyPr xmlns:a="{A}"/>'
            f'<a:p xmlns:a="{A}"><a:r><a:t>{escape(TEXT[rtl]["fallback"])}</a:t></a:r></a:p></txBody></sp></mc:Fallback>'
            f'</mc:AlternateContent><clientData/></twoCellAnchor>')
    files["xl/_rels/workbook.xml.rels"] = wb_rels.encode()
    files["xl/slicers/slicer1.xml"] = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<slicers xmlns="{X14}" xmlns:mc="{MC}" mc:Ignorable="x" xmlns:x="{X}">'
        + "".join(f'<slicer name={quoteattr(n)} cache="Slicer_{i}" caption={quoteattr(n)} rowHeight="225425" style="SlicerStyleLight1"/>'
                  for i, (n, _) in enumerate(slicers, 1)) + "</slicers>").encode()
    wb = text("xl/workbook.xml")
    wb = wb.replace("</definedNames>", defined + "</definedNames>") if "</definedNames>" in wb else \
        wb.replace("</sheets>", f"</sheets><definedNames>{defined}</definedNames>")
    wb = wb.replace("</workbook>", f'<extLst><ext uri="{{46BE6895-7355-4a93-B00E-2C351335B9C9}}" xmlns:x15="{X15}">'
                                   f'<x15:slicerCaches xmlns:x14="{X14}" xmlns:r="{R}">{"".join(caches)}</x15:slicerCaches></ext></extLst></workbook>')
    files["xl/workbook.xml"] = wb.encode()
    files[sheet_rels] = text(sheet_rels).replace("</Relationships>", '<Relationship Id="rIdSlicers" Type="http://schemas.microsoft.com/'
                                                 'office/2007/relationships/slicer" Target="/xl/slicers/slicer1.xml"/></Relationships>').encode()
    files[sheet_xml] = text(sheet_xml).replace("</worksheet>", f'<extLst><ext uri="{{3A4CF648-6AED-40f4-86FF-DC5316D8AED3}}" xmlns:x15="{X15}">'
                                               f'<x14:slicerList xmlns:x14="{X14}"><x14:slicer xmlns:r="{R}" r:id="rIdSlicers"/></x14:slicerList>'
                                               f'</ext></extLst></worksheet>').encode()
    files[drawing] = text(drawing).replace("</wsDr>", anchors + "</wsDr>").encode()
    types = "".join(f'<Override PartName="/xl/slicerCaches/slicerCache{i}.xml" ContentType="application/vnd.ms-excel.slicerCache+xml"/>'
                    for i in range(1, len(slicers) + 1))
    types += '<Override PartName="/xl/slicers/slicer1.xml" ContentType="application/vnd.ms-excel.slicer+xml"/>'
    files["[Content_Types].xml"] = text("[Content_Types].xml").replace("</Types>", types + "</Types>").encode()
    files["xl/theme/theme1.xml"] = text("xl/theme/theme1.xml").replace('val="4F81BD"', f'val="{RED}"', 1).encode()
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for n in ["[Content_Types].xml"] + [n for n in files if n != "[Content_Types].xml"]:
            z.writestr(n, files[n])
    return out.getvalue()


def table_xlsx(t, now: dt.datetime) -> bytes:
    tx = TEXT[t.rtl]
    rows = [list(r) + [None] * (len(t.columns) - len(r)) for r in t.rows]
    total = rows.pop() if t.total_last and rows else None
    wb = Workbook()
    ws = wb.active
    ws.title = tx["summary"]
    _head(ws, t, len(t.columns), t.title, now, tx["fold"] if t.group_by else "")
    _columns_head(ws, t, FIRST - 1, t.columns, groups=True)
    _summary(ws, t, rows, total)
    _widths(ws, t, t.columns, rows)
    ws.freeze_panes = ws.cell(FIRST, 2)
    _page(ws, t, f"{FIRST - 2}:{FIRST - 1}")
    if not t.group_by or not rows:
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()
    d = wb.create_sheet(tx["details"])
    _head(d, t, len(t.columns), f"{t.title} · {tx['details']}", now)
    names, head = _details(d, t, rows)
    _widths(d, t, names, rows)
    _page(d, t, f"{head}:{head}")
    buf = io.BytesIO()
    wb.save(buf)
    # Slicers: the grouping columns (sector, then area), then the first other text column (the branch).
    picks = list(t.group_by)
    picks += [i for i, k in enumerate(t.kinds) if k == "text" and i not in t.group_by][:1]
    return _add_slicers(buf.getvalue(), 2, [(names[i], i + 1) for i in picks], t.rtl)
