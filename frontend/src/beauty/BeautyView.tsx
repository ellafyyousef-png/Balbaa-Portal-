// Beauty screen (beauty manager, beauty supervisor; the admin opens it from "Beauty" in the side menu). Layout, copy
// and logic ported from the owner's design (Beauty.dc.html); numbers come from GET /beauty/overview, already limited
// to the user's scope. Advisors = the beauty sellers sheet.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { englishCopy } from "../translit";
import { LineKey, BeautyAdvisor, BeautyBranch, BeautyLine, BeautyOverview, Me, beautyOverview } from "../api";
import { Lang } from "../i18n";
import { day, headerDate, iso, throughDate } from "../admin/format";
import { beautyText } from "./text";
import { LoadingBody } from "../system/System";
import ManagerView from "../sales/ManagerView";
import ReportsView from "../admin/ReportsView";
import { reportsText } from "../admin/reportsText";
import UserSettings, { SettingsButton } from "../account/UserSettings";
import "../admin/admin.css";
import "../sales/sales.css";
import "./beauty.css";
import { Period, usePeriodData } from "../usePeriodData";

const ICONS = [
  "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z",
  "M12 3l1.9 5.6 5.6 1.9-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z",
  "M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6",
  "M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8",
  "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5",
];
const SPARK = "M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z";
const LINES: BeautyLine[] = ["cosmetics", "must", "tsf"];
const UNIT: Record<BeautyLine, "egp" | "pcs"> = { cosmetics: "egp", must: "pcs", tsf: "pcs" };
const GLOBAL = ["admin", "top_management", "owner", "cosmetics_manager"];
type Row = BeautyBranch & { lines: NonNullable<BeautyBranch["lines"]>; kpi: NonNullable<BeautyBranch["kpi"]> };

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join("").toUpperCase();
const band = (p: number) => (p >= 100 ? { c: "#2F7D43", bg: "#E6F4EA", k: 0 } : p >= 90 ? { c: "#8A5300", bg: "#FFF1D6", k: 1 } : { c: "#B42318", bg: "#FDECEA", k: 2 });
const pill = (p: number | null) => (p === null ? { background: "#ECEBF1", color: "#55555F" } : { background: band(p).bg, color: band(p).c });
const ROSE = { background: "#F7E7E5", color: "#8E3A33" };
const div = (a: number, b: number) => (b ? a / b : 0);

type M = { sales: number; target: number; hasTarget: boolean; pace: number; ach: number; rem: number; perDay: number; growth: number; adv: number; share: number };

