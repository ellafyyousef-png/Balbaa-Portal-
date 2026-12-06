// Managers' sales screen (COO, owner, sector, area and branch managers). Layout, copy and logic ported from
// the owner's design (AreaView.dc.html); numbers come from GET /sales/overview, already limited to the user's scope.
import ReportsView from "../admin/ReportsView";
import BranchRanking from "./BranchRanking";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { englishCopy } from "../translit";
import { Period, usePeriodData } from "../usePeriodData";
import { Decision, LineKey, Me, Overview, Rec, myDecisions, recommend, recordDecision, salesOverview, undoDecision } from "../api";
import { Lang, T } from "../i18n";
import { day, headerDate, iso, throughDate } from "../admin/format";
import { salesText } from "./text";
import "../admin/admin.css";
import "./sales.css";
import { LoadingBody } from "../system/System";
import UserSettings, { SettingsButton } from "../account/UserSettings";

const ICONS = [
  "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z",
  "M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6",
  "M12 3l1.9 5.6 5.6 1.9-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z",
  "M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8",
  "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5",
];
const SPARK = "M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z";
const ALL_LINES: LineKey[] = ["total", "pushing", "must", "cosmetics"];
const UNIT: Record<LineKey, "egp" | "pcs"> = { total: "egp", pushing: "egp", must: "pcs", cosmetics: "egp" };
type Sort = "pace" | "sales" | "left";
type SSort = "sales" | "growth" | "avt" | "noi";
const GLOBAL = ["admin", "top_management", "owner"];
const USE_ENGINE = false; // switch back on to show the engine's recommendations in "today's priorities"

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join("").toUpperCase();
const band = (p: number) => (p >= 100 ? { c: "#2F7D43", bg: "#E6F4EA", k: 0 } : p >= 90 ? { c: "#8A5300", bg: "#FFF1D6", k: 1 } : { c: "#B42318", bg: "#FDECEA", k: 2 });
const pill = (p: number | null) => (p === null ? { background: "#ECEBF1", color: "#55555F" } : { background: band(p).bg, color: band(p).c });

type M = { sales: number; target: number; hasTarget: boolean; expected: number; pace: number; ach: number; rem: number; perDay: number; growth: number };

