// Managers' sales screen (COO, owner, sector, area and branch managers). Layout, copy and logic ported from
// the owner's design (AreaView.dc.html); numbers come from GET /sales/overview, already limited to the user's scope.
import { useCallback, useEffect, useRef, useState } from "react";
import { LineKey, Me, Overview, salesOverview } from "../api";
import { Lang, T } from "../i18n";
import { day, headerDate, iso, throughDate } from "../admin/format";
import { salesText } from "./text";
import "../admin/admin.css";
import "./sales.css";

const ICONS = [
  "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z",
  "M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6",
  "M12 3l1.9 5.6 5.6 1.9-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z",
  "M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8",
  "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5",
];
const SPARK = "M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z";
const LINES: LineKey[] = ["total", "pushing", "must", "cosmetics"];
const UNIT: Record<LineKey, "egp" | "pcs"> = { total: "egp", pushing: "egp", must: "pcs", cosmetics: "egp" };
type Period = "month" | "quarter";

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join("").toUpperCase();
const band = (p: number) => (p >= 100 ? { c: "#2F7D43", bg: "#E6F4EA", k: 0 } : p >= 90 ? { c: "#8A5300", bg: "#FFF1D6", k: 1 } : { c: "#B42318", bg: "#FDECEA", k: 2 });
const pill = (p: number | null) => (p === null ? { background: "#ECEBF1", color: "#55555F" } : { background: band(p).bg, color: band(p).c });

type M = { sales: number; target: number; hasTarget: boolean; expected: number; pace: number; ach: number; rem: number; perDay: number; growth: number };

export default function ManagerView({ lang, setLang, user, onSignOut }:
  { lang: Lang; setLang: (l: Lang) => void; user: Me; onSignOut: () => void }) {
  const t = salesText(lang);
  const ar = lang === "ar";
  const [period, setPeriod] = useState<Period>("month");
  const [line, setLine] = useState<LineKey>("total");
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState(-1);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<number>();

  const load = useCallback(() => {
    setFailed(false);
    salesOverview(period).then(setData).catch(() => setFailed(true));
  }, [period]);
  useEffect(load, [load]);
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

  const shell = (body: React.ReactNode) => (
    <div className="adm" dir={ar ? "rtl" : "ltr"} lang={lang}>
      <div className="adm-wrap">
        <aside className="adm-side" aria-label={t.navLabel}>
          <div className="side-brand">
            <img src="/logo.png" alt={t.brand} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><b>{t.brand}</b><span className="side-muted">{t.workspace}</span></div>
          </div>
          <nav className="side-nav">
            {t.nav.map((label, i) => (
              <button key={i} type="button" className="hz" aria-current={i === 0 ? "page" : undefined} onClick={i === 0 ? undefined : () => showToast(t.soonToast)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[i]} /></svg>
                <span>{label}</span>{i > 0 && <small>{t.soon}</small>}
              </button>
            ))}
          </nav>
          <div style={{ flex: 1 }} />
          <div className="side-me">
            <span className="side-av" aria-hidden="true">{initials(user.name)}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><b>{user.name}</b><span className="side-muted">{roleName}</span></div>
          </div>
        </aside>
        <main className="adm-main sv">
          <header className="adm-head">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="date">{headerDate(lang, new Date())}</span>
              <h1>{greeting}</h1>
            </div>
            <div className="head-actions">
              <div role="group" aria-label={t.langL}>
                <button type="button" className={"seg-btn" + (!ar ? " on" : "")} aria-pressed={!ar} onClick={() => setLang("en")}>EN</button>
                <button type="button" className={"seg-btn" + (ar ? " on" : "")} aria-pressed={ar} onClick={() => setLang("ar")}>ع</button>
              </div>
              <button type="button" className="b-out" onClick={onSignOut}>{t.signOut}</button>
            </div>
          </header>
          {body}
        </main>
      </div>
      {toast && <div role="status" className="toast" style={{ transform: `translateX(${ar ? "50%" : "-50%"})` }}>{toast}</div>}
    </div>
  );

  if (failed) return shell(<section className="card sv-card" role="alert"><p className="sv-muted">{t.failed}</p><button type="button" className="b-out" style={{ alignSelf: "flex-start" }} onClick={load}>{t.retry}</button></section>);
  if (!data) return shell(<section className="card sv-card"><p className="sv-muted">{t.loading}</p></section>);
  if (!data.through || !data.period || !data.month) return shell(<section className="card sv-card"><p className="sv-muted">{t.noData}</p></section>);

  const P = data.period, MO = data.month, q = P.kind === "quarter";
  const rows = data.branches.filter((b) => b.lines);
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
  const scopeName = isBranch ? rows[0]?.name : user.role === "area_manager" ? rows[0]?.area : user.role === "sector_manager" ? rows[0]?.sector : T[lang].branches(rows.length);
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

  const seg = (on: boolean) => "seg-btn" + (on ? " on" : "");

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
            <span className="sv-eyebrow b">{isBranch ? t.monthGone : t.onPaceL}</span>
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

    {!isBranch && byPace.length > 0 && (
      <div className="row">
        <section className="card sv-card sv-attn">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="sv-eyebrow">{t.attnL}</span>
            <span className="sv-t17">{t.attnT}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {byPace.slice(0, 3).map((x) => (
              <div key={x.b.id} className="sv-worst">
                <span className="ini" aria-hidden="true">{x.b.name.replace(/^(ال|El-|Al-)/, "").charAt(0)}</span>
                <span className="nm"><b>{x.b.name}</b><span>{t.areaOf(x.b.area)}</span></span>
                <span className="sv-pill s" style={pill(x.m.pace)}>{pct(x.m.pace)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    )}
  </>);
}
