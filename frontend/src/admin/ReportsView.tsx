import { useEffect, useMemo, useState } from "react";
import { LineKey, Overview, OverviewBranch, ReportTable, downloadReport, salesOverview } from "../api";
import { Lang } from "../i18n";
import { LoadingBody } from "../system/System";
import { salesText } from "../sales/text";
import { englishCopy } from "../translit";
import { useLoadPercent } from "../usePeriodData";
import { periodName, range } from "./format";
import { reportsText } from "./reportsText";
import "./users.css";

// Ready-made reports from the Reports board. Each one is built here from /sales/overview (the same numbers as
// the dashboards, in the viewer's language and scope) and the server only writes the Excel file.
const LINES: LineKey[] = ["total", "pushing", "must", "cosmetics"];
type Key = "month" | "quarter" | "compare";
const KEYS: { key: Key; cat: number }[] = [{ key: "month", cat: 1 }, { key: "quarter", cat: 1 }, { key: "compare", cat: 2 }];
const plain = (s: string) => s.replace(/[⁦-⁩]/g, "");
const pctOf = (a: number, b: number | null) => (b ? (a / b) * 100 : null);
const band = (p: number | null) => (p === null ? "p-mute" : p >= 100 ? "p-good" : p >= 90 ? "p-warn" : "p-bad");

