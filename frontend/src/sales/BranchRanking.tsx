// Branches page: every branch in scope ranked per line, as cards (one line at a time) or as four columns side by side.
// The owner asked for both layouts as separate tabs (2026-12-06). Numbers come from the dashboard's /sales/overview data.
import { useState } from "react";
import { LineKey, OverviewBranch } from "../api";
import { Lang, T } from "../i18n";
import { iso } from "../admin/format";
import { Period } from "../usePeriodData";
import { salesText } from "./text";

type M = { sales: number; target: number; hasTarget: boolean; pace: number; ach: number };
type RSort = "ach" | "pace" | "sales";
const band = (p: number) => (p >= 100 ? { c: "#2F7D43", bg: "#E6F4EA" } : p >= 90 ? { c: "#8A5300", bg: "#FFF1D6" } : { c: "#B42318", bg: "#FDECEA" });
const GREY = { c: "#55555F", bg: "#ECEBF1" };
const UNIT: Record<LineKey, "egp" | "pcs"> = { total: "egp", pushing: "egp", must: "pcs", cosmetics: "egp" };

export default function BranchRanking({ lang, rows, lines, calc, period, setPeriod, expPct, scopeName, onOpen }: {
  lang: Lang; rows: OverviewBranch[]; lines: LineKey[]; calc: (bs: OverviewBranch[], ln: LineKey) => M;
  period: Period; setPeriod: (p: Period) => void; expPct: number; scopeName: string; onOpen: (row: string) => void;
}) {
  const t = salesText(lang);
  const [tab, setTab] = useState<0 | 1>(0);
  const [line, setLine] = useState<LineKey>(lines[0]);
  const [sort, setSort] = useState<RSort>("ach");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const ln = lines.includes(line) ? line : lines[0];
  const fmt = (n: number) => iso(lang, Math.round(n).toLocaleString("en-US"));
  const pct = (p: number) => iso(lang, Math.round(p) + "%");
  const seg = (on: boolean) => "seg-btn" + (on ? " on" : "");

  // Branches without a target for the line go last, ordered by sales.
  const ranked = (l: LineKey) => rows.map((b) => ({ b, m: calc([b], l) })).sort((a, b) =>
    a.m.hasTarget !== b.m.hasTarget ? (a.m.hasTarget ? -1 : 1)
      : sort === "sales" || !a.m.hasTarget ? b.m.sales - a.m.sales : sort === "pace" ? b.m.pace - a.m.pace : b.m.ach - a.m.ach);
  const colr = (m: M) => (m.hasTarget ? band(m.pace) : GREY);
  const exp = Math.min(100, expPct) + "%";

  const tools = (
    <section className="card sv-card rk-tools">
      <div className="sv-between" style={{ alignItems: "center" }}>
        <div role="group" aria-label={t.rkViewL}>
          {t.rkTabs.map((label, i) => <button key={i} type="button" className={seg(tab === i)} aria-pressed={tab === i} onClick={() => setTab(i as 0 | 1)}>{label}</button>)}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <label className="sv-inline">{t.rkSortL}
            <select value={sort} onChange={(e) => setSort(e.target.value as RSort)}>
              {(["ach", "pace", "sales"] as RSort[]).map((v, i) => <option key={v} value={v}>{t.rkSorts[i]}</option>)}
            </select>
          </label>
          <div role="group" aria-label={t.periodL}>
            {(["month", "quarter"] as Period[]).map((v, i) => <button key={v} type="button" className={seg(period === v)} aria-pressed={period === v} onClick={() => setPeriod(v)}>{t.periods[i]}</button>)}
          </div>
        </div>
      </div>
      {tab === 0 && (
        <div className="sv-between" style={{ alignItems: "center" }}>
          <div role="group" aria-label={t.linesL}>
            {lines.map((l) => <button key={l} type="button" className={seg(ln === l)} aria-pressed={ln === l} onClick={() => setLine(l)}>{t.lines[l]}</button>)}
          </div>
          <span className="sv-muted rk-key"><i className="rk-mark" aria-hidden="true" />{t.expTxt(pct(expPct))}</span>
        </div>
      )}
      <span className="sv-muted" style={{ fontSize: 13 }}>{(tab === 0 ? t.lines[ln] + " · " : "") + t.periodWords[period === "quarter" ? 1 : 0] + " · " + T[lang].branches(rows.length) + (scopeName === T[lang].branches(rows.length) ? "" : " · " + scopeName)}</span>
    </section>
  );

  if (tab === 0) {
    const u = t.units[UNIT[ln]];
    return <>
      {tools}
      <div className="rk-grid">
        {ranked(ln).map(({ b, m }, i) => {
          const c = colr(m);
          return (
            <button key={b.row} type="button" className={"rk" + (i < 3 && m.hasTarget ? " lead" : "")} onClick={() => onOpen(b.row)}>
              <span className="hd"><span className="no">{iso(lang, String(i + 1))}</span>
                <span className="nm"><b>{b.name}</b><span>{t.areaOf(b.area)}</span></span></span>
              <span className="big"><b>{m.hasTarget ? pct(sort === "pace" ? m.pace : m.ach) : fmt(m.sales)}</b>
                <small>{m.hasTarget ? (sort === "pace" ? t.rkExpL : t.ofTarget) : u}</small></span>
              <span className="tr"><span style={{ width: (m.hasTarget ? Math.min(100, m.ach) : 0) + "%", background: c.c }} />
                <span aria-hidden="true" className="ex" style={{ insetInlineStart: exp }} /></span>
              <span className="ft">
                <span>{m.hasTarget ? t.lineSub(fmt(m.sales), fmt(m.target), u) : t.noTarget}</span>
                {m.hasTarget && <span className="sv-pill s" style={{ background: c.bg, color: c.c }}>{sort === "pace" ? t.rkAchShort(pct(m.ach)) : t.rkExpShort(pct(m.pace))}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </>;
  }

  return <>
    {tools}
    <div className="rk-cols">
      {lines.map((l) => {
        const all = ranked(l), shown = open[l] ? all : all.slice(0, 10);
        return (
          <section key={l} className="card rk-col">
            <h3><span>{t.lines[l]}</span><small>{t.units[UNIT[l]]}</small></h3>
            {shown.map(({ b, m }, i) => {
              const c = colr(m), v = sort === "sales" || !m.hasTarget ? null : sort === "pace" ? m.pace : m.ach;
              return (
                <button key={b.row} type="button" className={"rk-mini" + (i < 3 && m.hasTarget ? " lead" : "")} onClick={() => onOpen(b.row)}>
                  <span className="no">{iso(lang, String(i + 1))}</span>
                  <span className="nm">
                    <span className="r1"><b>{b.name}</b>
                      <span className="sv-pill s" style={{ background: c.bg, color: c.c }}>{v !== null ? pct(v) : m.hasTarget ? fmt(m.sales) : t.noTarget}</span></span>
                    <span className="tr"><span style={{ width: (m.hasTarget ? Math.min(100, m.ach) : 0) + "%", background: c.c }} /></span>
                  </span>
                </button>
              );
            })}
            {all.length > 10 && <button type="button" className="sv-more" style={{ alignSelf: "stretch" }} onClick={() => setOpen({ ...open, [l]: !open[l] })}>
              {open[l] ? t.sTopTxt : t.sAllTxt(iso(lang, String(all.length)))}</button>}
          </section>
        );
      })}
    </div>
  </>;
}
