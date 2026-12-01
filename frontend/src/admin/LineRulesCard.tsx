import { useCallback, useEffect, useState } from "react";
import { getLineRules, LineRules, LineRulesResult, RuleLine, saveLineRules } from "../api";
import { Lang } from "../i18n";
import { settingsText } from "./settingsText";

const LINES: RuleLine[] = ["pushing", "must", "cosmetics", "tsf"];
const same = (a: LineRules, b: LineRules) => LINES.every((k) => a[k].join("\n").toLowerCase() === b[k].join("\n").toLowerCase());

/** Settings › Line rules: the department / category names each target line counts. */
export default function LineRulesCard({ lang, toast }: { lang: Lang; toast: (m: string) => void }) {
  const t = settingsText(lang);
  const [data, setData] = useState<LineRulesResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<LineRules | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setFailed(false);
    try { const d = await getLineRules(); setData(d); setDraft(d.rules); } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!data || !draft) {
    return (
      <section className="card up rl-card">
        <span className="eyebrow">{t.rulesL}</span>
        <span className="up-d">{failed ? t.loadFailed : t.loading}</span>
        {failed && <button type="button" className="b-second" onClick={load}>{t.retry}</button>}
      </section>
    );
  }

  const rowsOf = (k: RuleLine, name: string) =>
    data.seen[data.columns[k]].find((s) => s.name.toLowerCase() === name.toLowerCase())?.rows ?? 0;
  const add = (k: RuleLine, raw: string) => {
    const n = raw.trim().replace(/\s+/g, " ");
    if (!n) return;
    if (!draft[k].some((x) => x.toLowerCase() === n.toLowerCase())) setDraft({ ...draft, [k]: [...draft[k], n] });
    setTyped({ ...typed, [k]: "" }); setErr("");
  };
  const remove = (k: RuleLine, n: string) => setDraft({ ...draft, [k]: draft[k].filter((x) => x !== n) });
  const dirty = !same(draft, data.rules);

  const save = async () => {
    if (LINES.some((k) => !draft[k].length)) { setErr(t.eEmpty); return; }
    setBusy(true); setErr("");
    try { const d = await saveLineRules(draft); setData(d); setDraft(d.rules); toast(t.rulesSaved); }
    catch { setErr(t.failed); }
    finally { setBusy(false); }
  };

  return (
    <section className="card up rl-card">
      <span className="eyebrow">{t.rulesL}</span>
      <span className="card-t">{t.rulesT}</span>
      <span className="up-d">{t.rulesD}</span>
      {LINES.map((k) => {
        const col = data.columns[k];
        const offered = data.seen[col].filter((s) => !draft[k].some((x) => x.toLowerCase() === s.name.toLowerCase()));
        const listId = "rl-" + k;
        return (
          <div key={k} className="rl-line">
            <div className="rl-head"><b>{t.lines[k]}</b><span>{t.cols[col]}</span></div>
            <div className="rl-chips">
              {draft[k].map((n) => {
                const r = rowsOf(k, n);
                return (
                  <span key={n} className={"rl-chip" + (r ? "" : " off")} title={r ? t.rows(r) : t.none}>
                    <bdi>{n}</bdi><small>{r ? t.rows(r) : t.none}</small>
                    <button type="button" aria-label={t.remove(n)} onClick={() => remove(k, n)}>×</button>
                  </span>
                );
              })}
            </div>
            <form className="rl-add" onSubmit={(e) => { e.preventDefault(); add(k, typed[k] ?? ""); }}>
              <input list={listId} value={typed[k] ?? ""} placeholder={t.addPh} aria-label={t.lines[k] + " · " + t.add}
                onChange={(e) => setTyped({ ...typed, [k]: e.target.value })} />
              <datalist id={listId}>{offered.map((s) => <option key={s.name} value={s.name}>{t.rows(s.rows)}</option>)}</datalist>
              <button type="submit" className="b-second">{t.add}</button>
            </form>
          </div>
        );
      })}
      {err && <span className="us-err" role="alert">{err}</span>}
      <div className="rl-foot">
        <button type="button" className="b-primary" disabled={busy || !dirty} onClick={save}>{t.saveRules}</button>
        <button type="button" className="b-second" disabled={busy || same(draft, data.defaults)} onClick={() => { setDraft(data.defaults); setErr(""); }}>{t.reset}</button>
        {dirty && <span className="rl-dirty">{t.unsaved}</span>}
      </div>
    </section>
  );
}
