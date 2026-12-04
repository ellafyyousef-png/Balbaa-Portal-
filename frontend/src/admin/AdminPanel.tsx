import { useCallback, useEffect, useRef, useState } from "react";
import { DaysResult, getDeadline, ImportRow, Me, passwordRequests, uploadDays, uploadHistory } from "../api";
import { Lang } from "../i18n";
import { clock, day, headerDate, throughDate, todayIso } from "./format";
import { adminText } from "./text";
import UploadsTab from "./UploadsTab";
import UsersTab from "./UsersTab";
import BranchesTab from "./BranchesTab";
import TargetsTab from "./TargetsTab";
import OverviewTab from "./OverviewTab";
import SettingsView from "./SettingsView";
import { BeautyBody } from "../beauty/BeautyView";
import ManagerView from "../sales/ManagerView";
import ReportsView from "./ReportsView";
import { reportsText } from "./reportsText";
import { prefetchReports } from "./reportsCache";
import { dropShared } from "../usePeriodData";
import { uploads, useUploads } from "./uploadStore";
import { settingsText } from "./settingsText";
import "./admin.css";

// Sidebar icons, from the design's ICONS array (Overview, Branches, Beauty, Stock, Reports, Admin panel, Settings).
const ICONS = [
  "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z",
  "M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6",
  "M12 3l1.9 5.6 5.6 1.9-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z",
  "M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8",
  "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5",
  "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4",
];
const ADMIN_NAV = 5;
const SETTINGS_NAV = 6;
const REPORTS_NAV = 4;
const BEAUTY_NAV = 2; // opens the beauty screen inside the admin frame
// Overview (0) and Branches (1) open the sales dashboard for all branches inside the admin frame; Branches opens its branch list.
const LIVE_NAV = (i: number) => i >= ADMIN_NAV || i <= BEAUTY_NAV || i === REPORTS_NAV;
const TAB_KEYS = ["overview", "uploads", "users", "branches", "targets"] as const;
type Tab = (typeof TAB_KEYS)[number];
// Shield icon from the design's Overview "data health" card, reused for the coming-soon tabs.
const SHIELD = "M12 2l8 4v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6z";

export type UploadData = {
  history: ImportRow[] | null;
  days: DaysResult | null;
  loading: boolean;
  failed: boolean;
};

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join("").toUpperCase();

