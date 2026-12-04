import { useEffect, useState } from "react";
import { ApiError, Me, clearToken, getToken, login, me, saveToken, stopViewAs, viewingAs } from "./api";
import AdminPanel from "./admin/AdminPanel";
import { translit } from "./translit";
import ManagerView from "./sales/ManagerView";
import BeautyView from "./beauty/BeautyView";
import { LoadingPage, StatusPage, ViewingBanner } from "./system/System";
import { clearShared } from "./usePeriodData";
import { sysText } from "./system/text";
import { Lang, T, Texts } from "./i18n";
import Forgot, { hasForgotRequest } from "./forgot/Forgot";

const EYE = "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";
const EYE_OFF = "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2";

// Arabic-Indic digits to Latin, then digits only.
const digitsOnly = (v: string) =>
  v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[^0-9]/g, "");

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("balbaa_lang") as Lang) || "ar");
  const [user, setUser] = useState<Me | null>(null);
  const [checking, setChecking] = useState(!!getToken());
  const [expired, setExpired] = useState(false);
  const [forgot, setForgot] = useState(false);
  const t = T[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    localStorage.setItem("balbaa_lang", lang);
  }, [lang]);

  // Restore a saved session on page load.
  useEffect(() => {
    if (!getToken()) return;
    me()
      .then(setUser)
      .catch((e) => {
        if (viewingAs() !== null) { stopViewAs(); window.location.assign("/"); return; } // view-as token expired
        clearToken();
        if (e instanceof ApiError && e.status === 401) setExpired(true);
      })
      .finally(() => setChecking(false));
  }, []);

  const viewing = viewingAs();
  const stopViewing = () => { stopViewAs(); window.location.assign("/"); };
  const signOut = () => {
    if (viewing !== null) return stopViewing();
    clearToken();
    clearShared();
    setUser(null);
  };

  // English mode: the signed-in name in English letters too (display only; the account keeps its Arabic name).
  const shown = user && lang === "en" ? { ...user, name: translit(user.name) } : user;
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const who = shown ? sysText[lang].who(shown.name, t.roles[shown.role] ?? shown.role) : undefined;
  if (path !== "/" && path !== "/admin") return <StatusPage kind="nf" lang={lang} setLang={setLang} who={who} />;
  if (checking) return <LoadingPage lang={lang} setLang={setLang} />;
  if (path === "/admin" && user && user.role !== "admin") return <StatusPage kind="fb" lang={lang} setLang={setLang} who={who} />;

  if (user?.role === "admin") {
    return <AdminPanel lang={lang} setLang={setLang} user={shown!} onSignOut={signOut} />;
  }
  // Beauty roles get the beauty screen; every other role sees the sales overview.
  if (user) {
    const view = ["cosmetics_manager", "supervisor"].includes(user.role)
      ? <BeautyView lang={lang} setLang={setLang} user={shown!} onSignOut={signOut} />
      : <ManagerView lang={lang} setLang={setLang} user={shown!} onSignOut={signOut} />;
    return viewing !== null ? <><ViewingBanner lang={lang} name={viewing} onStop={stopViewing} />{view}</> : view;
  }

  return (
    <div className="page">
      <div className="wrap">
        <main className="main">
          <div className="top">
            <div className="brand">
              <b>{t.brand}</b>
              <span className="small">{t.workspace}</span>
            </div>
            <div className="seg" role="group" aria-label={t.langL}>
              <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
              <button type="button" aria-pressed={lang === "ar"} onClick={() => setLang("ar")}>ع</button>
            </div>
          </div>
          <div className="center">
            <div className="col">
              {checking ? (
                <p className="sub">{t.loading}</p>
              ) : user ? (
                <Profile t={t} user={shown!} onSignOut={signOut} />
              ) : forgot ? (
                <Forgot lang={lang} onBack={() => setForgot(false)} />
              ) : (
                <LoginForm t={t} expired={expired} onForgot={() => setForgot(true)} onDone={(u) => { setExpired(false); setUser(u); }} />
              )}
            </div>
          </div>
          <span className="small">{t.copy}</span>
        </main>
        <aside className="aside">
          <span className="blob a" aria-hidden="true" />
          <span className="blob b" aria-hidden="true" />
          <div className="logo rise"><img src="/logo.png" alt={t.brand} /></div>
          <div className="panelT rise" style={{ animationDelay: ".15s" }}>
            <b>{t.panelT}</b>
            <span>{t.panelD}</span>
          </div>
          <div className="chips rise" style={{ animationDelay: ".3s" }}>
            {t.chips.map((c) => <span key={c}>{c}</span>)}
          </div>
        </aside>
      </div>
    </div>
  );
}

