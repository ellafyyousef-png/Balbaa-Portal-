import { useCallback, useEffect, useState } from "react";
import { PasswordRequestRow, decidePasswordRequest, passwordRequests } from "../api";
import { Lang, T } from "../i18n";
import { translit } from "../translit";
import { when } from "./format";

// Admin › Users: forgot-password requests waiting for the admin (no SMS or email; the user finishes on their own device).
const text = {
  ar: {
    eyebrow: "طلبات استعادة كلمة المرور", title: (n: number) => (n === 1 ? "طلب واحد بانتظار ردك" : `${n} طلبات بانتظار ردك`),
    note: "تأكّد من هوية الموظف قبل الموافقة. بعد الموافقة يعيّن الموظف كلمة المرور بنفسه من الجهاز الذي أرسل منه الطلب.",
    ok: "موافقة", no: "رفض", today: "اليوم", yesterday: "أمس", areaOf: (a: string) => `منطقة ${a}`,
    done: (n: string, ok: boolean) => (ok ? `تمت الموافقة على طلب ${n}` : `تم رفض طلب ${n}`),
    gone: "لم يعد هذا الطلب بانتظار الرد.", failed: "تعذّر الحفظ. حاول مرة أخرى.",
  },
  en: {
    eyebrow: "PASSWORD RESET REQUESTS", title: (n: number) => (n === 1 ? "1 request waiting for you" : `${n} requests waiting for you`),
    note: "Check who the employee is before you approve. After approval they set the password themselves, on the device they sent the request from.",
    ok: "Approve", no: "Reject", today: "Today", yesterday: "Yesterday", areaOf: (a: string) => `${a} area`,
    done: (n: string, ok: boolean) => (ok ? `Approved the request from ${n}` : `Rejected the request from ${n}`),
    gone: "This request is no longer waiting.", failed: "Couldn’t save. Try again.",
  },
};

export default function PwRequests({ lang, toast, onCount }: { lang: Lang; toast: (m: string) => void; onCount?: (n: number) => void }) {
  const t = text[lang];
  const ar = lang === "ar";
  const [rows, setRows] = useState<PasswordRequestRow[]>([]);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(() => { passwordRequests().then(setRows).catch(() => undefined); }, []);
  useEffect(() => {
    load();
    const id = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, 60000);
    return () => window.clearInterval(id);
  }, [load]);
  useEffect(() => { onCount?.(rows.length); }, [rows.length, onCount]);

  if (!rows.length) return null;
  const nm = (n: string) => (ar ? n : translit(n));
  const decide = async (r: PasswordRequestRow, ok: boolean) => {
    setBusy(r.id);
    try { await decidePasswordRequest(r.id, ok); toast(t.done(nm(r.name), ok)); }
    catch (e) { toast((e as { status?: number }).status === 409 ? t.gone : t.failed); }
    finally { setBusy(null); load(); }
  };

  return (
    <section className="card us-card pr-card" aria-live="polite">
      <div className="us-head-t">
        <span className="eyebrow">{t.eyebrow}</span>
        <span className="card-t">{t.title(rows.length)}</span>
        <span className="muted us-note">{t.note}</span>
      </div>
      <ul className="pr-list">
        {rows.map((r) => {
          const scope = r.scope ? (r.scope.level === "area" ? t.areaOf(nm(r.scope.name)) : nm(r.scope.name)) : null;
          return (
            <li key={r.id}>
              <span className="us-who">
                <span className="us-av" aria-hidden="true">{nm(r.name).replace(/^(Dr\. |د\. ?)/, "").charAt(0)}</span>
                <span className="us-nm"><b>{nm(r.name)}</b><span>{(ar ? "⁦" + r.code + "⁩" : r.code) + " · " + (T[lang].roles[r.role] ?? r.role) + (scope ? " · " + scope : "")}</span></span>
              </span>
              <span className="muted pr-at">{when(lang, r.at, t)}</span>
              <span className="pr-acts">
                <button type="button" className="b-small" disabled={busy !== null} onClick={() => void decide(r, false)}>{t.no}</button>
                <button type="button" className="b-primary pr-ok" disabled={busy !== null} onClick={() => void decide(r, true)}>{t.ok}</button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
