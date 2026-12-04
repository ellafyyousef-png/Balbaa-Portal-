"""Writes a report table as a branded Excel file (layout agreed with the owner, 2026-12-04).

Grouped tables with one column group per sales line (the Reports screen's tables) become a PivotTable with slicers
on one sheet (see _pivot_parts). Other tables get a summary sheet: logo and title, rows grouped by group_by with a
formula total per group (folding with +/-), and percent columns coloured green from 100%, amber from 90%, red below."""
import datetime as dt
import io
import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

from openpyxl import Workbook
from openpyxl.drawing.image import Image
from openpyxl.formatting.rule import DataBarRule, FormulaRule
from openpyxl.workbook.protection import WorkbookProtection
import secrets
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as col_letter
from openpyxl.worksheet.properties import PageSetupProperties

LOGO = Path(__file__).parent / "assets" / "logo.png"
RED, INK, MUTED, PANEL, BG, LINE, STRIPE = "B64B43", "16161A", "6E6E7A", "F3F2F7", "ECEBF1", "D9D8E0", "FAFAFC"
FONT = "Arial"
EDGE = Side(style="thin", color=LINE)
BOX = Border(top=EDGE, bottom=EDGE, left=EDGE, right=EDGE)
NUM, PCT = "#,##0;[Red]-#,##0", "0.0%"
FIRST = 9  # first data row of the summary sheet (logo 1-4, rule 5, group labels 7, column names 8)