function LoginForm({ t, expired, onForgot, onDone }: { t: Texts; expired: boolean; onForgot: () => void; onDone: (u: Me) => void }) {
  const [code, setCode] = useState("");
  const [codeNote, setCodeNote] = useState(false);
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [caps, setCaps] = useState(false);
  const [remember, setRemember] = useState(true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeEmpty = tried && !code.trim();
  const pwEmpty = tried && !pw;
  const wrong = error === t.wrong;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    setError(null);
    if (!code.trim() || !pw) return;
    setBusy(true);
    try {
      const { access_token } = await login(code.trim(), pw);
      saveToken(access_token, remember);
      onDone(await me());
    } catch (err) {
      const s = err instanceof ApiError ? err.status : -1;
      setError(s === 401 ? t.wrong : s === 403 ? t.inactive : s === 0 ? t.offline : t.failed);
      setPw("");
      setTried(false); // don't flag the cleared password field as empty
      clearToken();
    } finally {
      setBusy(false);
    }
  };

  const onCaps = (e: React.KeyboardEvent) => setCaps(e.getModifierState("CapsLock"));

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h1>{t.welcome}</h1>
        <p className="sub">{t.welcomeSub}</p>
      </div>
      {expired && !error && <div className="note warn" role="status"><b aria-hidden="true">!</b><span>{t.expired}</span></div>}
      {error && <div className="note err" role="alert"><b aria-hidden="true">!</b><span>{error}</span></div>}
      <form onSubmit={submit} noValidate>
        <label className="field">
          {t.code}
          <input
            className="input" value={code} inputMode="numeric" autoComplete="username" placeholder={t.codePh}
            aria-invalid={codeEmpty || wrong} disabled={busy}
            onChange={(e) => { const d = digitsOnly(e.target.value); setCodeNote(d !== e.target.value); setCode(d); }}
          />
          {(codeEmpty || codeNote) && <span className="hint">{codeEmpty ? t.codeEmpty : t.codeDigits}</span>}
        </label>
        <div className="field">
          <label htmlFor="pw">{t.password}</label>
          <div className="pw">
            <input
              id="pw" className="input" type={showPw ? "text" : "password"} value={pw} placeholder="••••••••"
              autoComplete="current-password" aria-invalid={pwEmpty || wrong} disabled={busy}
              onChange={(e) => setPw(e.target.value)} onKeyUp={onCaps} onKeyDown={onCaps}
            />
            <button type="button" className="eye" aria-pressed={showPw} aria-label={showPw ? t.hide : t.show} onClick={() => setShowPw(!showPw)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={showPw ? EYE_OFF : EYE} />
              </svg>
            </button>
          </div>
          {pwEmpty && <span className="hint">{t.pwEmpty}</span>}
          {caps && <span className="hint caps" role="status">{t.capsOn}</span>}
        </div>
        <div className="row-between">
          <label className="check">
            <input type="checkbox" checked={remember} onChange={() => setRemember(!remember)} />
            {t.remember}
          </label>
          <button type="button" className="link" onClick={onForgot}>{t.forgot}</button>
        </div>
        {hasForgotRequest() && <div className="note info" role="status"><b aria-hidden="true">i</b><span>{t.forgotNote}</span></div>}
        <button type="submit" className="btn" disabled={busy}>
          {busy && <span className="spinner" aria-hidden="true" />}
          <span>{busy ? t.signingIn : t.signIn}</span>
        </button>
      </form>
    </>
  );
}

function Profile({ t, user, onSignOut }: { t: Texts; user: Me; onSignOut: () => void }) {
  const n = user.allowed_branch_ids.length;
  const remembered = !!localStorage.getItem("balbaa_token");
  return (
    <div className="rise" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="who">
        <span className="avatar" aria-hidden="true">{user.name.trim().charAt(0)}</span>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 20, fontWeight: 500 }}>{t.helloT(user.name)}</span>
          <span className="small">{t.helloB}</span>
        </div>
      </div>
      <div className="info">
        <div><span>{t.codeL}</span><b>{user.employee_code}</b></div>
        <div><span>{t.roleL}</span><b>{t.roles[user.role] ?? user.role}</b></div>
        <div><span>{t.scopeL}</span><b>{n ? t.branches(n) : t.noBranches}</b></div>
        <div><span>{t.sessionL}</span><b>{remembered ? t.sessLong : t.sessShort}</b></div>
      </div>
      <button type="button" className="btn ghost" onClick={onSignOut}>{t.signOut}</button>
    </div>
  );
}
