import { useEffect, useState } from "react";
import { Deadline, getDeadline, saveDeadline } from "../api";
import { Lang } from "../i18n";
import { clock } from "./format";
import { settingsText } from "./settingsText";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Settings › Daily upload: the hour after which a missing file for today is an issue. */
export default function DeadlineCard({ lang, toast, onSaved }: { lang: Lang; toast: (m: string) => void; onSaved: (h: number) => void }) {
  const t = settingsText(lang);
  const [d, setD] = useState<Deadline | null>(null);
  const [hour, setHour] = useState(12);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const hh = (h: number) => clock(lang, new Date(2000, 0, 1, h));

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
          <select value={hour} disabled={!d} onChange={(e) => setHour(Number(e.target.value))}>
            {HOURS.map((h) => <option key={h} value={h}>{hh(h)}</option>)}
          </select>
        </label>
        <button type="button" className="b-primary" disabled={busy || !d || hour === d.hour} onClick={save}>{t.dlSave}</button>
      </div>
      {d && <span className="up-d" style={{ fontSize: 12 }}>{t.dlDefault(hh(d.default))}</span>}
      {err && <span className="us-err" role="alert">{err}</span>}
    </section>
  );
}
