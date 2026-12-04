import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ForgotProof, ForgotStatus, forgotAsk, forgotCancel, forgotReset, forgotStatus } from "../api";
import { Lang } from "../i18n";
import { forgotText } from "./forgotText";
import "./forgot.css";

// The open request lives in this browser only: its secret is what lets this device (and no other) set the password.
const KEY = "balbaa_forgot";
type Saved = ForgotProof & { code: string };
const load = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
const store = (s: Saved | null) => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* private mode */ } };
export const hasForgotRequest = () => load() !== null;

const digitsOnly = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[^0-9]/g, "");
const POLL = 15000;
const EYE = "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";
const EYE_OFF = "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2";
const ICON = {
  key: "M15 7a3 3 0 1 1-2.8 4H4v3h3v3h3v-3h2.2A3 3 0 0 1 15 7z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4",
  lock: "M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5zM12 15v2",
};

type Step = "ask" | "wait" | "pw" | "done";

export default function Forgot({ lang, onBack }: { lang: Lang; onBack: () => void }) {
  const t = forgotText[lang];
  const ar = lang === "ar";
  const [saved, setSaved] = useState<Saved | null>(load);
  const [step, setStep] = useState<Step>(saved ? "wait" : "ask");
  const [status, setStatus] = useState<ForgotStatus | null>(null);
  const back = ar ? "→" : "←", fwd = ar ? "←" : "→";

  const keep = (s: Saved | null) => { store(s); setSaved(s); };
  const restart = () => { keep(null); setStatus(null); setStep("ask"); };

  return (
    <div className="fg rise">
      {step === "ask" && <a href="/" className="fg-back" onClick={(e) => { e.preventDefault(); onBack(); }}><span aria-hidden="true">{back}</span>{t.backSignIn}</a>}
      {step === "wait" && saved && <button type="button" className="fg-back" onClick={() => { void forgotCancel(saved).catch(() => undefined); restart(); }}><span aria-hidden="true">{back}</span>{t.changeCode}</button>}
      {step === "ask" && <Ask t={t} onSent={(s) => { keep(s); setStatus("pending"); setStep("wait"); }} />}
      {step === "wait" && saved && <Wait t={t} saved={saved} status={status} setStatus={setStatus} fwd={fwd}
        onNext={() => setStep("pw")} onRestart={restart} onCancel={() => { void forgotCancel(saved).catch(() => undefined); keep(null); onBack(); }} />}
      {step === "pw" && saved && <NewPassword t={t} saved={saved} onDone={() => { keep(null); setStep("done"); }} onGone={() => { setStatus("expired"); setStep("wait"); }} />}
      {step === "done" && <Done t={t} fwd={fwd} onGo={onBack} />}
    </div>
  );
}

type Tx = typeof forgotText.ar;

function Head({ icon, tone, step, title, sub, t }: { icon: string; tone?: "green"; step: number; title: string; sub: string; t: Tx }) {
  return (
    <div className="fg-head">
      <div className="fg-row">
        <span aria-hidden="true" className={"fg-icon" + (tone ? " " + tone : "")}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
        </span>
        <span className="small">{t.stepOf(step, 3)}</span>
      </div>
      <h1 className="fg-h1">{title}</h1>
      <p className="sub">{sub}</p>
    </div>
  );
}

function errText(t: Tx, e: unknown) {
  const s = e instanceof ApiError ? e.status : -1;
  return s === 404 ? t.unknown : s === 403 ? t.inactive : s === 0 ? t.offline : t.failed;
}

function Ask({ t, onSent }: { t: Tx; onSent: (s: Saved) => void }) {
  const [code, setCode] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const empty = tried && !code;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setTried(true); setErr(null);
    if (!code) return;
    setBusy(true);
    try {
      const r = await forgotAsk(code);
      onSent({ id: r.id, secret: r.secret, code });
    } catch (x) { setErr(errText(t, x)); } finally { setBusy(false); }
  };

  return (
    <>
      <Head icon={ICON.key} step={1} title={t.h1} sub={t.sub} t={t} />
      <form onSubmit={send} noValidate>
        <label className="field">{t.code}
          <input className="input" value={code} inputMode="numeric" autoComplete="username" placeholder={t.codePh} aria-invalid={empty || !!err} disabled={busy}
            onChange={(e) => { setCode(digitsOnly(e.target.value)); setTried(false); setErr(null); }} />
          {(empty || err) && <span className="hint">{empty ? t.empty : err}</span>}
        </label>
        <button type="submit" className="btn" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />}<span>{busy ? t.sending : t.send}</span>
        </button>
      </form>
      <p className="fg-foot">{t.sameDevice}</p>
    </>
  );
}

