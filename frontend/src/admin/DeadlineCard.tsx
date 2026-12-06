import { useEffect, useState } from "react";
import { Deadline, getDeadline, saveDeadline } from "../api";
import { Lang } from "../i18n";
import { hourText, iso } from "./format";
import { settingsText } from "./settingsText";

const H12 = Array.from({ length: 12 }, (_, i) => i + 1);

/** Settings › Daily upload: the hour after which a missing file for today is an issue. */
export default function DeadlineCard({ lang, toast, onSaved }: { lang: Lang; toast: (m: string) => void; onSaved: (h: number) => void }) {
  const t = settingsText(lang);
  const [d, setD] = useState<Deadline | null>(null);
  const [hour, setHour] = useState(12);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const hh = (h: number) => hourText(lang, h);
  const pm = hour >= 12, h12 = hour % 12 === 0 ? 12 : hour % 12;
  const to24 = (x: number, p: boolean) => (x % 12) + (p ? 12 : 0);

  useEffect(() => { getDeadline().then((x) => { setD(x); setHour(x.hour); }, () => setErr(t.loadFailed)); }, [t.loadFailed]);

  const save = async () => {
    setBusy(true); setErr("");
    try { const x = await saveDeadline(hour); setD(x); onSaved(x.hour); toast(t.dlSaved(hh(x.hour))); }
    catch { setErr(t.failed); }
    finally { setBusy(false); }
  };

  return (
    <section className="card up" style={{ flex: "none" }}>
      <span className="eyebrow">{t.dlL}</span>
      <span className="card-t">{t.dlT}</span>
      <span className="up-d">{t.dlD}</span>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 12 }}>
        <label className="us-f" style={{ flex: "0 1 200px" }}>{t.dlF}
          <select value={h12} disabled={!d} onChange={(e) => setHour(to24(Number(e.target.value), pm))}>
            {H12.map((x) => <option key={x} value={x}>{iso(lang, x + ":00")}</option>)}
          </select>
        </label>
        <div className="seg" role="group" aria-label={t.dlAmPmL}>
          <button type="button" className={"seg-btn" + (!pm ? " on" : "")} aria-pressed={!pm} disabled={!d} onClick={() => setHour(to24(h12, false))}>{t.dlAm}</button>
          <button type="button" className={"seg-btn" + (pm ? " on" : "")} aria-pressed={pm} disabled={!d} onClick={() => setHour(to24(h12, true))}>{t.dlPm}</button>
        </div>
        <button type="button" className="b-primary" disabled={busy || !d || hour === d.hour} onClick={save}>{t.dlSave}</button>
      </div>
      {d && <span className="up-d" style={{ fontSize: 12 }}>{t.dlDefault(hh(d.default))}</span>}
      {err && <span className="us-err" role="alert">{err}</span>}
    </section>
  );
}
