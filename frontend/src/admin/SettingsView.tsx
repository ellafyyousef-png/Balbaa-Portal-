import { FormEvent, useState } from "react";
import { ApiError, changeOwnPassword } from "../api";
import { Lang } from "../i18n";
import { settingsText } from "./settingsText";
import LineRulesCard from "./LineRulesCard";
import DeadlineCard from "./DeadlineCard";
import "./users.css";

const MIN_PW = 8; // backend MIN_PASSWORD

/** Settings page: the signed-in admin's own password, the daily upload deadline and the line rules. */
export default function SettingsView({ lang, toast, onDeadline }: { lang: Lang; toast: (m: string) => void; onDeadline: (h: number) => void }) {
  const t = settingsText(lang);
  const empty = { cur: "", pw: "", pw2: "", tried: false, err: "" };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const set = (o: Partial<typeof f>) => setF((x) => ({ ...x, ...o }));
  const pwBad = f.pw.length < MIN_PW || f.pw !== f.pw2;
  const curBad = !f.cur;

  const save = async (e: FormEvent) => {
    e.preventDefault();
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

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 22 }}>
      <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 22 }}>
      <form className="card up" style={{ flex: "none" }} onSubmit={save} noValidate>
        <span className="eyebrow">{t.meL}</span>
        <span className="card-t">{t.meT}</span>
        <span className="up-d">{t.meD}</span>
        <label className="us-f">{t.fCur}<input className={f.tried && curBad || f.err === t.eCur ? "bad" : ""} type="password" value={f.cur} autoComplete="current-password" onChange={(e) => set({ cur: e.target.value, err: "" })} /></label>
        <div className="us-grid">
          <label className="us-f">{t.fNew}<input className={f.tried && pwBad ? "bad" : ""} type="password" value={f.pw} autoComplete="new-password" onChange={(e) => set({ pw: e.target.value })} /></label>
          <label className="us-f">{t.fNew2}<input className={f.tried && pwBad ? "bad" : ""} type="password" value={f.pw2} autoComplete="new-password" onChange={(e) => set({ pw2: e.target.value })} /></label>
        </div>
        {f.tried && pwBad && <span className="us-err">{t.ePw(MIN_PW)}</span>}
        {f.err && <span className="us-err" role="alert">{f.err}</span>}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
          <button type="submit" className="b-primary" disabled={busy}>{t.save}</button>
          <span className="up-d" style={{ fontSize: 12 }}>{t.lost}</span>
        </div>
      </form>
      <DeadlineCard lang={lang} toast={toast} onSaved={onDeadline} />
      </div>
      <LineRulesCard lang={lang} toast={toast} />
    </div>
  );
}