export default function ReportsView({ lang, toast }: { lang: Lang; toast: (m: string) => void }) {
  const t = reportsText(lang);
  const ar = lang === "ar";
  const [raw, setRaw] = useState<{ month: Overview; quarter: Overview } | null>(null);
  const [failed, setFailed] = useState(false);
  const [cat, setCat] = useState(0);
  const [pv, setPv] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setFailed(false);
    Promise.all([salesOverview("month"), salesOverview("quarter")]).then(([month, quarter]) => setRaw({ month, quarter })).catch(() => setFailed(true));
  };
  useEffect(load, []);
  const percent = useLoadPercent(!raw && !failed, "reports");
  const data = useMemo(() => (raw && !ar ? englishCopy(raw) : raw), [raw, ar]);
  useEffect(() => {
    if (!pv) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPv(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pv]);

  if (failed) return <LoadingBody lang={lang} failed onRetry={load} />;
  if (!data) return <LoadingBody lang={lang} percent={percent} />;
  const month = data.month, quarter = data.quarter;
  if (!month.through || !month.period || !quarter.period) return <section className="card hist"><p style={{ margin: 0, color: "#6E6E7A" }}>{t.noData}</p></section>;

  const fmt = (n: number) => (ar ? "⁦" : "") + Math.round(n).toLocaleString("en-US") + (ar ? "⁩" : "");
  const pctTxt = (p: number, signed = false) => (ar ? "⁦" : "") + (signed ? (p >= 0 ? "+" : "−") : "") + Math.round(Math.abs(p)) + "%" + (ar ? "⁩" : "");
  const lineName = salesText(lang).lines;
  const qName = plain(periodName(lang, quarter.period.key));
  const src = (k: Key) => (k === "quarter" ? quarter : month);
  const rows = (o: Overview) => o.branches.filter((b): b is OverviewBranch & { lines: NonNullable<OverviewBranch["lines"]> } => !!b.lines);
  const toDate = (o: Overview, target: number | null) => (target === null ? null : (target * o.period!.elapsed) / o.period!.days);
  const fileName = (k: Key) => t.reports[k].file + "_" + plain(periodName(lang, src(k).period!.key)).replace(/\s+/g, "_");
  const covers = (k: Key) => plain(range(lang, src(k).period!.start, src(k).through, true));

  // ---------- the Excel table
  const table = (k: Key): ReportTable => {
    const o = src(k), x = t.x, list = rows(o);
    const per = k === "compare" ? [x.now, x.last, x.change] : [x.sales, x.target, x.toDate, x.pace, x.ach];
    const cell = (l: { sales: number; target: number | null; month_sales: number; last_same_days: number }): (number | null)[] => {
      if (k === "compare") return [l.month_sales, l.last_same_days, l.last_same_days ? ((l.month_sales - l.last_same_days) / l.last_same_days) * 100 : null];
      const d = toDate(o, l.target);
      return [l.sales, l.target, d, pctOf(l.sales, d), pctOf(l.sales, l.target)];
    };
    const body = list.map((b) => [b.name, b.area, b.sector, ...LINES.flatMap((ln) => cell(b.lines[ln]))]);
    const sum = (ln: LineKey) => {
      const ts = list.map((b) => b.lines[ln].target).filter((v): v is number => v !== null);
      return { sales: list.reduce((a, b) => a + b.lines[ln].sales, 0), target: ts.length ? ts.reduce((a, v) => a + v, 0) : null,
               month_sales: list.reduce((a, b) => a + b.lines[ln].month_sales, 0), last_same_days: list.reduce((a, b) => a + b.lines[ln].last_same_days, 0) };
    };
    return {
      file_name: fileName(k), title: t.reports[k].name, subtitle: covers(k) + " · " + t.allBranches, rtl: ar,
      groups: [{ label: "", span: 3 }, ...LINES.map((ln) => ({ label: lineName[ln], span: per.length }))],
      columns: [x.branch, x.area, x.sector, ...LINES.flatMap(() => per)],
      kinds: ["text", "text", "text", ...LINES.flatMap(() => per.map((_, i) => (k === "compare" ? (i === 2 ? "pct" : "num") : i >= 3 ? "pct" : "num") as "num" | "pct"))],
      rows: [...body, [x.total, "", "", ...LINES.flatMap((ln) => cell(sum(ln)))]], total_last: true,
    };
  };
  const download = (k: Key) => {
    if (busy) return;
    setBusy(true);
    toast(t.downloading("\u2068" + fileName(k).replace(/_/g, " ") + "\u2069"));
    downloadReport(table(k)).catch(() => toast(t.failed)).finally(() => setBusy(false));
  };

  // ---------- preview drawer: the total line, as in the design's sample
  let drawer = null;
  if (pv) {
    const o = src(pv), cmp = pv === "compare";
    const list = rows(o).map((b) => {
      const l = b.lines.total;
      if (cmp) {
        const g = l.last_same_days ? ((l.month_sales - l.last_same_days) / l.last_same_days) * 100 : null;
        return { key: b.row, name: b.name, a: fmt(l.month_sales), b: fmt(l.last_same_days), p: g === null ? null : g + 100, c: g === null ? "—" : pctTxt(g, true) };
      }
      const d = toDate(o, l.target), p = pctOf(l.sales, d);
      return { key: b.row, name: b.name, a: fmt(l.sales), b: d === null ? "—" : fmt(d), p, c: p === null ? t.noTarget : pctTxt(p) };
    });
    drawer = (
      <div className="rp-ov">
        <button type="button" aria-label={t.close} className="rp-scrim" onClick={() => setPv(null)} />
        <div role="dialog" aria-modal="true" aria-label={t.reports[pv].name} className="sv-drawer rp-drawer">
          <div className="rp-dh">
            <div><b>{t.reports[pv].name}</b><span>{t.onDemand} · {t.allBranches}</span></div>
            <button type="button" aria-label={t.close} className="rp-x" onClick={() => setPv(null)}>×</button>
          </div>
          <div className="rp-db">
            <span className="eyebrow">{t.sample(covers(pv))}</span>
            <div className="rp-tw">
              <table className="rp-t">
                <thead><tr>{(cmp ? t.cmpCols : t.cols).map((c, i) => <th key={i} style={{ textAlign: i ? "end" : "start" }}>{c}</th>)}</tr></thead>
                <tbody>{list.map((r) => (
                  <tr key={r.key}><td>{r.name}</td><td>{r.a}</td><td>{r.b}</td><td><span className={"rp-pill " + band(r.p)}>{r.c}</span></td></tr>
                ))}</tbody>
              </table>
            </div>
            <span className="rp-note">{t.sampleNote}</span>
          </div>
          <div className="rp-df">
            <button type="button" className="b-out" onClick={() => setPv(null)}>{t.close}</button>
            <button type="button" className="rp-dl rp-dl-lg" disabled={busy} onClick={() => download(pv)}>{t.download}</button>
          </div>
        </div>
      </div>
    );
  }

  const shown = KEYS.filter((r) => cat === 0 || r.cat === cat);
  return (
    <>
      <section className="card rp-lib">
        <div className="rp-lh">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}><span className="eyebrow">{t.libL}</span><span className="card-t">{t.libT}</span></div>
          <div role="group" aria-label={t.catL}>
            {t.cats.map((label, i) => <button key={i} type="button" className={"seg-btn" + (cat === i ? " on" : "")} aria-pressed={cat === i} onClick={() => setCat(i)}>{label}</button>)}
          </div>
        </div>
        <div className="rp-grid">
          {shown.map(({ key }) => {
            const r = t.reports[key];
            return (
              <article key={key} className="rp-card">
                <div className="rp-ch"><h3>{r.name}</h3><span>{t.onDemand}</span></div>
                <p>{typeof r.desc === "function" ? r.desc(qName) : r.desc}</p>
                <div className="rp-btns">
                  <button type="button" className="rp-pv" onClick={() => setPv(key)}>{t.preview}</button>
                  <button type="button" className="rp-dl" disabled={busy} onClick={() => download(key)}>{t.download}</button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      {drawer}
    </>
  );
}