// frame: set when the admin panel shows this screen inside its own sidebar (Overview and Branches nav items);
// list opens the Branches page (branch ranking) instead of the overview.
export default function ManagerView({ lang, setLang, user, onSignOut, frame, list: startList = false }:
  { lang: Lang; setLang: (l: Lang) => void; user: Me; onSignOut: () => void;
    frame?: (main: React.ReactNode, overlay: React.ReactNode) => React.ReactElement; list?: boolean }) {
  const t = salesText(lang);
  const ar = lang === "ar";
  const [period, setPeriod] = useState<Period>("month");
  const [lineSel, setLine] = useState<LineKey>("total");
  // The button changes at once; the branch list and charts follow right after without holding up the click.
  const lineLater = useDeferredValue(lineSel);
  const [hover, setHover] = useState(-1);
  const [toast, setToast] = useState<string | null>(null);
  const [page, setPage] = useState<"overview" | "branches" | "reports" | "settings">(startList ? "branches" : "overview");
  const timer = useRef<number>();
  const [chip, setChip] = useState(-1); // -1 = whole scope; else index into the sector/area chips
  const [drawer, setDrawer] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("pace");
  const [below, setBelow] = useState(false);
  const [sSort, setSSort] = useState<SSort>("sales");
  const [sQ, setSQ] = useState("");
  const [sAllOn, setSAllOn] = useState(false);
  // priorities: ticks and added tasks are kept in this browser for the user and the day (no server storage yet)
  const prioKey = `balbaa_prio_${user.id}_${new Date().toISOString().slice(0, 10)}`;
  const [prio, setPrio] = useState<{ done: Record<string, boolean>; mine: string[] }>(() => {
    try { return JSON.parse(localStorage.getItem(prioKey) ?? "") ?? { done: {}, mine: [] }; } catch { return { done: {}, mine: [] }; }
  });
  const savePrio = (v: typeof prio) => { setPrio(v); try { localStorage.setItem(prioKey, JSON.stringify(v)); } catch { /* storage off */ } };
  const [adding, setAdding] = useState(false);
  // decision engine: recommended actions (null = not available, fall back to the design's rules) and today's decisions
  const [recsRaw, setRecs] = useState<{ items: Rec[]; learned: number } | null>(null);
  const [decsRaw, setDecs] = useState<Decision[]>([]);
  // English mode: names from the data in English letters (the owner's choice, 2026-12-02).
  const en = lang === "en";
  const recs = useMemo(() => (en && recsRaw ? englishCopy(recsRaw) : recsRaw), [en, recsRaw]);
  const decs = decsRaw; // task notes stay exactly as the user typed them (no transliteration)
  useEffect(() => {
    // decision engine paused until the end of the project (owner, 2026-12-01): priorities use the design's rules.
    if (USE_ENGINE) recommend().then((r) => setRecs({ items: r.items, learned: r.learned_from })).catch(() => setRecs(null));
    myDecisions().then(setDecs).catch(() => setDecs([]));
  }, []);
  const [draft, setDraft] = useState("");
  const openList = () => { setDrawer(true); setPicked(null); };
  const openBranch = (id: string) => { setDrawer(true); setPicked(id); };
  const closeAll = () => { setDrawer(false); setPicked(null); };
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeAll(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const { data: rawData, failed, load, percent } = usePeriodData<Overview>(period, salesOverview, "sales");
  const data = useMemo(() => (en && rawData ? englishCopy(rawData) : rawData), [en, rawData]);
  const showToast = (m: string) => { setToast(m); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), 2600); };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const fmt = (n: number) => iso(lang, Math.round(n).toLocaleString("en-US"));
  const fk = (n: number) => iso(lang, n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : Math.round(n).toLocaleString("en-US"));
  const pct = (p: number) => iso(lang, Math.round(p) + "%");
  const sgn = (g: number) => iso(lang, (g >= 0 ? "+" : "−") + Math.abs(g).toFixed(1) + "%");
  const arrow = ar ? "←" : "→";
  const h = new Date().getHours();
  const greeting = t.greet[h < 12 ? 0 : h < 17 ? 1 : 2] + (ar ? "، " : ", ") + user.name;
  const roleName = T[lang].roles[user.role] ?? user.role;
  const isBranch = user.role === "branch_manager";
  // header chips: sectors for company-wide roles, areas for a sector manager, none below that (as in the design)
  const allRows = (data?.branches ?? []).filter((b) => b.lines);
  const chipKind = GLOBAL.includes(user.role) ? "sector" : user.role === "sector_manager" ? "area" : "none";
  const chipOpts: { id: number; name: string }[] = [];
  allRows.forEach((b) => {
    const id = chipKind === "sector" ? b.sector_id : b.area_id, name = chipKind === "sector" ? b.sector : b.area;
    if (chipKind !== "none" && !chipOpts.some((o) => o.id === id)) chipOpts.push({ id, name });
  });
  const chipLabels = chipOpts.length > 1 ? [chipKind === "sector" ? t.allSectors : t.allAreas].concat(chipOpts.map((o) => o.name)) : [];

  const head = (
    <header className="adm-head">
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="date">{headerDate(lang, new Date())}</span>
        <h1>{greeting}</h1>
      </div>
      <div className="head-actions">
        {chipLabels.length > 0 && (
          <div role="group" aria-label={chipKind === "sector" ? t.scopeL : t.areaL}>
            {chipLabels.map((label, i) => (
              <button key={i} type="button" className={"seg-btn" + (chip === i - 1 ? " on" : "")} aria-pressed={chip === i - 1} onClick={() => { setChip(i - 1); setPicked(null); }}>{label}</button>
            ))}
          </div>
        )}
        <button type="button" className="sv-search" onClick={openList}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" /></svg>
          <span>{t.search}</span>
        </button>
        <div role="group" aria-label={t.langL}>
          <button type="button" className={"seg-btn" + (!ar ? " on" : "")} aria-pressed={!ar} onClick={() => setLang("en")}>EN</button>
          <button type="button" className={"seg-btn" + (ar ? " on" : "")} aria-pressed={ar} onClick={() => setLang("ar")}>ع</button>
        </div>
        <button type="button" className="b-out" onClick={onSignOut}>{t.signOut}</button>
      </div>
    </header>
  );
  const toastEl = toast && <div role="status" className="toast" style={{ transform: `translateX(${ar ? "50%" : "-50%"})` }}>{toast}</div>;
  const shell = (body: React.ReactNode, overlay?: React.ReactNode) => frame ? frame(<>{head}{body}{toastEl}</>, overlay) : (
    <div className="adm" dir={ar ? "rtl" : "ltr"} lang={lang}>
      <div className="adm-wrap">
        <aside className="adm-side" aria-label={t.navLabel}>
          <div className="side-brand">
            <img src="/logo.png" alt={t.brand} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><b>{t.brand}</b><span className="side-muted">{t.workspace}</span></div>
          </div>
          <nav className="side-nav">
            {t.nav.map((label, i) => (
              <button key={i} type="button" className="hz" aria-current={(i === 0 && page === "overview") || (i === 1 && page === "branches") || (i === 4 && page === "reports") ? "page" : undefined}
                onClick={i === 0 ? () => setPage("overview") : i === 1 ? () => { closeAll(); setPage("branches"); } : i === 4 ? () => setPage("reports") : () => showToast(t.soonToast)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[i]} /></svg>
                <span>{label}</span>{(i === 2 || i === 3) && <small>{t.soon}</small>}
              </button>
            ))}
          </nav>
          <div style={{ flex: 1 }} />
          <SettingsButton lang={lang} on={page === "settings"} onClick={() => { closeAll(); setPage("settings"); }} />
          <div className="side-me">
            <span className="side-av" aria-hidden="true">{initials(user.name)}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><b>{user.name}</b><span className="side-muted">{roleName}</span></div>
          </div>
        </aside>
        <main className="adm-main sv">
          {page === "settings" ? <UserSettings lang={lang} setLang={setLang} user={user} roleName={roleName} onSignOut={onSignOut} toast={showToast} /> : <>{head}{body}</>}
        </main>
      </div>
      {toastEl}
      {page !== "settings" && overlay}
    </div>
  );

  if (page === "reports" && !frame) return shell(<ReportsView lang={lang} toast={showToast} />);
  if (failed) return shell(<LoadingBody lang={lang} failed onRetry={load} />);
  if (!data) return shell(<LoadingBody lang={lang} percent={percent} />);
  if (!data.through || !data.period || !data.month) return shell(<section className="card sv-card"><p className="sv-muted">{t.noData}</p></section>);

  // Beauty roles get the beauty lines only; start on the first line the server sent.
  const LINES = data.lines ?? ALL_LINES;
  const line = LINES.includes(lineLater) ? lineLater : LINES[0];
  const lineOn = LINES.includes(lineSel) ? lineSel : LINES[0];
  const P = data.period, MO = data.month, q = P.kind === "quarter";
  const sel = chip >= 0 ? chipOpts[chip] : undefined;
  const rows = !sel ? allRows : allRows.filter((b) => (chipKind === "sector" ? b.sector_id : b.area_id) === sel.id);
  const calc = (bs: typeof rows, ln: LineKey): M => {
    let sales = 0, salesT = 0, target = 0, sN = 0, sL = 0, has = false;
    bs.forEach((b) => {
      const x = b.lines![ln];
      sales += x.sales; sN += x.month_sales; sL += x.last_same_days;
      if (x.target !== null) { has = true; target += x.target; salesT += x.sales; }
    });
    const expected = target * P.elapsed / P.days;
    const rem = Math.max(0, target - salesT);
    const left = P.days - P.elapsed;
    return { sales, target, hasTarget: has, expected, pace: expected ? salesT / expected * 100 : 0, ach: target ? salesT / target * 100 : 0,
      rem, perDay: left > 0 ? rem / left : 0, growth: sL ? (sN / sL - 1) * 100 : 0 };
  };
  const M = calc(rows, line);
  const unit = t.units[UNIT[line]];
  const allM = LINES.map((ln) => ({ ln, m: calc(rows, ln) }));
  const withT = allM.filter((x) => x.m.hasTarget);
  const weakest = withT.slice().sort((a, b) => a.m.pace - b.m.pace)[0];
  const per = rows.map((b) => ({ b, m: calc([b], line) })).filter((x) => x.m.hasTarget);
  const behind = per.filter((x) => x.m.pace < 90);
  const onPace = per.filter((x) => x.m.pace >= 100).length;
  const byPace = per.slice().sort((a, b) => a.m.pace - b.m.pace);

  let issues = 0;
  if (M.hasTarget && M.pace < 100) issues++;
  if (weakest && weakest.m.pace < 100 && weakest.ln !== line) issues++;
  if (behind.length) issues++;
  const headline = t.heads[Math.min(3, issues)];
  const summary = (M.hasTarget ? t.sumPace(t.lines[line], pct(M.pace)) : t.lines[line]) + t.sumGrowth(iso(lang, Math.abs(M.growth).toFixed(1) + "%"), M.growth >= 0)
    + (weakest && weakest.m.pace < 100 ? t.sumWeak(t.lines[weakest.ln], pct(weakest.m.pace)) : weakest ? t.sumAllGood : "");
  const st0 = band(M.pace);
  const expW = (P.elapsed / P.days * 100) + "%";
  const scopeName = sel ? (chipKind === "sector" ? t.sectorName(sel.name) : t.areaName(sel.name)) : isBranch ? rows[0]?.name : user.role === "area_manager" ? rows[0]?.area : user.role === "sector_manager" ? rows[0]?.sector : T[lang].branches(rows.length);
  const loc = ar ? "ar-EG" : "en-GB";
  const pname = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(loc, { ...o, numberingSystem: "latn" } as Intl.DateTimeFormatOptions);
  const periodName = q ? (ar ? "الربع " + ["الأول", "الثاني", "الثالث", "الرابع"][Number(P.key.slice(-1)) - 1] + " " + iso(lang, P.key.slice(0, 4)) : "Q" + P.key.slice(-1) + " " + P.key.slice(0, 4))
    : pname(day(P.start), { month: "long" });

  // chart: one bar a day (month) or a week (quarter); days after the data date show what is needed to close
  const byDate = new Map((data.daily ?? []).map((d) => [d.date, d[line]]));
  const days: { v: number; past: boolean; date: Date }[] = [];
  for (let i = 0; i < P.days; i++) {
    const d = day(P.start); d.setDate(d.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const past = i < P.elapsed;
    days.push({ v: past ? byDate.get(key) ?? 0 : M.perDay, past, date: d });
  }
  const dShort = (d: Date) => pname(d, { day: "numeric", month: "short" });
  const dLong = (d: Date) => pname(d, { weekday: "short", day: "numeric", month: "short" });
  const groups = !q ? days.map((d, i) => ({ v: d.v, past: d.past, lbl: dShort(d.date), when: dLong(d.date), show: i % 7 === 0 }))
    : Array.from({ length: Math.ceil(P.days / 7) }, (_, k) => {
      const part = days.slice(k * 7, k * 7 + 7);
      return { v: part.reduce((s, d) => s + d.v, 0), past: part.some((d) => d.past), lbl: dShort(part[0].date),
        when: dShort(part[0].date) + " – " + dShort(part[part.length - 1].date), show: k % 2 === 0 };
    });
  const avg = q ? M.target / P.days * 7 : M.target / P.days;
  const top = Math.max(avg, ...groups.map((g) => g.v)) * 1.12 || 1;
  const rough = top / 4, mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const stepN = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= rough) || rough;
  const ymax = stepN * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => ({ lbl: fk(stepN * i), pos: i * 25 + "%" }));
  const tipShift = ar ? "50%" : "-50%";

  // branch ranking drawer (search, sort, below-90% filter, one-branch detail), as in the design
  const qq = query.trim().toLowerCase();
  const list = rows.map((b) => ({ b, m: calc([b], line) })).filter((x) => (!qq || x.b.name.toLowerCase().includes(qq) || x.b.area.toLowerCase().includes(qq)) && (!below || (x.m.hasTarget && x.m.pace < 90)));
  list.sort(sort === "sales" ? (a, b) => b.m.sales - a.m.sales : sort === "left" ? (a, b) => b.m.rem - a.m.rem : (a, b) => (a.m.hasTarget ? a.m.pace : 1e9) - (b.m.hasTarget ? b.m.pace : 1e9));
  const detB = picked === null ? undefined : allRows.find((b) => b.row === picked);
  const pw = t.periodWords[P.kind === "quarter" ? 1 : 0];
  const drawerEl = drawer && (
    <div className="sv-dlg">
      <button type="button" className="sv-scrim" aria-label={t.close} onClick={closeAll} />
      <div role="dialog" aria-modal="true" aria-label={t.rankT} className="sv-drawer">
        {!detB ? <>
          <div className="sv-dhead">
            <div className="sv-between" style={{ flexWrap: "nowrap" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span className="sv-dt">{t.rankT}</span>
                <span className="sv-muted" style={{ fontSize: 13 }}>{t.lines[line] + " · " + pw + " · " + scopeName}</span>
              </div>
              <button type="button" className="sv-x-btn" aria-label={t.close} onClick={closeAll}>×</button>
            </div>
            <label className="sv-field">{t.searchL}
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.searchPh} autoFocus />
            </label>
            <div className="sv-between" style={{ alignItems: "center" }}>
              <label className="sv-inline">{t.sortL}
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  {(["pace", "sales", "left"] as Sort[]).map((v, i) => <option key={v} value={v}>{t.sorts[i]}</option>)}
                </select>
              </label>
              <label className="sv-inline" style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={below} onChange={() => setBelow(!below)} className="sv-check" />{t.belowOnly}
              </label>
            </div>
          </div>
          <div className="sv-dbody">
            {list.length === 0 && <p className="sv-muted" style={{ margin: "24px 10px", fontSize: 14 }}>{t.none}</p>}
            {list.map((x, i) => (
              <button key={x.b.row} type="button" className="sv-rank" onClick={() => setPicked(x.b.row)}>
                <span className="r">{iso(lang, String(i + 1))}</span>
                <span className="nm"><b>{x.b.name}</b><span>{t.areaOf(x.b.area)}</span></span>
                <span className="v"><span>{fmt(x.m.sales) + " " + unit}</span>{x.m.hasTarget && <small>{t.leftShort(fk(x.m.rem))}</small>}</span>
                <span className="sv-pill s" style={{ minWidth: 54, textAlign: "center", ...pill(x.m.hasTarget ? x.m.pace : null) }}>{x.m.hasTarget ? pct(x.m.pace) : t.noTarget}</span>
              </button>
            ))}
          </div>
        </> : (() => {
          const bm = calc([detB], line);
          return <>
            <div className="sv-dhead row-h">
              <button type="button" className="sv-back" onClick={() => setPicked(null)}><span aria-hidden="true">{ar ? "→" : "←"}</span>{t.back}</button>
              <button type="button" className="sv-x-btn" aria-label={t.close} onClick={closeAll}>×</button>
            </div>
            <div className="sv-dbody det">
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span className="sv-dname">{detB.name}</span>
                <span className="sv-muted" style={{ fontSize: 13 }}>{t.areaOf(detB.area) + " · " + t.sectorName(detB.sector)}</span>
              </div>
              <div className="sv-dstats">
                <div><span>{t.paceToday}</span><b style={{ color: bm.hasTarget ? band(bm.pace).c : "#16161A" }}>{bm.hasTarget ? pct(bm.pace) : "—"}</b></div>
                <div><span>{t.vsLast}</span><b>{sgn(bm.growth)}</b></div>
              </div>
              <span className="sv-eyebrow">{t.detLines + " · " + pw}</span>
              {LINES.map((ln) => {
                const m = calc([detB], ln), u = t.units[UNIT[ln]];
                return (
                  <div key={ln} className="sv-dline">
                    <div className="sv-between" style={{ alignItems: "center", flexWrap: "nowrap" }}>
                      <span style={{ fontSize: 14, fontWeight: 500 }}>{t.lines[ln]}</span>
                      <span className="sv-pill s" style={pill(m.hasTarget ? m.pace : null)}>{m.hasTarget ? pct(m.pace) : t.noTarget}</span>
                    </div>
                    <span className="tr">
                      <span style={{ width: Math.min(100, m.ach) + "%", background: ln === line ? "#16161A" : "#B9B8C4" }} />
                      <span aria-hidden="true" className="ex" style={{ insetInlineStart: expW }} />
                    </span>
                    <div className="g3">
                      <span>{t.sold}<b>{fmt(m.sales) + " " + u}</b></span>
                      <span>{t.targetW}<b>{m.hasTarget ? fmt(m.target) + " " + u : "—"}</b></span>
                      <span>{t.perDayW}<b>{m.hasTarget ? fmt(m.perDay) + " " + u : "—"}</b></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>;
        })()}
      </div>
    </div>
  );

  // today's priorities, worked out from the numbers as in the design, plus the user's own
  type Task = { id: string; title: string; sub: string; tag: string; kind: number };
  const auto: Task[] = isBranch
    ? allM.filter((x) => x.m.hasTarget && x.m.pace < 100).map((x) => ({ id: "push-" + x.ln, title: t.taskPush(t.lines[x.ln]), sub: t.taskPushSub(fmt(x.m.perDay), t.units[UNIT[x.ln]]), tag: t.tagToday, kind: 0 }))
      .concat([{ id: "team", title: t.taskTeam, sub: t.taskTeamSub, tag: t.tagToday, kind: 0 }])
    : byPace.slice(0, 2).filter((x) => x.m.pace < 100).map((x) => ({ id: "call-" + x.b.row, title: t.taskCall(x.b.name), sub: t.taskCallSub(fmt(x.m.perDay), unit, t.perWords[q ? 1 : 0]), tag: t.tagToday, kind: 0 }));
  if (!isBranch && weakest && weakest.m.pace < 100) auto.push({ id: "line-" + weakest.ln, title: t.taskLine(t.lines[weakest.ln]), sub: t.taskLineSub(pct(weakest.m.pace)), tag: t.tagToday, kind: 0 });
  if (GLOBAL.includes(user.role) && rows.some((b) => b.lines!.total && b.lines!.total.target === null)) auto.push({ id: "review", title: t.taskReview, sub: t.taskReviewSub, tag: t.tagLater, kind: 1 });
  // engine tasks replace the rule-based ones when the server has recommendations; ticking one records the decision
  const engine = recs && recs.items.length > 0;
  const decOf = (r: Rec) => decs.find((d) => d.branch_id === r.branch_id && d.line === r.line && d.action === r.action);
  const recTasks: (Task & { rec: Rec })[] = engine ? recs!.items.map((r) => ({
    id: `e-${r.branch_id}-${r.line}-${r.action}`, rec: r, tag: t.tagToday, kind: 0,
    title: (t.act[r.action] ?? t.act.call_manager)(r.branch, t.lines[r.line]),
    sub: t.recSub(t.lines[r.line], pct(r.pace), iso(lang, (r.expected_uplift * 100).toFixed(1) + "%"))
      + (r.basis === "rule" ? t.recRule : t.recLearned(iso(lang, String(r.evidence)))),
  })) : [];
  const customs = decs.filter((d) => d.action === "custom");
  type TaskX = Task & { rec?: Rec; dec?: Decision };
  const tasks: TaskX[] = (engine ? (recTasks as TaskX[]).concat(auto.filter((k) => k.kind === 1)) : (auto as TaskX[]))
    .concat(customs.map((d) => ({ id: "c-" + d.id, title: d.note ?? "", sub: t.tagMine, tag: t.tagMine, kind: 2, dec: d })))
    .concat(prio.mine.map((m, i) => ({ id: "mine-" + i, title: m, sub: t.tagMine, tag: t.tagMine, kind: 2 })));
  const isDone = (k: (typeof tasks)[number]) => (k.rec ? !!decOf(k.rec) : !!prio.done[k.id]);
  const doneN = tasks.filter(isDone).length;
  const toggle = (k: (typeof tasks)[number]) => {
    if (!k.rec) { savePrio({ ...prio, done: { ...prio.done, [k.id]: !prio.done[k.id] } }); return; }
    const d = decOf(k.rec);
    (d ? undoDecision(d.id).then(() => setDecs((xs) => xs.filter((x) => x.id !== d.id)))
      : recordDecision({ action: k.rec.action, branch_id: k.rec.branch_id, line: k.rec.line }).then((n) => setDecs((xs) => xs.concat([n]))))
      .catch(() => showToast(t.saveFailed));
  };
  const tagStyles = [{ background: "#FDECEA", color: "#B42318" }, { background: "#EFEAFB", color: "#5B3FA6" }, { background: "#ECEBF1", color: "#55555F" }];
  const saveTask = () => {
    const v = draft.trim(); if (!v) return;
    recordDecision({ action: "custom", note: v }).then((n) => { setDecs((xs) => xs.concat([n])); setDraft(""); setAdding(false); showToast(t.taskAdded); })
      .catch(() => showToast(t.saveFailed));
  };
  const prioCard = (
    <section className="card sv-card sv-prio">
      <div className="sv-between sv-prio-h">
        <span className="sv-t17">{t.prioT}<small>{t.prioCount(iso(lang, String(doneN)), iso(lang, String(tasks.length)))}</small></span>
        <button type="button" className="sv-add" onClick={() => setAdding(true)}><span aria-hidden="true">+</span>{t.addTask}</button>
      </div>
      {adding && (
        <div className="sv-new">
          <label className="sv-field" style={{ flex: "1 1 260px" }}>{t.newTask}
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.taskPh} autoFocus onKeyDown={(e) => { if (e.key === "Enter") saveTask(); }} />
          </label>
          <button type="button" className="sv-save" onClick={saveTask}>{t.save}</button>
          <button type="button" className="sv-cancel" onClick={() => { setAdding(false); setDraft(""); }}>{t.cancel}</button>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {tasks.map((k) => {
          const done = isDone(k);
          return (
            <label key={k.id} className="sv-task">
              <input type="checkbox" checked={done} onChange={() => toggle(k)} />
              <span className="tx"><span className={done ? "dn" : ""}>{k.title}</span><small>{k.sub}</small></span>
              <span className="tg" style={tagStyles[k.kind]}>{k.tag}</span>
            </label>
          );
        })}
      </div>
    </section>
  );

  // seller ranking, within the chosen scope (design: sellers card)
  const inScope = new Map(rows.map((b) => [b.row, b]));
  const sAll = (data.sellers ?? []).filter((x) => inScope.has(x.row)).map((x) => {
    const b = inScope.get(x.row)!, f = x.lines[line], tot = (x.lines.total ?? f).sales, bs = b.lines![line].sales;
    return { x, b, sales: f.sales, share: bs > 0 ? f.sales / bs * 100 : 0, inv: x.invoices, avt: x.invoices ? tot / x.invoices : 0,
      noi: x.invoices ? x.items / x.invoices : 0, g: f.last_same_days ? (f.month_sales / f.last_same_days - 1) * 100 : null };
  });
  const sq = sQ.trim().toLowerCase();
  const sList = sAll.filter((r) => !sq || r.x.name.toLowerCase().includes(sq) || r.b.name.toLowerCase().includes(sq))
    .sort((a, b) => sSort === "growth" ? (b.g ?? -1e9) - (a.g ?? -1e9) : b[sSort] - a[sSort]);
  const sRows = sAllOn ? sList : sList.slice(0, 10);
  const medal = [{ background: "#FFF1D6", color: "#8A5300" }, { background: "#ECEBF1", color: "#3D3D46" }, { background: "#F7E7E5", color: "#8E3A33" }];

  const seg = (on: boolean) => "seg-btn" + (on ? " on" : "");

  if (page === "branches") return shell(<BranchRanking lang={lang} rows={rows} lines={LINES} calc={calc} period={period} setPeriod={setPeriod}
    expPct={P.elapsed / P.days * 100} scopeName={scopeName} onOpen={openBranch} />, drawerEl);

  return shell(<>
    <div className="row">
      <section className="card sv-card sv-brief">
        <div className="sv-between">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span className="sv-spark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={SPARK} /></svg></span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span className="sv-eyebrow">{t.briefL}</span>
              <span className="sv-eyebrow" style={{ letterSpacing: 0 }}>{t.through(throughDate(lang, day(data.through)))}</span>
            </div>
          </div>
          <div className="sv-keys">
            <span><i style={{ background: "#B64B43" }} />{t.lines[line]}</span>
            <span><i style={{ background: "#4BA75D" }} />{scopeName}</span>
          </div>
        </div>
        <h2>{headline}</h2>
        <p>{summary}</p>
      </section>

      <section className="card sv-card sv-target">
        <div className="sv-between">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow">{q ? t.tgtQuarter : t.tgtMonth}</span>
            <span className="sv-t19">{t.lines[line] + " · " + periodName}</span>
          </div>
          <span className="sv-pill" style={M.hasTarget ? { background: st0.bg, color: st0.c } : pill(null)}>{M.hasTarget ? t.status[st0.k] : t.noTarget}</span>
        </div>
        <div className="sv-ach">
          <span className="n">{M.hasTarget ? iso(lang, String(Math.round(M.ach))) : "—"}</span><span className="p">%</span><span className="o">{t.ofTarget}</span>
        </div>
        <div className="sv-track">
          <div style={{ width: Math.min(100, M.ach) + "%" }} />
          <span title={t.expected} style={{ insetInlineStart: expW }} />
        </div>
        <div className="sv-between sv-small">
          <span>{!M.hasTarget ? t.noTarget : M.rem > 0 ? t.leftTxt(fk(M.rem), unit, fk(M.perDay)) : t.doneTxt}</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i className="sv-dash" aria-hidden="true" />{t.expTxt(pct(P.elapsed / P.days * 100))}</span>
        </div>
      </section>
    </div>

    <div className="row">
      <section className="card sv-card sv-perf">
        <div className="sv-between">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow">{t.perfL}</span>
            <span className="sv-t19">{(q ? t.weekly : t.daily) + " · " + t.lines[line]}</span>
          </div>
          <div role="group" aria-label={t.periodL} className="sv-light">
            {(["month", "quarter"] as Period[]).map((v, i) => (
              <button key={v} type="button" className={seg(period === v)} aria-pressed={period === v} onClick={() => { setPeriod(v); setHover(-1); }}>{t.periods[i]}</button>
            ))}
          </div>
        </div>
        <div className="sv-big">
          <span className="n">{fmt(M.sales)}</span>
          <span className="u">{unit}</span>
          <span style={{ fontSize: 13 }}><b style={{ fontWeight: 600, color: M.growth >= 0 ? "#2F7D43" : "#B42318" }}>{sgn(M.growth)}</b> <span className="sv-muted">{t.vsLast}</span></span>
        </div>
        <div className="sv-chart">
          <div className="sv-y">{ticks.map((k) => <span key={k.pos} style={{ bottom: k.pos }}>{k.lbl}</span>)}</div>
          <div className="sv-plot" onMouseLeave={() => setHover(-1)}>
            {ticks.map((k) => <span key={k.pos} aria-hidden="true" className="sv-grid" style={{ bottom: k.pos }} />)}
            {M.hasTarget && <span aria-hidden="true" className="sv-avg" style={{ bottom: (avg / ymax * 100) + "%" }} />}
            <div className="sv-bars" style={{ gap: q ? 10 : 5 }}>
              {groups.map((g, i) => (
                <div key={i} onMouseEnter={() => setHover(i)}>
                  <div className={"bar" + (g.past ? "" : " need")} style={{ height: Math.max(1.5, g.v / ymax * 100) + "%" }} />
                  {hover === i && (
                    <div role="status" className="sv-tip" style={{ bottom: `calc(${Math.max(1.5, g.v / ymax * 100)}% + 10px)`, transform: `translateX(${tipShift})` }}>
                      <span>{(g.past ? "" : t.needed + " · ") + g.when}</span><b>{fmt(g.v) + " " + unit}</b>
                    </div>
                  )}
                  <span className="sv-x" style={{ transform: `translateX(${tipShift})`, visibility: g.show ? "visible" : "hidden" }}>{g.lbl}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="sv-legend">
          <span><i style={{ background: "#B64B43" }} />{t.sold}</span>
          <span><i className="need" />{t.needed}</span>
          {M.hasTarget && <span><i className="avg" />{q ? t.avgWeek : t.avgDay}</span>}
        </div>
      </section>

      <div className="sv-side">
        <div className="row">
          <section className="sv-gauge">
            <div className="sv-between" style={{ alignSelf: "stretch", alignItems: "center", flexWrap: "nowrap" }}>
              <span className="sv-eyebrow b">{isBranch ? t.monthGone : t.onPaceL}</span>
              {!isBranch && <button type="button" className="sv-go" aria-label={t.viewOnPace} onClick={openList}><span aria-hidden="true">{arrow}</span></button>}
            </div>
            <div className="g">
              <svg width="150" height="84" viewBox="0 0 150 84" aria-hidden="true">
                <path d="M12 78 A63 63 0 0 1 138 78" fill="none" stroke="#FFFFFF" strokeOpacity=".7" strokeWidth="10" strokeLinecap="round" pathLength={100} />
                <path d="M12 78 A63 63 0 0 1 138 78" fill="none" stroke="#2F7D43" strokeWidth="10" strokeLinecap="round" pathLength={100}
                  strokeDasharray={(isBranch ? MO.elapsed / MO.days * 100 : per.length ? onPace / per.length * 100 : 0) + " 100"} />
              </svg>
              <span>{isBranch ? iso(lang, MO.elapsed + "/" + MO.days) : iso(lang, String(onPace))}</span>
            </div>
            <span className="s">{isBranch ? t.daysLeft(iso(lang, String(MO.days - MO.elapsed))) : t.onPaceSub(iso(lang, String(per.length)))}</span>
          </section>
          <section className="sv-growth">
            <div className="c"><span className="n">{sgn(M.growth)}</span><span className="s">{t.vsSameDays}</span></div>
            <span className="sv-eyebrow r">{t.growthL}</span>
          </section>
        </div>

        <section className="card sv-card sv-lines">
          <div className="sv-between">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="sv-eyebrow">{t.linesL}</span>
              <span className="sv-t17">{t.linesT}</span>
            </div>
            <span className="sv-period"><i aria-hidden="true" />{t.periodWords[q ? 1 : 0]}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {allM.map((x) => {
              const on = x.ln === lineOn, u = t.units[UNIT[x.ln]];
              return (
                <button key={x.ln} type="button" className={"sv-line" + (on ? " on" : "")} aria-pressed={on} onClick={() => { setLine(x.ln); setHover(-1); }}>
                  <span className="sv-between">
                    <span className="nm">{t.lines[x.ln]}<small>{u}</small></span>
                    <span className="sv-pill s" style={pill(x.m.hasTarget ? x.m.pace : null)}>{x.m.hasTarget ? pct(x.m.pace) : t.noTarget}</span>
                  </span>
                  <span className="tr">
                    <span style={{ width: Math.min(100, x.m.ach) + "%", background: on ? "#16161A" : "#B9B8C4" }} />
                    <span aria-hidden="true" className="ex" style={{ insetInlineStart: expW }} />
                  </span>
                  <span className="sb">{t.lineSub(fk(x.m.sales), x.m.hasTarget ? fk(x.m.target) : "—", u)}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>

    <div className="row">
      {!isBranch && byPace.length > 0 && (<>
        <section className="card sv-card sv-attn">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow">{t.attnL}</span>
            <span className="sv-t17">{t.attnT}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {byPace.slice(0, 3).map((x) => (
              <button key={x.b.row} type="button" className="sv-worst" onClick={() => openBranch(x.b.row)}>
                <span className="ini" aria-hidden="true">{x.b.name.replace(/^(ال|El-|Al-)/, "").charAt(0)}</span>
                <span className="nm"><b>{x.b.name}</b><span>{t.areaOf(x.b.area)}</span></span>
                <span className="sv-pill s" style={pill(x.m.pace)}>{pct(x.m.pace)}</span>
              </button>
            ))}
          </div>
          <button type="button" className="sv-more" style={{ display: "inline-flex", alignItems: "center", gap: 8 }} onClick={openList}>{t.viewAll}<span aria-hidden="true">{arrow}</span></button>
        </section>
      </>)}
      {prioCard}
    </div>

    {sAll.length > 0 && (
      <section className="card sv-card sv-sellers" aria-label={isBranch ? t.sTeam : t.sTitle(scopeName ?? "")}>
        <div className="sv-between" style={{ alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow" style={{ fontSize: 11 }}>{t.sellersL}</span>
            <span className="sv-t17">{isBranch ? t.sTeam : t.sTitle(scopeName ?? "")}</span>
            <span className="sv-muted" style={{ fontSize: 12 }}>{t.sSub(iso(lang, String(sAll.length)), T[lang].branches(rows.length))}</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
            <div role="group" aria-label={t.sRankBy} className="sv-light">
              {(["sales", "growth", "avt", "noi"] as SSort[]).map((k, i) => (
                <button key={k} type="button" className={seg(sSort === k)} aria-pressed={sSort === k} onClick={() => setSSort(k)}>{t.sSorts[i]}</button>
              ))}
            </div>
            <label className="sv-field" style={{ fontSize: 12 }}>{t.sSearch}
              <input value={sQ} onChange={(e) => setSQ(e.target.value)} placeholder={t.sSearchPh} className="s" />
            </label>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="sv-table">
            <thead><tr>{t.sCols.map((c, i) => <th key={i} style={{ textAlign: i < 2 ? "start" : "end" }}>{c}</th>)}</tr></thead>
            <tbody>
              {sRows.map((r, i) => (
                <tr key={r.x.row + "|" + r.x.name}>
                  <td><span className="rk" style={medal[i] ?? { color: "#6E6E7A" }}>{iso(lang, String(i + 1))}</span></td>
                  <td><span className="who"><span className="ini" aria-hidden="true">{r.x.name.charAt(0)}</span>
                    <span className="nm"><b>{r.x.name}</b><span>{isBranch ? r.b.name : r.b.name + " · " + t.areaOf(r.b.area)}</span></span></span></td>
                  <td className="e" style={{ fontWeight: 500, whiteSpace: "nowrap" }}>{fmt(r.sales) + " " + unit}</td>
                  <td className="e"><span className="sh"><span><span style={{ width: Math.min(100, r.share) + "%" }} /></span>{pct(r.share)}</span></td>
                  <td className="e">{fmt(r.inv)}</td>
                  <td className="e">{fmt(r.avt)}</td>
                  <td className="e">{iso(lang, r.noi.toFixed(1))}</td>
                  <td className="e"><span className="sv-pill s" style={r.g === null ? pill(null) : r.g >= 0 ? { background: "#E6F4EA", color: "#2F7D43" } : { background: "#FDECEA", color: "#B42318" }}>{r.g === null ? "—" : sgn(r.g)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {sList.length === 0 && <p className="sv-muted" style={{ margin: "18px 10px", fontSize: 14 }}>{t.sNone}</p>}
        </div>
        {sList.length > 10 && <button type="button" className="sv-more" onClick={() => setSAllOn(!sAllOn)}>{sAllOn ? t.sTopTxt : t.sAllTxt(iso(lang, String(sList.length)))}</button>}
      </section>
    )}
  </>, drawerEl);
}