TEXT = {
    True: {"summary": "الملخص", "report": "التقرير", "data": "البيانات", "line": "البند", "values": "القيم", "exported": "تاريخ التصدير", "total_of": "إجمالي", "total": "الإجمالي العام",
           "brand": "صيدليات بلبع", "page": "صفحة &P من &N",
           "hint": "اختر من المقسمات لتصفية الجدول، وتُحسب الإجماليات وفق الاختيار.",
           "fold": "استخدم أزرار + و − بجانب الصفوف لعرض الفروع أو إخفائها.",
           "fallback": "يظهر هذا المقسم في Excel 2013 أو أحدث.", "am": "ص", "pm": "م"},
    False: {"summary": "Summary", "report": "Report", "data": "Data", "line": "Line", "values": "Values", "exported": "Exported", "total_of": "Total", "total": "Grand total",
            "brand": "Balbaa Pharmacies", "page": "Page &P of &N",
            "hint": "Pick from the slicers to filter the table; the totals follow the selection.",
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


BAR_RED, BAR_AMBER, BAR_GREEN = "E0524A", "F2B830", "4BA75D"


def _bars(ws, rng: str, a: str, is_pct: str) -> None:
    """Achievement data bars (owner, 2026-12-04): red below 90%, amber from 90% to 95%, green above 95%.
    Excel gives one colour per data bar rule, so three bar rules are chained with "stop if true" rules between them:
    a cell stops after the colour it should show, and of the bars it reached Excel draws the last one."""
    stop = lambda f: ws.conditional_formatting.add(rng, FormulaRule(formula=[f], stopIfTrue=True))
    bar = lambda c: ws.conditional_formatting.add(rng, DataBarRule(start_type="num", start_value=0, end_type="num", end_value=1,
                                                                    color=c, showValue=True))
    stop(f"NOT(AND(ISNUMBER({a}),{is_pct}))")
    bar(BAR_RED)
    stop(f"{a}<0.9")
    bar(BAR_AMBER)
    stop(f"{a}<=0.95")
    bar(BAR_GREEN)


def _colours(ws, t, first: int, last: int) -> None:
    for i, k in enumerate(t.kinds):
        if k != "pct" or last < first:
            continue
        c = col_letter(i + 1)
        rng, a = f"{c}{first}:{c}{last}", f"{c}{first}"
        r = t.ratios[i] if i < len(t.ratios) else None
        if not (r and r.change):
            _bars(ws, rng, a, "TRUE")
            continue
        rules = ((f"AND(ISNUMBER({a}),{a}>=0)", "2E7D3E", "E7F3E9"), (f"AND(ISNUMBER({a}),{a}<0)", "B42318", "FBE9E7"))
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
    if title_rows:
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


# ---------- Pivot report (owner, 2026-12-04): one sheet with a PivotTable (sector > area > branch down, one column
# group per sales line) and slicers for sector, area, branch and line that filter it, totals included. The rows
# behind it sit on a data sheet. openpyxl writes neither PivotTables nor slicers, so _pivot_parts adds them to the
# saved file's XML. The cache is marked refresh-on-load: Excel rebuilds the table from the data sheet on open.
X = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
X14 = "http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"
MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
PIVOT_ROW = 18  # slicers fill rows 7-16; the PivotTable starts here


def _lines(t):
    """(text columns, [(line label, first column)], per-line column indexes) when the table repeats the same
    columns once per sales line under a group label; None when it does not."""
    g = t.groups or []
    if len(g) < 2 or any(k != "text" for k in t.kinds[:g[0].span]) or len({x.span for x in g[1:]}) != 1:
        return None
    lead, span = g[0].span, g[1].span
    if lead + span * (len(g) - 1) != len(t.columns):
        return None
    per = list(range(lead, lead + span))
    if any(t.columns[lead + k * span:lead + (k + 1) * span] != t.columns[lead:lead + span] for k in range(len(g) - 1)):
        return None
    return lead, [(x.label, lead + k * span) for k, x in enumerate(g[1:])], per


def _pivot_data(ws, t, rows, plan) -> tuple[list[str], list[list]]:
    """Data sheet: one row per branch and line. Returns the header names and the rows written."""
    lead, lines, per = plan
    tx = TEXT[t.rtl]
    ws.sheet_view.rightToLeft = t.rtl
    order = list(t.group_by) + [i for i in range(lead) if i not in t.group_by]
    nums = [i for i in per if t.kinds[i] == "num"]
    names = [t.columns[i] for i in order] + [tx["line"]] + [t.columns[i] for i in nums]
    out = []
    for r in rows:
        for label, start in lines:
            out.append([r[i] if r[i] not in (None, "") else "—" for i in order] + [label] +
                       [r[start + i - lead] if isinstance(r[start + i - lead], (int, float)) else None for i in nums])
    for j, v in enumerate(names, 1):
        x = ws.cell(1, j, v)
        x.font, x.fill, x.border = Font(name=FONT, bold=True, color="FFFFFF"), _fill(RED), BOX
    for i, r in enumerate(out, 2):
        for j, v in enumerate(r, 1):
            x = ws.cell(i, j, v)
            if j > len(order) + 1:
                x.number_format = NUM
    for j, v in enumerate(names, 1):
        ws.column_dimensions[col_letter(j)].width = 18 if j <= len(order) + 1 else 15
    ws.freeze_panes = "A2"
    return names, out


def _q(name: str) -> str:
    return "'" + name.replace("'", "''") + "'"


def _pivot_parts(data: bytes, t, plan, names: list[str], out: list[list]) -> bytes:
    lead, lines, per = plan
    tx = TEXT[t.rtl]
    n_text = lead + 1  # sector, area, branch ... and the line
    nums = [i for i in per if t.kinds[i] == "num"]
    zin = zipfile.ZipFile(io.BytesIO(data))
    files = {n: zin.read(n) for n in zin.namelist()}
    text = lambda n: files[n].decode("utf-8")
    ref = f"A1:{col_letter(len(names))}{len(out) + 1}"
    data_sheet = re.search(r'<sheet [^>]*name="([^"]+)"[^>]*sheetId="2"', text("xl/workbook.xml")).group(1)

    # cache: one field per data column (shared items for the text ones), then the calculated percents
    shared = [list(dict.fromkeys(str(r[j]) for r in out)) for j in range(n_text)]
    fields = []
    for j in range(n_text):
        fields.append(f'<cacheField name={quoteattr(names[j])} numFmtId="0"><sharedItems count="{len(shared[j])}">'
                      + "".join(f"<s v={quoteattr(v)}/>" for v in shared[j]) + "</sharedItems></cacheField>")
    for j in range(n_text, len(names)):
        vals = [r[j] for r in out if r[j] is not None]
        blank = ' containsBlank="1"' if len(vals) < len(out) else ""
        rng = f' minValue="{min(vals)}" maxValue="{max(vals)}"' if vals else ""
        fields.append(f'<cacheField name={quoteattr(names[j])} numFmtId="0"><sharedItems containsString="0"{blank} '
                      f'containsNumber="1"{rng}/></cacheField>')
    calc = []  # (field name, formula) for each percent column with a ratio
    for i in per:
        r = t.ratios[i] if i < len(t.ratios) else None
        if t.kinds[i] == "pct" and r and r.num in per and r.den in per:
            a, b = _q(t.columns[r.num]), _q(t.columns[r.den])
            calc.append((t.columns[i], f"IFERROR({a}/{b}{'-1' if r.change else ''},0)"))
    for name, f in calc:
        fields.append(f'<cacheField name={quoteattr(name + " ")} numFmtId="0" formula={quoteattr(f)} databaseField="0"/>')
    records = "".join("<r>" + "".join(f'<x v="{shared[j].index(str(r[j]))}"/>' for j in range(n_text))
                      + "".join("<m/>" if r[j] is None else f'<n v="{r[j]}"/>' for j in range(n_text, len(names))) + "</r>"
                      for r in out)
    files["xl/pivotCache/pivotCacheDefinition1.xml"] = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotCacheDefinition xmlns="{X}" xmlns:r="{R}" r:id="rId1" '
        f'refreshOnLoad="1" createdVersion="6" refreshedVersion="6" minRefreshableVersion="3" recordCount="{len(out)}">'
        f'<cacheSource type="worksheet"><worksheetSource ref="{ref}" sheet={quoteattr(data_sheet)}/></cacheSource>'
        f'<cacheFields count="{len(fields)}">{"".join(fields)}</cacheFields>'
        f'<extLst><ext uri="{{725AE2AE-9491-48be-B2B4-4EB974FC3084}}" xmlns:x14="{X14}"><x14:pivotCacheDefinition pivotCacheId="1"/></ext></extLst>'
        f'</pivotCacheDefinition>').encode()
    files["xl/pivotCache/pivotCacheRecords1.xml"] = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotCacheRecords xmlns="{X}" xmlns:r="{R}" count="{len(out)}">'
        f'{records}</pivotCacheRecords>').encode()
    files["xl/pivotCache/_rels/pivotCacheDefinition1.xml.rels"] = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotCacheRecords" '
        'Target="pivotCacheRecords1.xml"/></Relationships>').encode()

    # table: text fields down (the last one, the branch, without its own subtotal), the line across, values per line
    line_f = n_text - 1
    pf = []
    for j in range(n_text):
        axis = "axisCol" if j == line_f else "axisRow"
        inner = j == line_f - 1 or j == line_f
        items = "".join(f'<item x="{k}"/>' for k in range(len(shared[j]))) + ("" if inner else '<item t="default"/>')
        sub = ' defaultSubtotal="0"' if inner else ""
        pf.append(f'<pivotField axis="{axis}" compact="0" outline="0" showAll="0"{sub}>'
                  f'<items count="{len(shared[j]) + (0 if inner else 1)}">{items}</items></pivotField>')
    pf += ['<pivotField dataField="1" compact="0" outline="0" showAll="0"/>'] * (len(names) - n_text)
    pf += ['<pivotField dataField="1" compact="0" outline="0" dragToRow="0" dragToCol="0" dragToPage="0" showAll="0" '
           'defaultSubtotal="0"/>'] * len(calc)
    calc_at = {name: len(names) + k for k, (name, _) in enumerate(calc)}
    dfs, pct_df = [], []
    for i in per:  # the values in the screen's order
        if t.kinds[i] == "num":
            dfs.append(f'<dataField name={quoteattr(t.columns[i] + " ")} fld="{n_text + nums.index(i)}" baseField="0" baseItem="0" numFmtId="3"/>')
        elif t.columns[i] in calc_at:
            pct_df.append(len(dfs))
            dfs.append(f'<dataField name={quoteattr(t.columns[i] + "  ")} fld="{calc_at[t.columns[i]]}" baseField="0" baseItem="0" numFmtId="10"/>')
    top = PIVOT_ROW
    # Achievement bars tied to the PivotTable (Excel drops cell formatting inside a PivotTable when it refreshes):
    # the same chain as _bars, scoped to "all cells showing" each percent value.
    first = top + 3  # a caption row, then two heading rows: the lines, then the value names
    cols = [lead + k * len(dfs) + d for k in range(len(lines)) for d in pct_df]
    sqref = " ".join(f"{col_letter(c + 1)}{first}:{col_letter(c + 1)}{first + len(out) * 2}" for c in cols)
    a = f"{col_letter(cols[0] + 1)}{first}" if cols else "A1"
    chain = [("stop", f"NOT(ISNUMBER({a}))"), ("bar", BAR_RED), ("stop", f"{a}<0.9"), ("bar", BAR_AMBER), ("stop", f"{a}<=0.95"),
             ("bar", BAR_GREEN)]
    rules = "".join(f'<cfRule type="expression" priority="{n}" stopIfTrue="1"><formula>{escape(v)}</formula></cfRule>' if k == "stop" else
                    f'<cfRule type="dataBar" priority="{n}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/>'
                    f'<color rgb="FF{v}"/></dataBar></cfRule>' for n, (k, v) in enumerate(chain, 1))
    area = (f'<pivotAreas count="1"><pivotArea type="data" outline="0" collapsedLevelsAreSubtotals="1" fieldPosition="0"><references count="1">'
            f'<reference field="4294967294" count="{len(pct_df)}" selected="0">' + "".join(f'<x v="{d}"/>' for d in pct_df)
            + '</reference></references></pivotArea></pivotAreas>')
    pivot_cf = (f'<conditionalFormats count="{len(chain)}">' + "".join(
        f'<conditionalFormat scope="data" priority="{n}">{area}</conditionalFormat>' for n in range(1, len(chain) + 1))
        + "</conditionalFormats>") if cols else ""
    sheet_cf = f'<conditionalFormatting pivot="1" sqref="{sqref}">{rules}</conditionalFormatting>' if cols else ""
    files["xl/pivotTables/pivotTable1.xml"] = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotTableDefinition xmlns="{X}" name="BalbaaReport" cacheId="1" '
        f'applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" applyAlignmentFormats="0" '
        f'applyWidthHeightFormats="1" dataCaption={quoteattr(tx["values"])} grandTotalCaption={quoteattr(tx["total"])} '
        f'updatedVersion="6" minRefreshableVersion="3" createdVersion="6" useAutoFormatting="1" itemPrintTitles="1" indent="0" '
        f'compact="0" compactData="0" outline="1" outlineData="1" multipleFieldFilters="0" colGrandTotals="0">'
        f'<location ref="A{top}:{col_letter(lead + len(dfs) * len(lines))}{top + 2 + len(out)}" firstHeaderRow="1" firstDataRow="2" firstDataCol="{lead}"/>'
        f'<pivotFields count="{len(pf)}">{"".join(pf)}</pivotFields>'
        f'<rowFields count="{line_f}">' + "".join(f'<field x="{j}"/>' for j in range(line_f)) + '</rowFields><rowItems count="1"><i t="grand"><x/></i></rowItems>'
        f'<colFields count="2"><field x="{line_f}"/><field x="-2"/></colFields><colItems count="1"><i/></colItems>'
        f'<dataFields count="{len(dfs)}">{"".join(dfs)}</dataFields>{pivot_cf}'
        f'<pivotTableStyleInfo name="PivotStyleMedium2" showRowHeaders="1" showColHeaders="1" showRowStripes="0" '
        f'showColStripes="0" showLastColumn="1"/></pivotTableDefinition>').encode()
    files["xl/pivotTables/_rels/pivotTable1.xml.rels"] = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotCacheDefinition" '
        'Target="../pivotCache/pivotCacheDefinition1.xml"/></Relationships>').encode()

    # slicers: every text field, the line last
    slicer_fields = list(range(n_text))
    defined, caches, anchors, wb_rels = "", [], "", text("xl/_rels/workbook.xml.rels")
    width = 3 if len(slicer_fields) <= 3 else 2
    for k, j in enumerate(slicer_fields, 1):
        items = "".join(f'<i x="{m}" s="1"/>' for m in range(len(shared[j])))
        files[f"xl/slicerCaches/slicerCache{k}.xml"] = (
            f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<slicerCacheDefinition xmlns="{X14}" xmlns:mc="{MC}" '
            f'mc:Ignorable="x" xmlns:x="{X}" name="Slicer_{k}" sourceName={quoteattr(names[j])}><pivotTables>'
            f'<pivotTable tabId="1" name="BalbaaReport"/></pivotTables><data><tabular pivotCacheId="1">'
            f'<items count="{len(shared[j])}">{items}</items></tabular></data></slicerCacheDefinition>').encode()
        wb_rels = wb_rels.replace("</Relationships>", f'<Relationship Id="rIdSlicerCache{k}" Type="http://schemas.microsoft.com/office/2007/'
                                                      f'relationships/slicerCache" Target="slicerCaches/slicerCache{k}.xml"/></Relationships>')
        caches.append(f'<x14:slicerCache r:id="rIdSlicerCache{k}"/>')
        defined += f'<definedName name="Slicer_{k}">#N/A</definedName>'
        c0 = (k - 1) * width
        anchors += (
            f'<twoCellAnchor editAs="oneCell"><from><col>{c0}</col><colOff>38100</colOff><row>6</row><rowOff>0</rowOff></from>'
            f'<to><col>{c0 + width}</col><colOff>0</colOff><row>{PIVOT_ROW - 2}</row><rowOff>0</rowOff></to>'
            f'<mc:AlternateContent xmlns:mc="{MC}"><mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14">'
            f'<graphicFrame macro="" fLocksWithSheet="0"><nvGraphicFramePr><cNvPr id="{1000 + k}" name={quoteattr(names[j])}/><cNvGraphicFramePr/></nvGraphicFramePr>'
            f'<xfrm><a:off xmlns:a="{A}" x="0" y="0"/><a:ext xmlns:a="{A}" cx="0" cy="0"/></xfrm><a:graphic xmlns:a="{A}">'
            f'<a:graphicData uri="http://schemas.microsoft.com/office/drawing/2010/slicer"><sle:slicer xmlns:sle="http://schemas.microsoft.com/office/'
            f'drawing/2010/slicer" name={quoteattr(names[j])}/></a:graphicData></a:graphic></graphicFrame></mc:Choice><mc:Fallback>'
            f'<sp macro="" textlink=""><nvSpPr><cNvPr id="0" name=""/><cNvSpPr><a:spLocks xmlns:a="{A}" noTextEdit="1"/></cNvSpPr></nvSpPr>'
            f'<spPr><a:prstGeom xmlns:a="{A}" prst="rect"><a:avLst/></a:prstGeom></spPr><txBody><a:bodyPr xmlns:a="{A}"/>'
            f'<a:p xmlns:a="{A}"><a:r><a:t>{escape(tx["fallback"])}</a:t></a:r></a:p></txBody></sp></mc:Fallback>'
            f'</mc:AlternateContent><clientData/></twoCellAnchor>')
    if slicer_fields:
        files["xl/slicers/slicer1.xml"] = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<slicers xmlns="{X14}" xmlns:mc="{MC}" mc:Ignorable="x" xmlns:x="{X}">'
        + "".join(f'<slicer name={quoteattr(names[j])} cache="Slicer_{k}" caption={quoteattr(names[j])} rowHeight="225425" '
                  f'style="SlicerStyleLight1"/>' for k, j in enumerate(slicer_fields, 1)) + "</slicers>").encode()

    wb_rels = wb_rels.replace("</Relationships>", '<Relationship Id="rIdPivotCache1" Type="http://schemas.openxmlformats.org/officeDocument/'
                                                  '2006/relationships/pivotCacheDefinition" Target="pivotCache/pivotCacheDefinition1.xml"/></Relationships>')
    files["xl/_rels/workbook.xml.rels"] = wb_rels.encode()
    wb = text("xl/workbook.xml")
    if slicer_fields:
        # openpyxl writes either <definedNames>..</definedNames> or an empty <definedNames/>; a second block corrupts the file
        wb = wb.replace("<definedNames/>", f"<definedNames>{defined}</definedNames>") if "<definedNames/>" in wb else \
            wb.replace("</definedNames>", defined + "</definedNames>") if "</definedNames>" in wb else \
            wb.replace("</sheets>", f"</sheets><definedNames>{defined}</definedNames>")
    wb = re.sub(r"(<calcPr[^>]*/>)", rf'\1<pivotCaches><pivotCache xmlns:r="{R}" cacheId="1" r:id="rIdPivotCache1"/></pivotCaches>', wb)
    if slicer_fields:
        wb = wb.replace("</workbook>", f'<extLst><ext uri="{{BBE1A952-AA13-448e-AADC-164F8A28A991}}" xmlns:x14="{X14}">'
                                   f'<x14:slicerCaches xmlns:r="{R}">{"".join(caches)}</x14:slicerCaches></ext></extLst></workbook>')
    files["xl/workbook.xml"] = wb.encode()
    rels = "xl/worksheets/_rels/sheet1.xml.rels"
    files[rels] = text(rels).replace("</Relationships>",
        '<Relationship Id="rIdPivot1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotTable" '
        'Target="/xl/pivotTables/pivotTable1.xml"/>' + ('<Relationship Id="rIdSlicers" Type="http://schemas.microsoft.com/office/2007/'
        'relationships/slicer" Target="/xl/slicers/slicer1.xml"/>' if slicer_fields else "") + '</Relationships>').encode()
    sheet1 = text("xl/worksheets/sheet1.xml")
    assert "<conditionalFormatting" not in sheet1
    files["xl/worksheets/sheet1.xml"] = sheet1.replace("<pageMargins", sheet_cf + "<pageMargins", 1).encode()
    if slicer_fields:
        files["xl/worksheets/sheet1.xml"] = files["xl/worksheets/sheet1.xml"].decode().replace(
        "</worksheet>", f'<extLst><ext uri="{{A8765BA9-456A-4dab-B4F3-ACF838C121DE}}" xmlns:x14="{X14}"><x14:slicerList>'
                        f'<x14:slicer xmlns:r="{R}" r:id="rIdSlicers"/></x14:slicerList></ext></extLst></worksheet>').encode()
    drawing = re.search(r'Target="/?(xl/drawings/drawing\d+\.xml)"', text(rels)).group(1)
    files[drawing] = text(drawing).replace("</wsDr>", anchors + "</wsDr>").encode()
    types = (''.join(f'<Override PartName="/xl/slicerCaches/slicerCache{k}.xml" ContentType="application/vnd.ms-excel.slicerCache+xml"/>'
                     for k in range(1, len(slicer_fields) + 1))
             + ('<Override PartName="/xl/slicers/slicer1.xml" ContentType="application/vnd.ms-excel.slicer+xml"/>' if slicer_fields else "")
             + '<Override PartName="/xl/pivotCache/pivotCacheDefinition1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml"/>'
             '<Override PartName="/xl/pivotCache/pivotCacheRecords1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheRecords+xml"/>'
             '<Override PartName="/xl/pivotTables/pivotTable1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml"/>')
    files["[Content_Types].xml"] = text("[Content_Types].xml").replace("</Types>", types + "</Types>").encode()
    files["xl/theme/theme1.xml"] = text("xl/theme/theme1.xml").replace('val="4F81BD"', f'val="{RED}"', 1).encode()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for n in ["[Content_Types].xml"] + [n for n in files if n != "[Content_Types].xml"]:
            z.writestr(n, files[n])
    return buf.getvalue()