function Wait({ t, saved, status, setStatus, fwd, onNext, onRestart, onCancel }:
  { t: Tx; saved: Saved; status: ForgotStatus | null; setStatus: (s: ForgotStatus) => void; fwd: string; onNext: () => void; onRestart: () => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [tick, setTick] = useState(0); // restarts the 15-second ring
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const check = useCallback(async () => {
    setBusy(true);
    try {
      const r = await forgotStatus(saved);
      if (alive.current) { setStatus(r.status); setOffline(false); }
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof ApiError && e.status === 404) setStatus("cancelled"); else setOffline(true);
    } finally { if (alive.current) { setBusy(false); setTick((n) => n + 1); } }
  }, [saved, setStatus]);

  const open = status === null || status === "pending";
  useEffect(() => { if (status === null) void check(); }, [status, check]);
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void check(); }, POLL);
    return () => window.clearInterval(id);
  }, [open, check]);

  const ended = status === "rejected" || status === "expired" || status === "cancelled" || status === "used";
  const endText = status === "rejected" ? t.rejected : status === "expired" ? t.expired : t.closed;

  return (
    <>
      <Head icon={ICON.shield} tone="green" step={2} title={t.waitH1} sub={t.waitSub(saved.code)} t={t} />
      {status === "approved" ? (
        <>
          <div role="status" className="note ok"><span aria-hidden="true">✓</span><span>{t.approved}</span></div>
          <button type="button" className="btn" onClick={onNext}>{t.next}<span aria-hidden="true">{fwd}</span></button>
        </>
      ) : ended ? (
        <>
          <div role="alert" className={"note " + (status === "rejected" ? "err" : "warn")}><b aria-hidden="true">!</b><span>{endText}</span></div>
          <button type="button" className="btn" onClick={onRestart}>{t.again}</button>
        </>
      ) : (
        <>
          {offline && <div role="alert" className="note err"><b aria-hidden="true">!</b><span>{t.offline}</span></div>}
          <div className="fg-poll">
            <span className="fg-ring-t">
              <svg key={tick} width="32" height="32" viewBox="0 0 40 40" aria-hidden="true" className="fg-ring">
                <circle cx="20" cy="20" r="17" fill="none" stroke="#E6E5EC" strokeWidth="3" />
                <circle cx="20" cy="20" r="17" fill="none" stroke="#B64B43" strokeWidth="3" strokeLinecap="round" pathLength="100" strokeDasharray="100 100" style={{ animationDuration: POLL + "ms" }} />
              </svg>
              {t.checking}
            </span>
            <button type="button" className="fg-small" disabled={busy} onClick={() => void check()}>{t.checkNow}</button>
          </div>
          <p className="fg-foot">{t.leave}</p>
          <button type="button" className="fg-text" onClick={onCancel}>{t.cancel}</button>
        </>
      )}
    </>
  );
}

function NewPassword({ t, saved, onDone, onGone }: { t: Tx; saved: Saved; onDone: () => void; onGone: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const len = pw.length >= 8, num = /\d/.test(pw), mix = /[A-Z]/.test(pw) || /[^A-Za-z0-9؀-ۿ]/.test(pw), match = !!pw && pw === pw2;
  const score = pw ? (len ? 1 : 0) + (num ? 1 : 0) + (mix ? 1 : 0) + (pw.length >= 12 ? 1 : 0) : 0;
  const pal = ["#E2E1E8", "#B42318", "#B86A10", "#3F8E52", "#2F7D43"];
  const ok = len && num && mix && match;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setErr(null);
    try { await forgotReset(saved, pw); onDone(); } catch (x) {
      if (x instanceof ApiError && (x.status === 409 || x.status === 404)) { onGone(); return; }
      setErr(errText(t, x));
    } finally { setBusy(false); }
  };

  return (
    <>
      <Head icon={ICON.lock} step={3} title={t.pwH1} sub={t.pwSub} t={t} />
      {err && <div role="alert" className="note err"><b aria-hidden="true">!</b><span>{err}</span></div>}
      <form onSubmit={save} noValidate>
        <div className="field">
          <label htmlFor="np1">{t.pw1}</label>
          <div className="pw">
            <input id="np1" className="input" type={show ? "text" : "password"} value={pw} autoComplete="new-password" disabled={busy} onChange={(e) => setPw(e.target.value)} />
            <button type="button" className="eye" aria-pressed={show} aria-label={show ? t.hide : t.show} onClick={() => setShow(!show)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={show ? EYE_OFF : EYE} /></svg>
            </button>
          </div>
          <div className="fg-meter">
            <div className="fg-bars">{[0, 1, 2, 3].map((i) => <span key={i} style={{ background: i < score ? pal[score] : pal[0] }} />)}</div>
            <span aria-live="polite" style={{ color: score ? pal[score] : "#6E6E7A" }}>{t.levels[score]}</span>
          </div>
        </div>
        <label className="field">{t.pw2}
          <input className="input" type={show ? "text" : "password"} value={pw2} autoComplete="new-password" disabled={busy} onChange={(e) => setPw2(e.target.value)} />
        </label>
        <ul className="fg-rules">
          {[len, num, mix, match].map((on, i) => (
            <li key={i} className={on ? "on" : ""}><span aria-hidden="true">{on ? "✓" : ""}</span>{t.rules[i]}</li>
          ))}
        </ul>
        <button type="submit" className="btn" disabled={!ok || busy}>
          {busy && <span className="spinner" aria-hidden="true" />}<span>{busy ? t.saving : t.save}</span>
        </button>
      </form>
    </>
  );
}

function Done({ t, fwd, onGo }: { t: Tx; fwd: string; onGo: () => void }) {
  const [left, setLeft] = useState(10);
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  return (
    <div className="fg-head" style={{ gap: 18 }}>
      <span aria-hidden="true" className="fg-done">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
      </span>
      <h1 className="fg-h1" style={{ fontSize: 34 }}>{t.doneH1}</h1>
      <p className="sub">{t.doneSub}</p>
      <div className="fg-notes">{t.doneNotes.map((n) => <span key={n}><span aria-hidden="true" className="fg-dot" />{n}</span>)}</div>
      <button type="button" className="btn" onClick={onGo}>{left > 0 ? t.goIn(left) : t.go}<span aria-hidden="true">{fwd}</span></button>
    </div>
  );
}
