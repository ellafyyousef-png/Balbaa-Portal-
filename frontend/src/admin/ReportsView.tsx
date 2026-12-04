import { useEffect, useMemo, useRef, useState } from "react";
import { LineKey, Overview, OverviewBranch, ReportFileRow, ReportSchedule, ReportSchedules, ReportFormat, ReportTable, ScheduledReport, downloadReport, downloadReportFile,
  reportFiles, reportSchedules, salesOverview, switchSchedule } from "../api";
import { Lang } from "../i18n";
import { LoadingBody } from "../system/System";
import { salesText } from "../sales/text";
import { englishCopy } from "../translit";
import { useLoadPercent } from "../usePeriodData";
import { day, dayMonth, iso, periodName, range, weekdayShort, when } from "./format";
import { reportsText } from "./reportsText";
import { filesReady, rememberFiles, reportsData, reportsReady } from "./reportsCache";
import "./users.css";

// Stored file names keep the language they were made in; show them in the current one.
// Last 7 days as 7 arcs (oldest at the top, today last); a day with files is filled, the count sits in the middle.
function WeekRing({ lang, at, unit, label }: { lang: Lang; at: string[]; unit: (n: number) => string; label: (n: number, d: number) => string }) {
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const today = start(new Date());
  const days = [0, 0, 0, 0, 0, 0, 0];
  for (const a of at) {
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(a) ? a : a + "Z");
    const back = Math.round((today - start(d)) / 86400000);
    if (back >= 0 && back < 7) days[6 - back]++;
  }
  const dir = lang === "ar" ? -1 : 1, R = 78, gap = 9;
  const pt = (deg: number) => { const r = (deg - 90) * Math.PI / 180; return `${100 + R * Math.cos(r)} ${100 + R * Math.sin(r)}`; };
  const arc = (i: number) => {
    const a = dir * (i * 360 / 7 + gap / 2), b = dir * ((i + 1) * 360 / 7 - gap / 2);
    return `M ${pt(a)} A ${R} ${R} 0 0 ${dir > 0 ? 1 : 0} ${pt(b)}`;
  };
  const n = at.length;
  return (
    <div className="rp-ring" role="img" aria-label={label(n, days.filter(Boolean).length)}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {days.map((c, i) => <path key={i} d={arc(i)} className={c ? (i === 6 ? "on now" : "on") : ""} />)}
      </svg>
      <div><b>{iso(lang, String(n))}</b><span>{unit(n)}</span></div>
    </div>
  );
}

function nameIn(lang: Lang, name: string): string {
  const from = reportsText(lang === "ar" ? "en" : "ar"), to = reportsText(lang);
  const sp = (x: string) => x.replace(/[\u2066-\u2069]/g, "").replace(/_/g, " ");
  const pairs: [string, string][] = [[sp(from.customFile), sp(to.customFile)]];
  for (const k of Object.keys(to.reports) as (keyof typeof to.reports)[]) pairs.push([sp(from.reports[k].file), sp(to.reports[k].file)]);
  const y = new Date().getFullYear();
  const other: Lang = lang === "ar" ? "en" : "ar";
  for (const yy of [y - 1, y, y + 1]) {
    for (let q = 1; q <= 4; q++) pairs.push([sp(periodName(other, `${yy}-Q${q}`)), sp(periodName(lang, `${yy}-Q${q}`))]);
    for (let m = 1; m <= 12; m++) { const k = `${yy}-${String(m).padStart(2, "0")}`; pairs.push([sp(periodName(other, k)), sp(periodName(lang, k))]); }
  }
  let out = sp(name);
  for (const [a, b] of pairs) out = out.split(a).join(b);
  return out;
}

// Ready-made reports from the Reports board. Each one is built here from /sales/overview (the same numbers as
// the dashboards, in the viewer's language and scope) and the server only writes the Excel file.
const ALL_LINES: LineKey[] = ["total", "pushing", "must", "cosmetics"];
type Key = "month" | "quarter" | "compare";
const KEYS: { key: Key; cat: number }[] = [{ key: "month", cat: 1 }, { key: "quarter", cat: 1 }, { key: "compare", cat: 2 }];
const plain = (s: string) => s.replace(/[⁦-⁩]/g, "");
const pctOf = (a: number, b: number | null) => (b ? (a / b) * 100 : null);
const band = (p: number | null) => (p === null ? "p-mute" : p >= 100 ? "p-good" : p >= 90 ? "p-warn" : "p-bad");