/** The beauty screen's header and cards. `aside` is the side menu (own for beauty roles, the admin's for admins). */
export function BeautyBody({ lang, setLang, user, onSignOut, frame }: {
  lang: Lang; setLang: (l: Lang) => void; user: Me; onSignOut: () => void;
  frame: (main: React.ReactNode, overlay: React.ReactNode, toast: (m: string) => void) => React.ReactElement;
}) {
  const t = beautyText(lang);
  const ar = lang === "ar";
  const [period, setPeriod] = useState<Period>("month");
  const [line, setLine] = useState<BeautyLine>("cosmetics");
  const [chip, setChip] = useState(-1);
  const [hover, setHover] = useState(-1);
  const [dlg, setDlg] = useState(false);
  const [level, setLevel] = useState<"adv" | "br">("adv");
  const [pick, setPick] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("0");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const toast = useCallback((m: string) => { setToastMsg(m); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToastMsg(null), 2600); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const { data: rawData, failed, load, percent } = usePeriodData<BeautyOverview>(period, beautyOverview, "beauty");
  const data = useMemo(() => (lang === "en" && rawData ? englishCopy(rawData) : rawData), [lang, rawData]);
  const closeAll = () => { setDlg(false); setPick(null); };
  const open = (lv: "adv" | "br", p: string | null = null) => { setDlg(true); setLevel(lv); setPick(p); setSort("0"); };
  useEffect(() => {
    if (!dlg) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeAll(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dlg]);

  const fmt = (n: number) => iso(lang, Math.round(n).toLocaleString("en-US"));
  const fk = (n: number) => iso(lang, n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : Math.round(n).toLocaleString("en-US"));
  const pct = (p: number) => iso(lang, Math.round(p) + "%");
  const sgn = (g: number) => iso(lang, (g >= 0 ? "+" : "−") + Math.abs(g).toFixed(1) + "%");
  const arrow = ar ? "←" : "→";
  const h = new Date().getHours();
  const greeting = t.greet[h < 12 ? 0 : h < 17 ? 1 : 2] + (ar ? "، " : ", ") + user.name;

  const allRows = (data?.branches ?? []).filter((b): b is Row => !!b.lines && !!b.kpi);
  const chipOpts: { id: number; name: string }[] = [];
  if (GLOBAL.includes(user.role)) allRows.forEach((b) => { if (!chipOpts.some((o) => o.id === b.sector_id)) chipOpts.push({ id: b.sector_id, name: b.sector }); });
  const chips = chipOpts.length > 1 ? [t.allSectors, ...chipOpts.map((o) => o.name)] : [];

  const header = (
    <header className="adm-head">
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="date">{headerDate(lang, new Date())}</span>
        <h1>{greeting}</h1>
      </div>
      <div className="head-actions">
        {chips.length > 0 && (
          <div role="group" aria-label={t.scopeL}>
            {chips.map((label, i) => (
              <button key={i} type="button" className={"seg-btn" + (chip === i - 1 ? " on" : "")} aria-pressed={chip === i - 1} onClick={() => setChip(i - 1)}>{label}</button>
            ))}
          </div>
        )}
        <button type="button" className="sv-search" onClick={() => open("adv")}>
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
  const toastEl = toastMsg && <div role="status" className="toast" style={{ transform: `translateX(${ar ? "50%" : "-50%"})` }}>{toastMsg}</div>;

  if (failed) return frame(<>{header}<LoadingBody lang={lang} failed onRetry={load} /></>, toastEl, toast);
  if (!data) return frame(<>{header}<LoadingBody lang={lang} percent={percent} /></>, toastEl, toast);
  if (!data.through || !data.period) return frame(<>{header}<section className="card sv-card"><p className="sv-muted">{t.noData}</p></section></>, toastEl, toast);

  const P = data.period, isQ = P.kind === "quarter";
  const sel = chip >= 0 ? chipOpts[chip] : undefined;
  const rows = sel ? allRows.filter((b) => b.sector_id === sel.id) : allRows;
  const byId = new Map(allRows.map((b) => [b.row, b]));
  const calc = (bs: Row[], ln: BeautyLine): M => {
    let sales = 0, salesT = 0, target = 0, sN = 0, sL = 0, adv = 0, has = false;
    bs.forEach((b) => {
      const x = b.lines[ln];
      sales += x.sales; sN += x.month_sales; sL += x.last_same_days; adv += x.advisors;
      if (x.target !== null) { has = true; target += x.target; salesT += x.sales; }
    });
    const expected = target * P.elapsed / P.days, rem = Math.max(0, target - salesT), left = P.days - P.elapsed;
    return { sales, target, hasTarget: has, pace: div(salesT, expected) * 100, ach: div(salesT, target) * 100, rem, perDay: left > 0 ? rem / left : 0,
      growth: sL ? (sN / sL - 1) * 100 : 0, adv, share: div(adv, sales) * 100 };
  };
  const kpiOf = (bs: Row[]) => {
    const s = { inv: 0, items: 0, ksales: 0, a_inv: 0, a_items: 0, a_ksales: 0 };
    bs.forEach((b) => (Object.keys(s) as (keyof typeof s)[]).forEach((k) => { s[k] += b.kpi[k]; }));
    return { br: [div(s.ksales, s.inv), div(s.items, s.inv), div(s.ksales, s.items)], adv: [div(s.a_ksales, s.a_inv), div(s.a_items, s.a_inv), div(s.a_ksales, s.a_items)] };
  };
  const M = calc(rows, line), unit = t.units[UNIT[line]];
  const allM = LINES.map((ln) => ({ ln, m: calc(rows, ln) }));
  const withT = allM.filter((x) => x.m.hasTarget);
  const weakest = withT.slice().sort((a, b) => a.m.pace - b.m.pace)[0];
  const per = rows.map((b) => ({ b, m: calc([b], line) }));
  const perT = per.filter((x) => x.m.hasTarget);
  const onPace = perT.filter((x) => x.m.pace >= 100).length;
  const K = kpiOf(rows);
  const kf = (j: number, v: number) => (j === 1 ? iso(lang, v.toFixed(1)) : fmt(v));
  const kpis = [0, 1, 2].map((j) => {
    const has = K.adv[j] > 0 && K.br[j] > 0, d = has ? (K.adv[j] / K.br[j] - 1) * 100 : 0;
    return { name: t.kpiN[j][0], hint: t.kpiN[j][1], adv: has ? kf(j, K.adv[j]) : "—", br: K.br[j] ? kf(j, K.br[j]) : "—", has, d,
      pill: !has ? pill(null) : d >= 0 ? { background: "#E6F4EA", color: "#2F7D43" } : d > -5 ? { background: "#FFF1D6", color: "#8A5300" } : { background: "#FDECEA", color: "#B42318" } };
  });
  const weakK = kpis.filter((k) => k.has && k.d < 0).map((k) => k.name);
  let issues = 0;
  if (M.hasTarget && M.pace < 100) issues++;
  if (weakest && weakest.m.pace < 100 && weakest.ln !== line) issues++;
  if (weakK.length) issues++;
  const g = iso(lang, Math.abs(M.growth).toFixed(1) + "%");
  const summary = (M.hasTarget ? t.sum(t.lines[line], pct(M.pace), pct(M.share), g, M.growth >= 0) : t.sumNoTarget(t.lines[line], pct(M.share), g, M.growth >= 0))
    + (weakK.length ? t.sumKpi(weakK.join(ar ? " و" : " and ")) : "");
  const st0 = band(M.pace);
  const expW = (P.elapsed / P.days * 100) + "%";
  const scopeName = sel ? t.sectorName(sel.name) : user.role === "supervisor" ? t.areaName(rows[0]?.area ?? "") : t.allBranches(iso(lang, String(rows.length)));
  const loc = ar ? "ar-EG" : "en-GB";
  const pname = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(loc, { ...o, numberingSystem: "latn" } as Intl.DateTimeFormatOptions);
  const periodName = isQ ? (ar ? "الربع " + ["الأول", "الثاني", "الثالث", "الرابع"][Number(P.key.slice(-1)) - 1] + " " + iso(lang, P.key.slice(0, 4)) : "Q" + P.key.slice(-1) + " " + P.key.slice(0, 4))
    : pname(day(P.start), { month: "long" });

  // chart, stacked by advisors: the whole scope's daily series (a sector chip shows the shares, not a new series)
  const scale = allRows.length && rows.length !== allRows.length ? div(M.sales, calc(allRows, line).sales) : 1;
  const byDate = new Map((data.daily ?? []).map((d) => [d.date, { v: d[line] * scale, a: d["a_" + line] * scale }]));
  const days: { v: number; a: number; past: boolean; date: Date }[] = [];
  for (let i = 0; i < P.days; i++) {
    const d = day(P.start); d.setDate(d.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const past = i < P.elapsed, x = byDate.get(key);
    days.push({ v: past ? x?.v ?? 0 : M.perDay, a: past ? x?.a ?? 0 : 0, past, date: d });
  }
  const dShort = (d: Date) => pname(d, { day: "numeric", month: "short" });
  const dLong = (d: Date) => pname(d, { weekday: "short", day: "numeric", month: "short" });
  const groups = !isQ ? days.map((d, i) => ({ v: d.v, a: d.a, past: d.past, lbl: dShort(d.date), when: dLong(d.date), show: i % 7 === 0 }))
    : Array.from({ length: Math.ceil(P.days / 7) }, (_, k) => {
      const part = days.slice(k * 7, k * 7 + 7);
      return { v: part.reduce((s, d) => s + d.v, 0), a: part.reduce((s, d) => s + d.a, 0), past: part.some((d) => d.past), lbl: dShort(part[0].date),
        when: dShort(part[0].date) + " – " + dShort(part[part.length - 1].date), show: k % 2 === 0 };
    });
  const avg = isQ ? M.target / P.days * 7 : M.target / P.days;
  const top = Math.max(avg, ...groups.map((x) => x.v)) * 1.12 || 1;
  const rough = top / 4, mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const stepN = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= rough) || rough;
  const ymax = stepN * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => ({ lbl: fk(stepN * i), pos: i * 25 + "%" }));
  const shift = ar ? "50%" : "-50%";

  // advisors in scope
  const inScope = new Set(rows.map((b) => b.row));
  const advKey = (a: BeautyAdvisor) => a.code + "|" + a.row;
  const advList = data.advisors.filter((a) => inScope.has(a.row)).map((a) => {
    const b = byId.get(a.row)!, bs = b.lines[line].sales, bAvt = div(b.kpi.ksales, b.kpi.inv), aAvt = div(a.ksales, a.inv);
    return { a, b, sales: a.lines[line], share: div(a.lines[line], bs) * 100, avtGap: bAvt && aAvt ? (aAvt / bAvt - 1) * 100 : 0 };
  });
  const topAdv = advList.slice().sort((x, y) => y.sales - x.sales).slice(0, 5);

  // drawer
  const qq = q.trim().toLowerCase();
  const hit = (...s: string[]) => !qq || s.some((x) => x.toLowerCase().includes(qq));
  const ranked = level === "adv"
    ? advList.filter((x) => hit(x.a.name, x.b.name)).sort(sort === "1" ? (x, y) => y.share - x.share : sort === "2" ? (x, y) => x.avtGap - y.avtGap : (x, y) => y.sales - x.sales)
      .map((x) => ({ id: advKey(x.a), name: x.a.name, sub: t.advSub(x.b.name, x.b.area), sales: fmt(x.sales) + " " + unit, note: "AVT " + sgn(x.avtGap), tag: pct(x.share), pill: ROSE }))
    : per.filter((x) => hit(x.b.name, x.b.area)).sort(sort === "1" ? (x, y) => y.m.sales - x.m.sales : sort === "2" ? (x, y) => x.m.share - y.m.share : (x, y) => (x.m.hasTarget ? x.m.pace : 1e9) - (y.m.hasTarget ? y.m.pace : 1e9))
      .map((x) => ({ id: x.b.row, name: x.b.name, sub: t.brSub(x.b.area), sales: fmt(x.m.sales) + " " + unit, note: t.detAdvShare + " " + pct(x.m.share),
        tag: x.m.hasTarget ? pct(x.m.pace) : t.noTarget, pill: pill(x.m.hasTarget ? x.m.pace : null) }));
  const pw = t.periodWords[isQ ? 1 : 0];

  let detail: React.ReactNode = null;
  if (dlg && pick !== null) {
    const advP = level === "adv" ? data.advisors.find((a) => advKey(a) === pick) : undefined;
    const b = advP ? byId.get(advP.row) : byId.get(pick ?? "");
    if (b) {
      const k = kpiOf([b]);
      const advK = advP ? [div(advP.ksales, advP.inv), div(advP.items, advP.inv), div(advP.ksales, advP.items)] : k.adv;
      const dk = [0, 1, 2].map((j) => {
        const has = advK[j] > 0 && k.br[j] > 0, d = has ? (advK[j] / k.br[j] - 1) * 100 : 0;
        return { name: t.kpiN[j][0], adv: has ? kf(j, advK[j]) : "—", vs: t.vsBranch(k.br[j] ? kf(j, k.br[j]) : "—"), diff: has ? sgn(d) : "—",
          pill: !has ? pill(null) : d >= 0 ? { background: "#E6F4EA", color: "#2F7D43" } : { background: "#FDECEA", color: "#B42318" } };
      });
      const bm = calc([b], line);
      const head = advP
        ? { name: advP.name, sub: t.advSub(b.name, b.area), aL: t.detShare, a: pct(div(advP.lines[line], bm.sales) * 100), aC: "#8E3A33", bL: t.detSales, b: fmt(advP.lines[line]) }
        : { name: b.name, sub: t.brSub(b.area), aL: t.detPace, a: bm.hasTarget ? pct(bm.pace) : "—", aC: bm.hasTarget ? band(bm.pace).c : "#16161A", bL: t.detAdvShare, b: pct(bm.share) };
      detail = <>
        <div className="sv-dhead row-h">
          <button type="button" className="sv-back" onClick={() => setPick(null)}><span aria-hidden="true">{ar ? "→" : "←"}</span>{t.back}</button>
          <button type="button" className="sv-x-btn" aria-label={t.close} onClick={closeAll}>×</button>
        </div>
        <div className="sv-dbody det">
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span className="sv-dname">{head.name}</span><span className="sv-muted" style={{ fontSize: 13 }}>{head.sub}</span></div>
          <div className="sv-dstats">
            <div><span>{head.aL}</span><b style={{ color: head.aC }}>{head.a}</b></div>
            <div><span>{head.bL}</span><b>{head.b}</b></div>
          </div>
          {LINES.map((ln) => {
            const x = calc([b], ln), u = t.units[UNIT[ln]];
            if (advP) {
              const s = div(advP.lines[ln], x.sales) * 100;
              return (
                <div key={ln} className="sv-dline">
                  <div className="sv-between" style={{ alignItems: "center", flexWrap: "nowrap" }}><span style={{ fontSize: 14, fontWeight: 500 }}>{t.lines[ln]}</span><span className="sv-pill s" style={ROSE}>{pct(s)}</span></div>
                  <span className="tr"><span style={{ width: Math.min(100, s) + "%", background: "#B64B43" }} /></span>
                  <div className="g2"><span>{t.advSold}<b>{fmt(advP.lines[ln]) + " " + u}</b></span><span>{t.branchTotal}<b>{fmt(x.sales) + " " + u}</b></span></div>
                </div>
              );
            }
            return (
              <div key={ln} className="sv-dline">
                <div className="sv-between" style={{ alignItems: "center", flexWrap: "nowrap" }}><span style={{ fontSize: 14, fontWeight: 500 }}>{t.lines[ln]}</span>
                  <span className="sv-pill s" style={pill(x.hasTarget ? x.pace : null)}>{x.hasTarget ? pct(x.pace) : t.noTarget}</span></div>
                <span className="tr"><span style={{ width: Math.min(100, x.ach) + "%", background: ln === line ? "#16161A" : "#B9B8C4" }} /></span>
                <div className="g2"><span>{t.sold}<b>{fmt(x.sales) + " " + u}</b></span><span>{t.target}<b>{x.hasTarget ? fmt(x.target) + " " + u : "—"}</b></span></div>
              </div>
            );
          })}
          <span className="sv-eyebrow">{t.kpiL}</span>
          {dk.map((x) => (
            <div key={x.name} className="bt-dkpi"><span style={{ flex: 1 }}>{x.name}</span><span>{x.adv}</span><span className="sv-muted">{x.vs}</span><span className="sv-pill s" style={{ minWidth: 56, textAlign: "center", ...x.pill }}>{x.diff}</span></div>
          ))}
        </div>
      </>;
    }
  }
  const drawerEl = dlg && (
    <div className="sv-dlg">
      <button type="button" className="sv-scrim" aria-label={t.close} onClick={closeAll} />
      <div role="dialog" aria-modal="true" aria-label={level === "adv" ? t.drawerAdv : t.drawerBr} className="sv-drawer">
        {detail ?? <>
          <div className="sv-dhead">
            <div className="sv-between" style={{ flexWrap: "nowrap" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span className="sv-dt">{level === "adv" ? t.drawerAdv : t.drawerBr}</span>
                <span className="sv-muted" style={{ fontSize: 13 }}>{t.lines[line] + " · " + pw + " · " + scopeName}</span>
              </div>
              <button type="button" className="sv-x-btn" aria-label={t.close} onClick={closeAll}>×</button>
            </div>
            <div role="group" aria-label={t.levelL} className="sv-light bt-level">
              {(["adv", "br"] as const).map((v, i) => (
                <button key={v} type="button" className={"seg-btn" + (level === v ? " on" : "")} aria-pressed={level === v} onClick={() => { setLevel(v); setSort("0"); setPick(null); }}>{t.levels[i]}</button>
              ))}
            </div>
            <label className="sv-field">{t.searchL}<input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} autoFocus /></label>
            <label className="sv-inline">{t.sortL}
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                {(level === "adv" ? t.sortAdv : t.sortBr).map((label, i) => <option key={i} value={String(i)}>{label}</option>)}
              </select>
            </label>
          </div>
          <div className="sv-dbody">
            {ranked.length === 0 && <p className="sv-muted" style={{ margin: "24px 10px", fontSize: 14 }}>{level === "adv" && advList.length === 0 ? t.noAdvisors : t.none}</p>}
            {ranked.map((r, i) => (
              <button key={r.id} type="button" className="sv-rank" onClick={() => setPick(r.id)}>
                <span className="r">{iso(lang, String(i + 1))}</span>
                <span className="nm"><b>{r.name}</b><span>{r.sub}</span></span>
                <span className="v"><span>{r.sales}</span><small>{r.note}</small></span>
                <span className="sv-pill s" style={{ minWidth: 54, textAlign: "center", ...r.pill }}>{r.tag}</span>
              </button>
            ))}
          </div>
        </>}
      </div>
    </div>
  );

  const seg = (on: boolean) => "seg-btn" + (on ? " on" : "");
  const main = <>
    {header}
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
        <h2>{t.heads[Math.min(3, issues)]}</h2>
        <p>{summary}</p>
      </section>

      <section className="card sv-card sv-target">
        <div className="sv-between">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow">{isQ ? t.tgtQuarter : t.tgtMonth}</span>
            <span className="sv-t19">{t.lines[line] + " · " + periodName}</span>
          </div>
          <span className="sv-pill" style={M.hasTarget ? { background: st0.bg, color: st0.c } : pill(null)}>{M.hasTarget ? t.status[st0.k] : t.noTarget}</span>
        </div>
        <div className="sv-ach"><span className="n">{M.hasTarget ? iso(lang, String(Math.round(M.ach))) : "—"}</span><span className="p">%</span><span className="o">{t.ofTarget}</span></div>
        <div className="sv-track"><div style={{ width: Math.min(100, M.ach) + "%" }} /><span title={t.expected} style={{ insetInlineStart: expW }} /></div>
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
            <span className="sv-t19">{(isQ ? t.weekly : t.daily) + " · " + t.lines[line]}</span>
          </div>
          <div role="group" aria-label={t.periodL} className="sv-light">
            {(["month", "quarter"] as Period[]).map((v, i) => (
              <button key={v} type="button" className={seg(period === v)} aria-pressed={period === v} onClick={() => { setPeriod(v); setHover(-1); }}>{t.periods[i]}</button>
            ))}
          </div>
        </div>
        <div className="sv-big">
          <span className="n">{fmt(M.sales)}</span><span className="u">{unit}</span>
          <span style={{ fontSize: 13 }}><b style={{ fontWeight: 600, color: M.growth >= 0 ? "#2F7D43" : "#B42318" }}>{sgn(M.growth)}</b> <span className="sv-muted">{t.vsLast}</span></span>
        </div>
        <div className="sv-chart">
          <div className="sv-y">{ticks.map((k) => <span key={k.pos} style={{ bottom: k.pos }}>{k.lbl}</span>)}</div>
          <div className="sv-plot" onMouseLeave={() => setHover(-1)}>
            {ticks.map((k) => <span key={k.pos} aria-hidden="true" className="sv-grid" style={{ bottom: k.pos }} />)}
            {M.hasTarget && <span aria-hidden="true" className="sv-avg" style={{ bottom: (avg / ymax * 100) + "%" }} />}
            <div className="sv-bars" style={{ gap: isQ ? 10 : 5 }}>
              {groups.map((x, i) => {
                const hh = Math.max(1.5, x.v / ymax * 100) + "%";
                return (
                  <div key={i} onMouseEnter={() => setHover(i)}>
                    <div className="bar bt-stack" style={{ height: hh }}>
                      <span className={x.past ? "rest" : "need"} />
                      <span className="adv" style={{ height: (x.past && x.v ? Math.min(100, x.a / x.v * 100) : 0) + "%" }} />
                    </div>
                    {hover === i && (
                      <div role="status" className="sv-tip" style={{ bottom: `calc(${hh} + 10px)`, transform: `translateX(${shift})` }}>
                        <span>{(x.past ? "" : t.needed + " · ") + x.when}</span><b>{fmt(x.v) + " " + unit}</b>
                        {x.past && <span className="bt-tip-adv">{t.advPart(fmt(x.a) + " · " + pct(div(x.a, x.v) * 100))}</span>}
                      </div>
                    )}
                    <span className="sv-x" style={{ transform: `translateX(${shift})`, visibility: x.show ? "visible" : "hidden" }}>{x.lbl}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="sv-legend">
          <span><i style={{ background: "#B64B43" }} />{t.byAdvisors}</span>
          <span><i style={{ background: "#E7B4AE" }} />{t.byRest}</span>
          <span><i className="need" />{t.needed}</span>
          {M.hasTarget && <span><i className="avg" />{isQ ? t.avgWeek : t.avgDay}</span>}
        </div>
      </section>

      <div className="sv-side">
        <div className="row">
          <section className="sv-gauge">
            <div className="sv-between" style={{ alignSelf: "stretch", alignItems: "center", flexWrap: "nowrap" }}>
              <span className="sv-eyebrow b">{t.onPaceL}</span>
              <button type="button" className="sv-go" aria-label={t.viewBranches} onClick={() => open("br")}><span aria-hidden="true">{arrow}</span></button>
            </div>
            <div className="g">
              <svg width="150" height="84" viewBox="0 0 150 84" aria-hidden="true">
                <path d="M12 78 A63 63 0 0 1 138 78" fill="none" stroke="#FFFFFF" strokeOpacity=".7" strokeWidth="10" strokeLinecap="round" pathLength={100} />
                <path d="M12 78 A63 63 0 0 1 138 78" fill="none" stroke="#2F7D43" strokeWidth="10" strokeLinecap="round" pathLength={100} strokeDasharray={(perT.length ? onPace / perT.length * 100 : 0) + " 100"} />
              </svg>
              <span>{iso(lang, String(onPace))}</span>
            </div>
            <span className="s">{t.onPaceSub(iso(lang, String(perT.length)))}</span>
          </section>
          <section className="sv-growth">
            <div className="c"><span className="n">{pct(M.share)}</span><span className="s">{t.shareSub(t.lines[line])}</span></div>
            <div className="sv-between" style={{ alignItems: "center", flexWrap: "nowrap" }}>
              <span className="sv-eyebrow r">{t.shareL}</span>
              <button type="button" className="sv-go" aria-label={t.viewAdvisors} onClick={() => open("adv")}><span aria-hidden="true">{arrow}</span></button>
            </div>
          </section>
        </div>

        <section className="card sv-card sv-lines">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow">{t.linesL}</span>
            <span className="sv-t17">{t.linesT}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {allM.map((x) => {
              const on = x.ln === line, u = t.units[UNIT[x.ln]];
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
      <section className="card sv-card bt-kpi">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="sv-eyebrow">{t.kpiL}</span>
          <span className="sv-t17">{t.kpiT}</span>
        </div>
        {kpis.map((k) => (
          <div key={k.name} className="bt-krow">
            <span className="nm"><b>{k.name}</b><span>{k.hint}</span></span>
            <span className="v">{t.advisorsW}<b>{k.adv}</b></span>
            <span className="v">{t.branchesW}<b>{k.br}</b></span>
            <span className="sv-pill s" style={{ minWidth: 60, textAlign: "center", ...k.pill }}>{k.has ? sgn(k.d) : "—"}</span>
          </div>
        ))}
      </section>
      <section className="card sv-card bt-top">
        <div className="sv-between bt-top-h">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow">{t.topL}</span>
            <span className="sv-t17">{t.topT}</span>
          </div>
          <button type="button" className="b-primary b-dark bt-all" onClick={() => open("adv")}>{t.viewAllAdv}<span aria-hidden="true">{arrow}</span></button>
        </div>
        {topAdv.length === 0 && <p className="sv-muted" style={{ margin: "8px 10px", fontSize: 14 }}>{t.noAdvisors}</p>}
        {topAdv.map((x, i) => (
          <button key={advKey(x.a)} type="button" className="bt-adv" onClick={() => open("adv", advKey(x.a))}>
            <span className="r">{iso(lang, String(i + 1))}</span>
            <span className="ini" aria-hidden="true">{x.a.name.replace(/^(د\.|Dr\.)\s*/, "").charAt(0)}</span>
            <span className="nm"><b>{x.a.name}</b><span>{x.b.name}</span></span>
            <span className="v"><span>{fmt(x.sales) + " " + unit}</span><small>{t.ofBranch(pct(x.share))}</small></span>
          </button>
        ))}
      </section>
    </div>
  </>;
  return frame(main, <>{toastEl}{drawerEl}</>, toast);
}

// Side menu targets, as in the design (Beauty.dc.html): Overview opens the sales overview limited to the beauty
// lines (the supervisor's is their own scope), Branches opens its branch list, Reports the reports library.
// Stock is still to come.
const OVERVIEW = 0, BEAUTY = 1, BRANCHES = 2, REPORTS = 4, SETTINGS = -1; // Settings: own page, under the menu
const LIVE = (i: number) => i !== 3;
// The beauty lines the server sends these roles (GET /sales/overview).
const BEAUTY_LINES: LineKey[] = ["cosmetics", "must"];

/** The beauty roles' own screen: side menu from the design plus BeautyBody, the sales overview or Reports. */
export default function BeautyView({ lang, setLang, user, onSignOut }: { lang: Lang; setLang: (l: Lang) => void; user: Me; onSignOut: () => void }) {
  const t = beautyText(lang);
  const ar = lang === "ar";
  const roleName = t.roleNames[user.role] ?? user.role;
  const [nav, setNav] = useState(BEAUTY);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const ownToast = useCallback((m: string) => { setToastMsg(m); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToastMsg(null), 2600); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const ownToastEl = toastMsg && <div role="status" className="toast" style={{ transform: `translateX(${ar ? "50%" : "-50%"})` }}>{toastMsg}</div>;

  const shell = (main: React.ReactNode, overlay: React.ReactNode, toast: (m: string) => void) => (
    <div className="adm" dir={ar ? "rtl" : "ltr"} lang={lang}>
      <div className="adm-wrap">
        <aside className="adm-side" aria-label={t.navLabel}>
          <div className="side-brand">
            <img src="/logo.png" alt={t.brand} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><b>{t.brand}</b><span className="side-muted">{t.workspace}</span></div>
          </div>
          <nav className="side-nav">
            {t.nav.map((label, i) => (
              <button key={i} type="button" className="hz" aria-current={i === nav ? "page" : undefined} onClick={LIVE(i) ? () => setNav(i) : () => toast(t.soonToast)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[i]} /></svg>
                <span>{label}</span>{!LIVE(i) && <small>{t.soon}</small>}
              </button>
            ))}
          </nav>
          <div style={{ flex: 1 }} />
          <SettingsButton lang={lang} on={nav === SETTINGS} onClick={() => setNav(SETTINGS)} />
          <div className="side-me">
            <span className="side-av" aria-hidden="true">{initials(user.name)}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><b>{user.name}</b><span className="side-muted">{roleName}</span></div>
          </div>
        </aside>
        <main className={"adm-main" + (nav === REPORTS ? "" : " sv")}>{main}</main>
      </div>
      {overlay}
    </div>
  );

  if (nav === OVERVIEW || nav === BRANCHES) return (
    <ManagerView key={nav} lang={lang} setLang={setLang} user={user} onSignOut={onSignOut} list={nav === BRANCHES}
      onListClose={() => setNav(OVERVIEW)} frame={(main, overlay) => shell(main, <>{overlay}{ownToastEl}</>, ownToast)} />
  );
  if (nav === SETTINGS) return shell(<UserSettings lang={lang} setLang={setLang} user={user} roleName={roleName} onSignOut={onSignOut} toast={ownToast} />, ownToastEl, ownToast);
  if (nav === REPORTS) return shell(<>
    <header className="adm-head">
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="date">{headerDate(lang, new Date())}</span>
        <h1>{reportsText(lang).title}</h1>
      </div>
      <div className="head-actions">
        <div role="group" aria-label={t.langL}>
          <button type="button" className={"seg-btn" + (!ar ? " on" : "")} aria-pressed={!ar} onClick={() => setLang("en")}>EN</button>
          <button type="button" className={"seg-btn" + (ar ? " on" : "")} aria-pressed={ar} onClick={() => setLang("ar")}>ع</button>
        </div>
        <button type="button" className="b-out" onClick={onSignOut}>{t.signOut}</button>
      </div>
    </header>
    <ReportsView lang={lang} toast={ownToast} lines={BEAUTY_LINES} />
  </>, ownToastEl, ownToast);
  return <BeautyBody lang={lang} setLang={setLang} user={user} onSignOut={onSignOut} frame={shell} />;
}