export default function AdminPanel({ lang, setLang, user, onSignOut }:
  { lang: Lang; setLang: (l: Lang) => void; user: Me; onSignOut: () => void }) {
  const t = adminText(lang);
  const ar = lang === "ar";
  const [tab, setTab] = useState<Tab>("overview");
  const [nav, setNav] = useState(ADMIN_NAV);
  const settings = nav === SETTINGS_NAV;
  const reports = nav === REPORTS_NAV;
  const [data, setData] = useState<UploadData>({ history: null, days: null, loading: true, failed: false });
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);
  const [deadline, setDeadline] = useState(12);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number>();

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // The calendar ends at the newest day in the imported files, or today if nothing is loaded.
  const refreshedOnce = useRef(false);
  const refresh = useCallback(async () => {
    setData((d) => ({ ...d, loading: true, failed: false }));
    try {
      getDeadline().then((d) => setDeadline(d.hour), () => undefined);
      const history = await uploadHistory();
      const end = history.filter((r) => r.status !== "undone").map((r) => r.date_to).filter((x): x is string => !!x).sort().pop();
      const days = await uploadDays(end);
      setData({ history, days, loading: false, failed: false });
      setRefreshedAt(new Date());
      if (refreshedOnce.current) dropShared(); // later refreshes: the data may have changed, so fetch it again
      refreshedOnce.current = true;
      prefetchReports().catch(() => undefined);
    } catch {
      setData((d) => ({ ...d, loading: false, failed: true }));
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  // Forgot-password requests waiting for an admin: a number on the Users tab, checked every minute.
  const [pwReqs, setPwReqs] = useState(0);
  useEffect(() => {
    const get = () => { if (document.visibilityState === "visible") passwordRequests().then((r) => setPwReqs(r.length), () => undefined); };
    get();
    const id = window.setInterval(get, 60000);
    return () => window.clearInterval(id);
  }, []);
  // An import can finish while the admin is on another tab or screen: refresh, say so, and mark the menu item.
  const { unseen, up } = useUploads();
  useEffect(() => {
    uploads.onImported((k) => { refresh(); showToast(t.importedD(t.kinds[k])); });
    return () => uploads.onImported(null);
  }, [refresh, showToast, t]);
  const busy = up.stage === "reading" || (up.stage === "preview" && up.importing);

  const today = todayIso();
  const todayIn = data.days ? data.days.days.some((d) => d.date === today && d.branches_loaded > 0) : null;
  // A missing file for today only counts as an issue after the deadline hour (Settings).
  const late = todayIn === false && new Date().getHours() >= deadline;
  const newest = data.history?.filter((r) => r.status !== "undone").map((r) => r.date_to).filter((x): x is string => !!x).sort().pop();

  return (
    <div className="adm" dir={ar ? "rtl" : "ltr"} lang={lang}>
      <div className="adm-wrap">
        <aside className="adm-side" aria-label={t.navLabel}>
          <div className="side-brand">
            <img src="/logo.png" alt={t.brand} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <b>{t.brand}</b>
              <span className="side-muted">{t.workspace}</span>
            </div>
          </div>
          <nav className="side-nav">
            {t.nav.map((label, i) => (
              <div key={i} style={{ position: "relative" }}>
                {i === ADMIN_NAV && <p className="side-sep">{t.manage}</p>}
                <button type="button" className={"hz" + (i === ADMIN_NAV && (unseen || busy) ? (unseen ? " nav-new" : " nav-busy") : "")} aria-current={i === nav ? "page" : undefined}
                  onClick={LIVE_NAV(i) ? () => setNav(i) : () => showToast(t.soonToast)}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[i]} /></svg>
                  <span>{label}</span>
                  {!LIVE_NAV(i) && <small>{t.soon}</small>}
                  {i === ADMIN_NAV && unseen && <i className="nav-dot" aria-label={t.importedT} />}
                </button>
              </div>
            ))}
          </nav>
          <div style={{ flex: 1 }} />
          <div className="side-card">
            <b><i className={newest ? "" : "off"} aria-hidden="true" />{newest ? t.through(throughDate(lang, day(newest))) : data.history ? t.noData : t.loading}</b>
            {refreshedAt && <span>{t.refreshed(clock(lang, refreshedAt))}</span>}
          </div>
          <div className="side-me">
            <span className="side-av" aria-hidden="true">{initials(user.name)}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <b>{user.name}</b>
              <span className="side-muted">{t.meRole}</span>
            </div>
          </div>
        </aside>

        {nav === 0 || nav === 1 ? (
          <main className="adm-main sv">
            <ManagerView key={nav} lang={lang} setLang={setLang} user={user} onSignOut={onSignOut} list={nav === 1}
              onListClose={() => setNav(0)} frame={(main, overlay) => <>{main}{overlay}</>} />
          </main>
        ) : nav === BEAUTY_NAV ? (
          <main className="adm-main sv">
            <BeautyBody lang={lang} setLang={setLang} user={user} onSignOut={onSignOut} frame={(main, overlay) => <>{main}{overlay}</>} />
          </main>
        ) : (
        <main className="adm-main">
          <header className="adm-head">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="date">{headerDate(lang, new Date())}</span>
              <h1>{settings ? settingsText(lang).title : reports ? reportsText(lang).title : t.title}</h1>
            </div>
            <div className="head-actions">
              <div role="group" aria-label={t.langL}>
                <button type="button" className={"seg-btn" + (!ar ? " on" : "")} aria-pressed={!ar} onClick={() => setLang("en")}>EN</button>
                <button type="button" className={"seg-btn" + (ar ? " on" : "")} aria-pressed={ar} onClick={() => setLang("ar")}>ع</button>
              </div>
              <button type="button" className="b-refresh b-dark" onClick={refresh} disabled={data.loading}>
                {data.loading ? <span className="spin" aria-hidden="true" /> : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5" /></svg>
                )}
                <span>{data.loading ? t.refreshing : t.refresh}</span>
              </button>
              <button type="button" className="b-out" onClick={onSignOut}>{t.signOut}</button>
            </div>
          </header>

          {settings ? <SettingsView lang={lang} toast={showToast} onDeadline={setDeadline} /> : reports ? <ReportsView lang={lang} toast={showToast} /> : <>
          <div role="tablist" aria-label={t.tabsL} className="tabs">
            {t.tabs.map((label, i) => {
              const k = TAB_KEYS[i];
              const n = k === "uploads" && late ? 1 : k === "users" ? pwReqs : 0;
              return (
                <button key={k} type="button" role="tab" aria-selected={tab === k} className={"seg-btn" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>
                  {label}
                  {n > 0 && <span className="tab-n">{n}</span>}
                </button>
              );
            })}
          </div>

          {tab === "uploads" ? (
            <UploadsTab lang={lang} data={data} todayIn={todayIn} late={late} deadline={deadline} onChanged={refresh} toast={showToast} />
          ) : tab === "overview" ? (
            <OverviewTab lang={lang} data={data} todayIn={todayIn} late={late} deadline={deadline} refreshedAt={refreshedAt} goTo={setTab} />
          ) : tab === "targets" ? (
            <TargetsTab lang={lang} />
          ) : tab === "branches" ? (
            <BranchesTab lang={lang} toast={showToast} />
          ) : tab === "users" ? (
            <UsersTab lang={lang} user={user} toast={showToast} onRequests={setPwReqs} />
          ) : (
            <section className="card soon" role="tabpanel">
              <span className="soon-ic" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={SHIELD} /></svg>
              </span>
              <span className="soon-t">{t.tabs[TAB_KEYS.indexOf(tab)]}<span className="soon-pill">{t.soon}</span></span>
              <span className="up-d">{t.soonToast}</span>
            </section>
          )}
          </>}
        </main>
        )}
      </div>
      {toast && (
        <div role="status" className="toast" style={{ transform: `translateX(${ar ? "50%" : "-50%"})` }}>{toast}</div>
      )}
    </div>
  );
}