def _lock(wb, sheets, pivot: bool = False) -> None:
    """View only (owner, 2026-12-04): every sheet protected and formulas hidden, the workbook's sheets can't be
    added, shown or renamed, and the password is random and thrown away, so nobody can switch it off from Excel.
    On the PivotTable sheet the table and its slicers still work."""
    pw = secrets.token_urlsafe(18)
    for ws in sheets:
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    c.protection = c.protection.copy(hidden=True)
        p = ws.protection
        p.sheet, p.selectLockedCells, p.selectUnlockedCells = True, False, False
        if pivot:
            p.pivotTables = False  # allowed: filter, fold and use the slicers
        p.set_password(pw)
    wb.security = WorkbookProtection(lockStructure=True)
    wb.security.set_workbook_password(pw)


def table_xlsx(t, now: dt.datetime) -> bytes:
    tx = TEXT[t.rtl]
    rows = [list(r) + [None] * (len(t.columns) - len(r)) for r in t.rows]
    total = rows.pop() if t.total_last and rows else None
    plan = _lines(t) if t.group_by and rows else None
    wb = Workbook()
    ws = wb.active
    if plan:  # a PivotTable with slicers, the rows behind it on a second sheet
        ws.title = tx["report"]
        _head(ws, t, 8, t.title, now, tx["hint"])
        for j in range(1, plan[0] + len(plan[1]) * len(plan[2]) + 1):
            ws.column_dimensions[col_letter(j)].width = 20 if j <= plan[0] else 14
        ws.freeze_panes = ws.cell(1, plan[0] + 1)  # sector, area and branch stay in view while scrolling across
        wb.views[0].tabRatio = 250  # one visible tab: give the width to the horizontal scroll bar
        for r in range(7, PIVOT_ROW - 1):
            ws.row_dimensions[r].height = 18
        _page(ws, t, "")
        data = wb.create_sheet(tx["data"])
        names, out = _pivot_data(data, t, rows, plan)
        data.sheet_state = "veryHidden"  # the rows behind the table can't be shown from Excel
        _lock(wb, [ws, data], pivot=True)
        buf = io.BytesIO()
        wb.save(buf)
        return _pivot_parts(buf.getvalue(), t, plan, names, out)
    ws.title = tx["summary"]
    _head(ws, t, len(t.columns), t.title, now, tx["fold"] if t.group_by else "")
    _columns_head(ws, t, FIRST - 1, t.columns, groups=True)
    _summary(ws, t, rows, total)
    _widths(ws, t, t.columns, rows)
    ws.freeze_panes = ws.cell(FIRST, 2)
    _page(ws, t, f"{FIRST - 2}:{FIRST - 1}")
    _lock(wb, [ws])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
