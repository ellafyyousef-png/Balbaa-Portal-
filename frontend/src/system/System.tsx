import { useEffect, useRef, useState } from "react";
import { Lang } from "../i18n";
import { sysText } from "./text";
import "../admin/admin.css";
import "./system.css";

type LangProps = { lang: Lang; setLang: (l: Lang) => void };

function LangSeg({ lang, setLang, label }: LangProps & { label: string }) {
  return (
    <div role="group" aria-label={label} className="sys-seg">
      <button type="button" className={"seg-btn" + (lang === "en" ? " on" : "")} aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
      <button type="button" className={"seg-btn" + (lang === "ar" ? " on" : "")} aria-pressed={lang === "ar"} onClick={() => setLang("ar")}>ع</button>
    </div>
  );
}

const ICON = {
  nf: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3M8 11h6",
  fb: "M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5zM12 15v2",
};

/** 404 and 403 pages (NotFound / Forbidden boards). */
export function StatusPage({ kind, lang, setLang, who }: LangProps & { kind: "nf" | "fb"; who?: string }) {
  const t = sysText[lang];
  const k = t[kind];
  const ar = lang === "ar";
  const [copied, setCopied] = useState(false);
  const to = useRef<number>();
  useEffect(() => () => clearTimeout(to.current), []);
  const copy = () => {
    try { void navigator.clipboard.writeText(window.location.href); } catch { /* clipboard off */ }
    setCopied(true);
    clearTimeout(to.current);
    to.current = window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="adm sys" dir={ar ? "rtl" : "ltr"} lang={lang}>
      <div className="sys-top">
        <div className="sys-brand">
          <img src="/logo.png" alt={t.brand} />
          <div><b>{t.brand}</b><span>{t.workspace}</span></div>
        </div>
        <LangSeg lang={lang} setLang={setLang} label={t.langL} />
      </div>
      <main className="sys-main">
        <div className="sys-card">
          <div className="sys-code">
            <span>{k.code}</span>
            <i aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[kind]} /></svg></i>
          </div>
          <h1>{k.h1}</h1>
          <p>{k.sub}</p>
          {who && <span className="sys-who">{who}</span>}
          <div className="sys-acts">
            <a href="/" className="sys-primary">{k.primary}<span aria-hidden="true">{ar ? "←" : "→"}</span></a>
            <button type="button" className="sys-copy" onClick={copy}>{copied ? t.copied : k.copy}</button>
          </div>
          <span className="sys-help">{k.help}</span>
        </div>
      </main>
    </div>
  );
}

const BARS = [22, 34, 28, 46, 30, 52, 38, 60, 44, 36, 58, 48, 64, 40, 54, 70, 42, 50, 66, 46, 56, 62, 48, 58];