// lines: the sales lines this viewer may see (the beauty roles see the beauty line only).
export default function ReportsView({ lang, toast, lines: LINES = ALL_LINES }: { lang: Lang; toast: (m: string) => void; lines?: LineKey[] }) {
  const t = reportsText(lang);
  const ar = lang === "ar";
  const [raw, setRaw] = useState<{ month: Overview; quarter: Overview } | null>(reportsReady);
  const [failed, setFailed] = useState(false);
  const [cat, setCat] = useState(0);
  const [pv, setPv] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<{ week: number; week_at: string[]; files: ReportFileRow[] } | null>(filesReady);
  const [aq, setAq] = useState("");
  const [bPeriod, setBPeriod] = useState("1");
  const [bLines, setBLines] = useState(() => LINES.map((_, i) => LINES.length === 1 || i < 2));
  const [building, setBuilding] = useState(false);
  const [bFormat, setBFormat] = useState<ReportFormat>("xlsx");
  const loadFiles = () => { reportFiles().then((f) => { rememberFiles(f); setFiles(f); }).catch(() => setFiles((f) => f ?? { week: 0, week_at: [], files: [] })); };
  useEffect(loadFiles, []);

  const load = () => {
    setFailed(false);
    reportsData().then(setRaw).catch(() => setFailed(true));
  };
  useEffect(() => { if (!raw) load(); }, []);

  // ---------- schedules: a due run is made here, once, from the data as it stood on the run's last day
  const [sched, setSched] = useState<ReportSchedules | null>(null);
  const [switching, setSwitching] = useState(false);
  const runDue = useRef<(s: ReportSchedule) => Promise<void>>();
  const started = useRef(new Set<string>());
  useEffect(() => { reportSchedules().then(setSched).catch(() => undefined); }, []);
  useEffect(() => {
    if (!raw?.month.through || !sched || !runDue.current) return;
    const due = sched.schedules.filter((s) => s.due && !started.current.has(s.report + s.due));
    if (!due.length) return;
    due.forEach((s) => started.current.add(s.report + s.due));
    const run = runDue.current;
    due.reduce((p, s) => p.then(() => run(s).catch(() => undefined)), Promise.resolve())
      .then(() => { loadFiles(); reportSchedules().then(setSched).catch(() => undefined); });
  }, [raw, sched]);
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
  const fileFor = (k: Key, o: Overview) => t.reports[k].file + "_" + plain(periodName(lang, o.period!.key)).replace(/\s+/g, "_");
  const fileName = (k: Key) => fileFor(k, src(k));
  const covers = (k: Key) => plain(range(lang, src(k).period!.start, src(k).through, true));

  // ---------- the Excel table. mode: achievement (month / quarter), compare (same days last month), day (one day)
  type Mode = "ach" | "cmp" | "day";
  const makeTable = (o: Overview, mode: Mode, lines: LineKey[], title: string, file: string, custom = false): ReportTable => {
    const x = t.x, list = rows(o);
    const per = mode === "cmp" ? [x.now, x.last, x.change] : mode === "day" ? [x.sales, t.dayTarget, x.ach] : [x.sales, x.target, x.toDate, x.pace, x.ach];
    const pcts = mode === "cmp" ? [2] : mode === "day" ? [2] : [3, 4];
    const cell = (l: { sales: number; target: number | null; month_sales: number; last_same_days: number }): (number | null)[] => {
      if (mode === "cmp") return [l.month_sales, l.last_same_days, l.last_same_days ? ((l.month_sales - l.last_same_days) / l.last_same_days) * 100 : null];
      const d = toDate(o, l.target);
      if (mode === "day") return [l.sales, d, pctOf(l.sales, d)];
      return [l.sales, l.target, d, pctOf(l.sales, d), pctOf(l.sales, l.target)];
    };
    // Which columns each percent is worked out from, so the Excel file's total rows can recompute it.
    const ratioOf = (o: number, i: number) =>
      mode === "cmp" ? (i === 2 ? { num: o, den: o + 1, change: true } : null)
      : mode === "day" ? (i === 2 ? { num: o, den: o + 1 } : null)
      : i === 3 ? { num: o, den: o + 2 } : i === 4 ? { num: o, den: o + 1 } : null;
    const body = list.map((b) => [b.name, b.area, b.sector, ...lines.flatMap((ln) => cell(b.lines[ln]))]);
    const sum = (ln: LineKey) => {
      const ts = list.map((b) => b.lines[ln].target).filter((v): v is number => v !== null);
      return { sales: list.reduce((a, b) => a + b.lines[ln].sales, 0), target: ts.length ? ts.reduce((a, v) => a + v, 0) : null,
               month_sales: list.reduce((a, b) => a + b.lines[ln].month_sales, 0), last_same_days: list.reduce((a, b) => a + b.lines[ln].last_same_days, 0) };
    };
    return {
      file_name: file, title, subtitle: plain(range(lang, o.period!.start, o.through, true)) + " · " + t.allBranches, rtl: ar, custom,
      groups: [{ label: "", span: 3 }, ...lines.map((ln) => ({ label: lineName[ln], span: per.length }))],
      columns: [x.branch, x.area, x.sector, ...lines.flatMap(() => per)],
      kinds: ["text", "text", "text", ...lines.flatMap(() => per.map((_, i) => (pcts.includes(i) ? "pct" : "num") as "num" | "pct"))],
      rows: [...body, [x.total, "", "", ...lines.flatMap((ln) => cell(sum(ln)))]], total_last: true,
      group_by: [2, 1], ratios: [null, null, null, ...lines.flatMap((_, li) => per.map((_, i) => ratioOf(3 + li * per.length, i)))],
    };
  };
  const table = (k: Key) => makeTable(src(k), k === "compare" ? "cmp" : "ach", LINES, t.reports[k].name, fileName(k));
  const shownName = (f: string) => "\u2068" + f.replace(/_/g, " ") + "\u2069";
  runDue.current = (s) => salesOverview(s.report, s.through!).then((o0) => {
    const o = ar ? o0 : englishCopy(o0);
    if (!o.period) return;
    const file = fileFor(s.report, o);
    return downloadReport({ ...makeTable(o, "ach", LINES, t.reports[s.report].name, file), schedule: { report: s.report, run: s.due! } }, false)
      .then(() => toast(t.schedMade(shownName(file))));
  });
  const schedOf = (k: Key) => sched?.schedules.find((s) => s.report === k);
  const nextTxt = (s: ReportSchedule) => (s.report === "month" ? dayMonth(lang, day(s.next)) : weekdayShort(lang, day(s.next)) + " " + dayMonth(lang, day(s.next)));
  const flip = (k: ScheduledReport) => {
    if (switching) return;
    const on = !schedOf(k);
    setSwitching(true);
    switchSchedule(k, on).then((r) => { setSched(r); toast(t.schedToast(t.reports[k].name, on)); })
      .catch(() => toast(t.schedFailed)).finally(() => setSwitching(false));
  };
  const download = (k: Key) => {
    if (busy) return;
    setBusy(true);
    toast(t.downloading(shownName(fileName(k))));
    downloadReport(table(k)).then(loadFiles).catch(() => toast(t.failed)).finally(() => setBusy(false));
  };

  // ---------- builder: yesterday (the newest day), this month, last month, this quarter
  const periodOpts = t.periods(qName);
  const noLines = !bLines.some(Boolean);
  const build = () => {
    if (noLines || building) return;
    setBuilding(true);
    const i = Number(bPeriod);
    const first = month.period!.start;
    const lastMonthEnd = new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1, 0);
    const lmIso = `${lastMonthEnd.getFullYear()}-${String(lastMonthEnd.getMonth() + 1).padStart(2, "0")}-${String(lastMonthEnd.getDate()).padStart(2, "0")}`;
    const get: Promise<Overview> = i === 0 ? salesOverview("day") : i === 1 ? Promise.resolve(raw!.month) : i === 2 ? salesOverview("month", lmIso) : Promise.resolve(raw!.quarter);
    get.then((o0) => {
      const o = ar ? o0 : englishCopy(o0);
      if (!o.period) throw new Error("no data");
      const label = i === 0 ? plain(range(lang, o.period.start, o.period.start, true)) : plain(periodName(lang, o.period.key));
      const file = t.customFile + "_" + label.replace(/\s+/g, "_");
      const lines = LINES.filter((_, j) => bLines[j]);
      return downloadReport(makeTable(o, i === 0 ? "day" : "ach", lines, t.custom + " · " + periodOpts[i], file, true), true, bFormat).then(() => {
        toast(t.created(shownName(file))); loadFiles();
      });
    }).catch(() => toast(t.failed)).finally(() => setBuilding(false));
  };

  // ---------- recent files
  const q = aq.trim().toLowerCase();
  const arch = (files?.files ?? []).filter((f) => !q || f.name.toLowerCase().includes(q) || f.title.toLowerCase().includes(q));
  const kb = (n: number) => t.kb(iso(lang, String(Math.max(1, Math.round(n / 1024)))));

  // ---------- preview drawer: the total line, as in the design's sample (beauty roles: their first line)
  let drawer = null;
  if (pv) {
    const o = src(pv), cmp = pv === "compare";
    const list = rows(o).map((b) => {
      const l = b.lines.total ?? b.lines[LINES[0]];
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
      <div className="rp-row">
        <section className="card rp-build">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}><span className="eyebrow">{t.buildL}</span><span className="rp-bt">{t.buildT}</span></div>
          <label className="us-f">{t.periodL}
            <select value={bPeriod} onChange={(e) => setBPeriod(e.target.value)}>
              {periodOpts.map((label, i) => <option key={i} value={String(i)}>{label}</option>)}
            </select>
          </label>
          <fieldset className="rp-lines">
            <legend>{t.linesL}</legend>
            <div>{LINES.map((ln, i) => (
              <label key={ln}><input type="checkbox" checked={bLines[i]} onChange={() => setBLines((b) => b.map((v, j) => (j === i ? !v : v)))} />{lineName[ln]}</label>
            ))}</div>
          </fieldset>
          <div className="rp-bf">
            <div role="group" aria-label={t.formatL}>
              {([["xlsx", "Excel"], ["pdf", "PDF"]] as const).map(([f, label]) => (
                <button key={f} type="button" className={"seg-btn" + (bFormat === f ? " on" : "")} aria-pressed={bFormat === f} onClick={() => setBFormat(f)}>{label}</button>
              ))}
            </div>
            <button type="button" className={"rp-create" + (noLines ? " off" : "")} disabled={noLines || building} onClick={build}>
              {building && <span className="spin" aria-hidden="true" />}{building ? t.creating : t.create}
            </button>
          </div>
          {noLines && <span className="us-err">{t.pickLine}</span>}
        </section>
        <section className="rp-tile">
          <span>{t.filesTileL}</span>
          <WeekRing lang={lang} at={files?.week_at ?? []} unit={t.filesUnit} label={t.ringL} />
          <span>{t.filesTileSub}</span>
        </section>
        <section className="rp-tile rp-stile">
          <span>{t.schedTileL}</span>
          <b>{iso(lang, String(sched?.schedules.length ?? 0))}</b>
          <span>{t.schedSub(KEYS.filter((r) => r.key !== "compare").length)}</span>
        </section>
      </div>
      <div className="rp-row">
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
                <div className="rp-ch"><h3>{r.name}</h3><span>{t.freq[key]}</span></div>
                <p>{typeof r.desc === "function" ? r.desc(qName) : r.desc}</p>
                {key !== "compare" && (() => {
                  const s = schedOf(key);
                  return (
                    <label className="rp-sch">
                      <span><b>{s ? t.schedOn : t.schedOff}</b><span>{s ? t.schedOnSub(nextTxt(s)) : t.schedOffSub}</span></span>
                      <span className="us-switch">
                        <input type="checkbox" role="switch" checked={!!s} disabled={!sched || switching} onChange={() => flip(key)} />
                        <span aria-hidden="true" className="us-track" /><span aria-hidden="true" className="us-knob" />
                      </span>
                    </label>
                  );
                })()}
                <div className="rp-btns">
                  <button type="button" className="rp-pv" onClick={() => setPv(key)}>{t.preview}</button>
                  <button type="button" className="rp-dl" disabled={busy} onClick={() => download(key)}>{t.download}</button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <section className="card rp-arc">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}><span className="eyebrow">{t.arcL}</span><span className="card-t">{t.arcT}</span></div>
        <label className="rp-search">{t.searchL}<input value={aq} onChange={(e) => setAq(e.target.value)} placeholder={t.searchPh} /></label>
        <div>
          {arch.map((f) => {
            const pdf = f.name.endsWith(".pdf");
            const name = nameIn(lang, f.name.replace(/\.(xlsx|pdf)$/, ""));
            return (
              <div key={f.id} className="rp-file">
                <span aria-hidden="true" className={"rp-ext" + (pdf ? " pdf" : "")}>{pdf ? "PDF" : "XLSX"}</span>
                <span className="rp-fn"><b>{name}</b><span>{when(lang, f.created_at, t)} · {f.custom ? t.custom : kb(f.size)}</span></span>
                <button type="button" aria-label={t.dlL(name)} onClick={() => { downloadReportFile(f).catch(() => toast(t.failed)); }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
                </button>
              </div>
            );
          })}
          {arch.length === 0 && <p className="rp-none">{files?.files.length ? t.noFiles : t.noFilesYet}</p>}
        </div>
      </section>
      </div>
      {drawer}
    </>
  );
}
