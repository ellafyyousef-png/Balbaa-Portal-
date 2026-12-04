"""Writes a report table as a PDF (A4 landscape) in the portal's font, Readex Pro.

Arabic is shaped by HarfBuzz (uharfbuzz) so letters join, and right-to-left reports put the first column on the
right, as on the screen. Long tables run over several pages with the column headings repeated on each page."""
import re
from pathlib import Path

from fpdf import FPDF
from fpdf.fonts import FontFace

FONTS = Path(__file__).parent / "fonts"
INK, MUTE, LINE = (22, 22, 26), (110, 110, 122), (232, 231, 238)
HEAD_BG, TOTAL_BG = (241, 240, 245), (248, 247, 251)
ISOLATES = re.compile("[⁦-⁩‎‏]")


def _cell_text(v, kind: str, rtl: bool) -> str:
    if v is None:
        return "—" if kind != "text" else ""
    if kind in ("num", "pct") and isinstance(v, (int, float)):
        s = f"{round(v):,}" + ("%" if kind == "pct" else "")
        return "\u200e" + s if rtl else s  # left-to-right mark: keeps "-62%" from turning into "62%-"
    return ISOLATES.sub("", str(v))


class _Pdf(FPDF):
    def __init__(self, rtl: bool, page_label: str):
        super().__init__(orientation="L", unit="mm", format="A4")
        self.rtl, self.page_label = rtl, page_label

    def footer(self):
        self.set_y(-10)
        self.set_font("Readex", "", 7)
        self.set_text_color(*MUTE)
        self.cell(0, 5, self.page_label.format(n=self.page_no(), total="{nb}"), align="L" if self.rtl else "R")


def table_pdf(title: str, subtitle: str, rtl: bool, groups: list[tuple[str, int]], columns: list[str],
              kinds: list[str], rows: list[list], total_last: bool) -> bytes:
    pdf = _Pdf(rtl, "صفحة {n} من {total}" if rtl else "Page {n} of {total}")
    pdf.add_font("Readex", "", FONTS / "ReadexPro-Regular.ttf")
    pdf.add_font("Readex", "B", FONTS / "ReadexPro-SemiBold.ttf")
    if rtl or any(ord(ch) > 0x24F for ch in title + subtitle + "".join(columns)):  # shaping costs time; Latin needs none
        pdf.set_text_shaping(use_shaping_engine=True, direction="rtl" if rtl else "ltr")
    pdf.set_margins(12, 12, 12)
    pdf.set_auto_page_break(True, 14)
    pdf.set_title(ISOLATES.sub("", title))
    pdf.set_creator("Balbaa Portal")
    pdf.add_page()
    side = "R" if rtl else "L"

    pdf.set_font("Readex", "B", 15)
    pdf.set_text_color(*INK)
    pdf.cell(0, 9, ISOLATES.sub("", title), align=side, new_x="LMARGIN", new_y="NEXT")
    if subtitle:
        pdf.set_font("Readex", "", 9)
        pdf.set_text_color(*MUTE)
        pdf.cell(0, 6, ISOLATES.sub("", subtitle), align=side, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(4)

    n = len(columns)
    texts = [[_cell_text(r[i] if i < len(r) else None, kinds[i], rtl) for i in range(n)] for r in rows]
    heads = [ISOLATES.sub("", c) for c in columns]
    # widths: each column at least as wide as its widest value and its longest heading word (so numbers never
    # wrap), then grown towards its whole heading on one line while the page has room
    pad, width = 3.6, pdf.epw
    for size in (8, 7.5, 7, 6.5, 6, 5.5, 5):  # the largest type size at which no number has to wrap
        pdf.set_font("Readex", "B", size)  # bold: the totals row is the widest
        vals = [max([pdf.get_string_width(row[i]) for row in texts[:200] + texts[-1:]] + [0]) for i in range(n)]
        word = [max(pdf.get_string_width(w) for w in (h.split() or [""])) for h in heads]
        whole = [pdf.get_string_width(h) for h in heads]
        need = [max(min(v, 45) if kinds[i] == "text" else v, word[i]) + pad for i, v in enumerate(vals)]
        if sum(need) <= width:
            break
    want = [max(need[i], min(max(vals[i], whole[i]), 60) + pad) for i in range(n)]
    if sum(want) <= width:
        widths = [w * width / sum(want) for w in want]
    elif sum(need) <= width:
        f = (width - sum(need)) / (sum(want) - sum(need))
        widths = [a + (b - a) * f for a, b in zip(need, want)]
    else:
        widths = [w * width / sum(need) for w in need]

    order = list(range(n))[::-1] if rtl else list(range(n))
    align = {"text": side, "num": "L" if rtl else "R", "pct": "L" if rtl else "R"}
    heading_rows = 2 if groups else 1
    head_style = FontFace(emphasis="B", color=INK, fill_color=HEAD_BG)
    total_style = FontFace(emphasis="B", color=INK, fill_color=TOTAL_BG)

    pdf.set_font("Readex", "", size)
    pdf.set_draw_color(*LINE)
    pdf.set_line_width(0.2)
    pdf.set_text_color(*INK)
    with pdf.table(col_widths=[widths[i] for i in order], width=width, line_height=size * 0.62, padding=(1.4, 1.7),
                   num_heading_rows=heading_rows, headings_style=head_style, borders_layout="HORIZONTAL_LINES",
                   text_align="CENTER", first_row_as_headings=True, repeat_headings=1) as t:
        if groups:
            spans, start = [], 0
            for label, span in groups:
                spans.append((ISOLATES.sub("", label), min(span, n - start), start))
                start += span
                if start >= n:
                    break
            if start < n:
                spans.append(("", n - start, start))
            row = t.row()
            for label, span, _ in (spans[::-1] if rtl else spans):
                row.cell(label, colspan=span, align="C")
        row = t.row()
        for i in order:
            row.cell(heads[i], align=align[kinds[i]] if kinds[i] != "text" else side)
        last = len(texts) - 1
        for k, vals in enumerate(texts):
            style = total_style if total_last and k == last else None
            row = t.row(style=style)
            for i in order:
                row.cell(vals[i], align=align[kinds[i]])
    return bytes(pdf.output())