/** Status card plus skeleton cards (Loading board), shown inside a dashboard's main column. */
export function LoadingBody({ lang, failed, onRetry, percent }: { lang: Lang; failed?: boolean; onRetry?: () => void; percent?: number }) {
  const t = sysText[lang];
  const fade = failed ? { opacity: .7 } : undefined;
  return (
    <>
      <section className="sys-status" role={failed ? "alert" : "status"} aria-live="polite" aria-busy={!failed}>
        <div className="sys-st-head">
          <span aria-hidden="true" className={"sys-st-ic" + (failed ? " bad" : "")}>
            {failed ? <b>!</b> : <span className="sys-spin" />}
          </span>
          <div><b>{failed ? t.failT : t.loadingT}</b><span>{failed ? t.failSub : t.loadingSub}</span></div>
        </div>
        {percent === undefined || failed ? <div className="sys-bar"><div className={failed ? "bad" : "run"} /></div> : (
          <div className="sys-pct" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="sys-bar"><div style={{ width: Math.max(3, percent) + "%", transition: "width .2s linear" }} /></div>
            <b dir="ltr">{percent}%</b>
          </div>
        )}
        {failed && (
          <div className="sys-fail">
            <span>{t.failBody}</span>
            {onRetry && <button type="button" onClick={onRetry}>{t.retry}</button>}
          </div>
        )}
      </section>
      <div aria-hidden="true" className="sys-row">
        <div className="sys-sk-card" style={{ flex: "1.7 1 520px", gap: 18, ...fade }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}><span className="sk" style={{ width: 42, height: 42, borderRadius: 12 }} /><span style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}><span className="sk" style={{ height: 10, width: 120 }} /><span className="sk" style={{ height: 10, width: 180 }} /></span></div>
          <span className="sk" style={{ height: 26, width: "70%" }} /><span className="sk" style={{ height: 26, width: "45%" }} />
          <span className="sk" style={{ height: 12, width: "90%" }} /><span className="sk" style={{ height: 12, width: "60%" }} />
        </div>
        <div className="sys-sk-card" style={{ flex: "1 1 320px", ...fade }}>
          <span className="sk" style={{ height: 10, width: 120 }} /><span className="sk" style={{ height: 16, width: "60%" }} />
          <span className="sk" style={{ height: 64, width: "40%", borderRadius: 14 }} />
          <span className="sk" style={{ height: 10, width: "100%", borderRadius: 99 }} />
          <span className="sk" style={{ height: 10, width: "70%" }} />
        </div>
      </div>
      <div aria-hidden="true" className="sys-row">
        <div className="sys-sk-card" style={{ flex: "1.5 1 540px", ...fade }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}><span className="sk" style={{ height: 10, width: 100 }} /><span className="sk" style={{ height: 16, width: 200 }} /></span><span className="sk" style={{ height: 40, width: 150, borderRadius: 12 }} /></div>
          <span className="sk" style={{ height: 34, width: 240 }} />
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 220 }}>
            {BARS.map((h, i) => <span key={i} className="sk" style={{ flex: 1, height: h + "%", borderRadius: "6px 6px 3px 3px" }} />)}
          </div>
        </div>
        <div style={{ flex: "1 1 380px", minWidth: 0, display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 22 }}>
            <div className="sys-sk-g" style={{ background: "linear-gradient(165deg,#E4F4E6,#CDEAD2)", ...fade }}><span className="skg" style={{ alignSelf: "stretch", height: 10, width: "60%" }} /><span className="skg" style={{ width: 130, height: 66, borderRadius: "66px 66px 0 0" }} /><span className="skg" style={{ height: 10, width: "50%" }} /></div>
            <div className="sys-sk-g" style={{ background: "linear-gradient(165deg,#F9E0DC,#F0C3BD)", justifyContent: "center", ...fade }}><span className="skg" style={{ height: 40, width: "50%" }} /><span className="skg" style={{ height: 10, width: "70%" }} /></div>
          </div>
          <div className="sys-sk-card" style={{ flex: 1, padding: "22px 24px", gap: 14, ...fade }}>
            <span className="sk" style={{ height: 10, width: 100 }} />
            {["40%", "50%", "55%", "35%"].map((w, i) => (
              <span key={i} style={{ display: "flex", flexDirection: "column", gap: 8 }}><span style={{ display: "flex", justifyContent: "space-between" }}><span className="sk" style={{ height: 12, width: w }} /><span className="sk" style={{ height: 18, width: 46, borderRadius: 99 }} /></span><span className="sk" style={{ height: 6, width: "100%", borderRadius: 99 }} /></span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/** Full-page loading (sidebar skeleton + body), used while a saved session is restored. */
export function LoadingPage({ lang, setLang }: LangProps) {
  const t = sysText[lang];
  return (
    <div className="adm" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <div className="adm-wrap">
        <aside className="adm-side">
          <div className="side-brand">
            <img src="/logo.png" alt={t.brand} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><b>{t.brand}</b><span className="side-muted">{t.workspace}</span></div>
          </div>
          <div aria-hidden="true" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {["70%", "55%", "62%", "48%", "58%"].map((w, i) => (
              <div key={i} className="sys-nav-sk" style={i === 0 ? { background: "rgba(255,255,255,.14)" } : undefined}><span className="sk" style={{ width: 20, height: 20, borderRadius: 6 }} /><span className="sk" style={{ height: 12, width: w }} /></div>
            ))}
          </div>
          <div style={{ flex: 1 }} />
          <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: 12, padding: "0 8px" }}><span className="sk" style={{ width: 40, height: 40, borderRadius: "50%" }} /><span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}><span className="sk" style={{ height: 12, width: "70%" }} /><span className="sk" style={{ height: 10, width: "50%" }} /></span></div>
        </aside>
        <main className="adm-main">
          <header className="adm-head">
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }} aria-hidden="true">
              <span className="sk" style={{ height: 12, width: 140 }} />
              <span className="sk" style={{ height: 34, width: 280 }} />
            </div>
            <div className="head-actions"><LangSeg lang={lang} setLang={setLang} label={t.langL} /></div>
          </header>
          <LoadingBody lang={lang} />
        </main>
      </div>
    </div>
  );
}

/** Admin "view as" strip (AdminPanel board, viewing banner): shown above whatever the viewed user sees. */
export function ViewingBanner({ lang, name, onStop }: { lang: Lang; name: string; onStop: () => void }) {
  const t = sysText[lang];
  return (
    <div className="adm sys-viewing-wrap" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div role="status" className="sys-viewing">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>
        <span>{t.viewing(name)}</span>
        <button type="button" onClick={onStop}>{t.stopView}</button>
      </div>
    </div>
  );
}
