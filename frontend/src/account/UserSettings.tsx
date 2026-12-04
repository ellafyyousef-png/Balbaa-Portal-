import { FormEvent, useState } from "react";
import { ApiError, Me, changeOwnPassword, viewingAs } from "../api";
import { Lang } from "../i18n";
import { headerDate } from "../admin/format";
import { GEAR, accountText } from "./text";
import "../admin/admin.css";
import "../admin/users.css";

const MIN_PW = 8; // backend MIN_PASSWORD

/** Side menu "Settings" button, placed above the signed-in user as in the design's side menu. */
export function SettingsButton({ lang, on, onClick }: { lang: Lang; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className="hz" aria-current={on ? "page" : undefined} onClick={onClick} style={{ marginBottom: 10 }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={GEAR} /></svg>
      <span>{accountText(lang).settings}</span>
    </button>
  );
}

/** Settings page for managers and beauty roles: account details and their own password. Header + cards, shown inside the screen's own side menu. */
export default function UserSettings({ lang, setLang, user, roleName, onSignOut, toast }: {
  lang: Lang; setLang: (l: Lang) => void; user: Me; roleName: string; onSignOut: () => void; toast: (m: string) => void;
}) {
  const t = accountText(lang);
  const ar = lang === "ar";
  const viewing = viewingAs() !== null;
  const empty = { cur: "", pw: "", pw2: "", tried: false, err: "" };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const set = (o: Partial<typeof f>) => setF((x) => ({ ...x, ...o }));
  const pwBad = f.pw.length < MIN_PW || f.pw !== f.pw2;
  const curBad = !f.cur;
  const n = user.allowed_branch_ids.length;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || viewing) return;
    if (pwBad || curBad) { set({ tried: true, err: "" }); return; }
    setBusy(true);
    try {
      await changeOwnPassword(f.cur, f.pw);
      setF(empty);
      toast(t.saved);
    } catch (err) {
      set({ err: err instanceof ApiError && err.status === 403 ? t.eCur : t.failed });
    } finally {
      setBusy(false);
    }
  };

  const rows: [string, string][] = [
    [t.name, user.name],
    [t.code, user.employee_code],
    [t.role, roleName],
    [t.scope, n ? t.branches(n) : t.noBranches],
  ];

  return (
    <>
      <header className="adm-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="date">{headerDate(lang, new Date())}</span>
          <h1>{t.title}</h1>
        </div>
        <div className="head-actions">
          <div role="group" aria-label={t.langL}>
            <button type="button" className={"seg-btn" + (!ar ? " on" : "")} aria-pressed={!ar} onClick={() => setLang("en")}>EN</button>
            <button type="button" className={"seg-btn" + (ar ? " on" : "")} aria-pressed={ar} onClick={() => setLang("ar")}>ع</button>
          </div>
          <button type="button" className="b-out" onClick={onSignOut}>{t.signOut}</button>
        </div>
      </header>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 22, alignItems: "flex-start" }}>
        <section className="card up" style={{ flex: "1 1 320px" }}>
          <span className="eyebrow">{t.infoL}</span>
          <span className="card-t">{t.infoT}</span>
          <dl style={{ margin: 0, display: "flex", flexDirection: "column" }}>
            {rows.map(([k, v], i) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "12px 0", borderTop: i ? "1px solid #ECEBF1" : 0, fontSize: 14 }}>
                <dt style={{ color: "#6E6E7A" }}>{k}</dt>
                <dd style={{ margin: 0, fontWeight: 500, textAlign: "end", minWidth: 0, overflowWrap: "anywhere" }}>{v}</dd>
              </div>
            ))}
          </dl>
          <span className="up-d" style={{ fontSize: 12 }}>{t.infoD}</span>
        </section>

        <form className="card up" style={{ flex: "1.6 1 420px" }} onSubmit={save} noValidate>
          <span className="eyebrow">{t.pwL}</span>
          <span className="card-t">{t.pwT}</span>
          <span className="up-d">{viewing ? t.viewing : t.pwD}</span>
          <label className="us-f">{t.fCur}<input className={f.tried && curBad || f.err === t.eCur ? "bad" : ""} type="password" value={f.cur} autoComplete="current-password" disabled={viewing} onChange={(e) => set({ cur: e.target.value, err: "" })} /></label>
          <div className="us-grid">
            <label className="us-f">{t.fNew}<input className={f.tried && pwBad ? "bad" : ""} type="password" value={f.pw} autoComplete="new-password" disabled={viewing} onChange={(e) => set({ pw: e.target.value })} /></label>
            <label className="us-f">{t.fNew2}<input className={f.tried && pwBad ? "bad" : ""} type="password" value={f.pw2} autoComplete="new-password" disabled={viewing} onChange={(e) => set({ pw2: e.target.value })} /></label>
          </div>
          {f.tried && pwBad && <span className="us-err">{t.ePw(MIN_PW)}</span>}
          {f.err && <span className="us-err" role="alert">{f.err}</span>}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
            <button type="submit" className="b-primary" disabled={busy || viewing}>{busy ? t.saving : t.save}</button>
            <span className="up-d" style={{ fontSize: 12 }}>{t.lost}</span>
          </div>
        </form>
      </div>
    </>
  );
}
