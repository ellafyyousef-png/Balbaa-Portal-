import { useEffect, useRef, useState } from "react";
import { ApiError, BranchesResult, TargetsResult, DaysResult, downloadTemplate, ImportRow, sampleSalesFile, undoUpload, uploadDays, RowError, SalesResult, uploadSheet } from "../api";
import { Lang } from "../i18n";
import type { UploadData } from "./AdminPanel";
import { clock, day, fmtN, iso, money, periodsLabel, range, todayIso, weekdayShort, when } from "./format";
import { AdminText, Kind, adminText } from "./text";

type Master = "branches" | "users" | "sellers";
type Wired = "sales" | "targets" | Master;
const KINDS: Kind[] = ["sales", "branches", "targets", "users", "sellers"];
const WIRED: Kind[] = KINDS;
const TEMPLATE_FILES: Record<Kind, string> = { sales: "sales_template.xlsx", branches: "branches_template.xlsx", targets: "targets_template.xlsx", users: "users_template.xlsx", sellers: "beauty_sellers_template.xlsx" };
const STEP_MS = 550; // design: one reading step every 550 ms

type Result = { kind: "sales"; data: SalesResult } | { kind: "targets"; data: TargetsResult } | { kind: Master; data: BranchesResult };
type Up =
  | { stage: "idle" }
  | { stage: "reading"; file: File; kind: Wired; step: number; sample?: boolean }
  | { stage: "preview"; file: File; kind: Wired; result: Result; importing: boolean; sample?: boolean }
  | { stage: "done"; file: File; kind: Wired };

function errorText(t: AdminText, e: unknown): string {
  const s = e instanceof ApiError ? e.status : -1;
  if (s === 403) return t.eForbidden;
  if (s === 413) return t.eBig;
  if (s === 0) return t.eOffline;
  if (s === 422) return t.eFile((e as ApiError).detail ?? "");
  return t.eFailed;
}

export default function UploadsTab({ lang, data, todayIn, late, deadline, onChanged, toast }: {
  lang: Lang; data: UploadData; todayIn: boolean | null; late: boolean; deadline: number; onChanged: () => void; toast: (m: string) => void;
}) {
  const t = adminText(lang);
  const [kind, setKind] = useState<Wired>("sales");
  const [up, setUp] = useState<Up>({ stage: "idle" });
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The dry-run answer, kept aside until the reading steps have played.
  const pending = useRef<{ ok: true; result: Result } | { ok: false } | null>(null);
  const run = useRef(0);

  // sample: the "Try a sample file" sales file. It is only previewed, never imported.
  const start = (file: File | undefined, sample = false) => {
    setDrag(false);
    if (!file) return;
    setError(null);
    if (!file.name.toLowerCase().endsWith(".xlsx")) { setError(t.eType); return; }
    const id = ++run.current;
    const k: Wired = sample ? "sales" : kind;
    pending.current = null;
    setUp({ stage: "reading", file, kind: k, step: 0, sample });
    uploadSheet(k, file, true)
      .then((d) => { if (run.current === id) pending.current = { ok: true, result: { kind: k, data: d } as Result }; })
      .catch((e) => {
        if (run.current !== id) return;
        pending.current = { ok: false };
        setError(errorText(t, e)); // shown once the reading box closes
      });
  };

  // Reading steps: advance every 550 ms; after the last step, wait for the server, then show the preview.
  useEffect(() => {
    if (up.stage !== "reading") return;
    const timer = window.setInterval(() => {
      setUp((u) => {
        if (u.stage !== "reading") return u;
        if (u.step < 3) return { ...u, step: u.step + 1 };
        const p = pending.current;
        if (!p) return u;
        if (!p.ok) return { stage: "idle" };
        return { stage: "preview", file: u.file, kind: u.kind, result: p.result, importing: false, sample: u.sample };
      });
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [up.stage]);

  const trySample = async () => {
    setError(null);
    try { start(await sampleSalesFile(), true); } catch (e) { setError(errorText(t, e)); }
  };
  const template = async (k: Kind) => {
    try { await downloadTemplate(k, TEMPLATE_FILES[k]); toast(t.tplToast(t.kinds[k])); } catch { toast(t.tplFailed); }
  };

  const cancel = () => { run.current++; pending.current = null; setError(null); setUp({ stage: "idle" }); };

  const doImport = async () => {
    if (up.stage !== "preview" || up.importing) return;
    const { file, kind: k } = up;
    const id = run.current;
    setError(null);
    setUp({ ...up, importing: true });
    try {
      const d = await uploadSheet(k, file);
      if (run.current !== id) return;
      if (k === "sales" && (d as SalesResult).status === "skipped_duplicate") {
        setUp({ stage: "preview", file, kind: k, result: { kind: "sales", data: d as SalesResult }, importing: false });
        return;
      }
      setUp({ stage: "done", file, kind: k });
      toast(t.importedD(t.kinds[k]));
      onChanged();
    } catch (e) {
      if (run.current !== id) return;
      setError(errorText(t, e));
      setUp((u) => (u.stage === "preview" ? { ...u, importing: false } : u));
    }
  };

  return (
    <>
      <div className="row">
        <section className="card up">
          <div className="up-head">
            <div>
              <span className="eyebrow">{t.upL}</span>
              <span className="up-t">{t.upT}</span>
              <span className="up-d">{t.upD}</span>
            </div>
            {todayIn !== null && (
              <span className={"today " + (todayIn ? "p-good" : late ? "p-warn" : "p-mute")}>{todayIn ? t.todayDone : late ? t.todayMissing : t.todayWait(clock(lang, new Date(2000, 0, 1, deadline)))}</span>
            )}
          </div>

          {error && up.stage !== "reading" && (
            <div className="pv-note bad" role="alert"><b aria-hidden="true">!</b><span>{error}</span></div>
          )}

          {up.stage === "idle" && (
            <>
              <div className="kind-row">
                <span id="kind-l">{t.kindL}:</span>
                <div role="group" aria-labelledby="kind-l">
                  {KINDS.map((k) => {
                    const wired = WIRED.includes(k);
                    return (
                      <button key={k} type="button" className={"seg-btn" + (kind === k ? " on" : "")} aria-pressed={kind === k}
                        disabled={!wired} onClick={() => { setKind(k as Wired); setError(null); }}>
                        {t.kinds[k]}
                        {!wired && <span className="soon-pill">{t.soon}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className={"drop" + (drag ? " over" : "")}
                onDragOver={(e) => { e.preventDefault(); if (!drag) setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); start(e.dataTransfer.files?.[0]); }}>
                <span className="drop-ic" aria-hidden="true">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>
                </span>
                <span className="drop-t">{t.drop}</span>
                <span className="muted">{t.or} <u>{t.browse}</u> · {t.accept}</span>
                <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  aria-label={t.kinds[kind] + " · " + t.accept}
                  onChange={(e) => { start(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <div className="tpl-row">
                <button type="button" className="b-primary b-dark" onClick={trySample}>{t.sample}</button>
                <span className="muted" id="tpl-l">{t.templates}:</span>
                {KINDS.map((k) => (
                  <button key={k} type="button" className="b-undo" aria-describedby="tpl-l" onClick={() => template(k)}>{t.kinds[k]}</button>
                ))}
              </div>
            </>
          )}

          {up.stage === "reading" && (
            <div role="status" className="reading">
              <div className="reading-h">
                <span className="ring" aria-hidden="true" />
                <b>{t.reading}</b>
                <span className="muted ltr">{up.file.name}</span>
              </div>
              <div className="bar"><div style={{ width: Math.min(4, up.step + 1) * 25 + "%" }} /></div>
              <ol className="steps">
                {t.readSteps.map((label, i) => {
                  const cls = i < up.step ? "done" : i === up.step ? "cur" : "";
                  return <li key={i} className={cls}><span aria-hidden="true">{i < up.step ? "✓" : iso(lang, String(i + 1))}</span>{label}</li>;
                })}
              </ol>
            </div>
          )}

          {up.stage === "preview" && (
            <Preview t={t} lang={lang} file={up.file} result={up.result} importing={up.importing} sample={!!up.sample} onImport={doImport} onCancel={cancel} />
          )}

          {up.stage === "done" && (
            <div role="status" className="up-done">
              <span className="up-done-ic" aria-hidden="true">✓</span>
              <span className="up-done-t"><b>{t.importedT}</b><span>{t.importedD(t.kinds[up.kind])}</span></span>
              <button type="button" className="b-second" onClick={cancel}>{t.another}</button>
            </div>
          )}
        </section>

        <Calendar t={t} lang={lang} data={data} onRetry={onChanged} />
      </div>
      <History t={t} lang={lang} data={data} onRetry={onChanged} onChanged={onChanged} toast={toast} />
    </>
  );
}

function BadRows({ t, lang, bad, errors }: { t: AdminText; lang: Lang; bad: number; errors: RowError[] }) {
  if (bad === 0) return null;
  return (
    <div className="pv-note bad">
      <b aria-hidden="true">!</b>
      <div>
        <span>{t.badRows(fmtN(lang, bad))}{errors.length < bad ? " " + t.badMore(fmtN(lang, errors.length)) : ""}</span>
        {errors.length > 0 && (
          <ul>{errors.map((e) => <li key={e.row}>{t.rowL(fmtN(lang, e.row), e.reason)}</li>)}</ul>
        )}
      </div>
    </div>
  );
}

function Preview({ t, lang, file, result, importing, sample, onImport, onCancel }: {
  t: AdminText; lang: Lang; file: File; result: Result; importing: boolean; sample: boolean; onImport: () => void; onCancel: () => void;
}) {
  const sep = lang === "ar" ? "، " : ", ";
  let stats: [string, string][] = [];
  const notes: { cls: "warn" | "ok"; mark: string; text: string }[] = [];
  let bad: { n: number; errors: RowError[] } = { n: 0, errors: [] };
  const dup = result.kind === "sales" && result.data.status === "skipped_duplicate";

  if (result.kind === "sales" && result.data.status !== "skipped_duplicate") {
    const r = result.data;
    const oneDay = !!r.date_from && r.date_from === r.date_to;
    stats = [
      [t.pv.covers, range(lang, r.date_from, r.date_to, true)],
      [t.pv.rows, fmtN(lang, r.rows_ok)],
      [t.pv.branches, fmtN(lang, r.branches)],
      [t.pv.sellers, fmtN(lang, r.sellers)],
      [t.pv.net, money(lang, r.net_sales, t.egp)],
    ];
    if (r.unknown_branches.length) {
      notes.push({ cls: "warn", mark: "!", text: t.warnUnknown(fmtN(lang, r.unknown_branches.length), r.unknown_branches.map((u) => u.name).join(sep)) });
    }
    if (r.rows_ok > 0) {
      notes.push(r.days_already_loaded > 0
        ? { cls: "warn", mark: "!", text: oneDay ? t.warnReplace : t.warnReplaceN }
        : { cls: "ok", mark: "✓", text: oneDay ? t.okNew : t.okNewN });
    }
    bad = { n: r.rows_bad, errors: r.errors };
  } else if (result.kind === "targets") {
    const r = result.data;
    stats = [
      [t.pv.covers, periodsLabel(lang, r.periods)],
      [t.pv.rows, fmtN(lang, r.rows_ok)],
      [t.pv.branches, fmtN(lang, r.branches)],
      [t.pv.missing, fmtN(lang, r.missing)],
    ];
    if (r.rows_ok > 0) notes.push({ cls: "ok", mark: "✓", text: t.okTargets });
    bad = { n: r.rows_bad, errors: r.errors };
  } else if (result.kind !== "sales") {
    const r = result.data;
    // No "Rows" tile: the API doesn't report unchanged rows, so a total can't be shown honestly.
    stats = [
      [t.pv.added, fmtN(lang, r.created)],
      [t.pv.changed, fmtN(lang, r.updated)],
    ];
    if (result.kind === "users") notes.push({ cls: "ok", mark: "✓", text: t.usersNote });
    if (result.kind === "sellers") {
      const ns = r.no_sales ?? [];
      if (r.rows_bad === 0) notes.push({ cls: "ok", mark: "✓", text: t.okSellers });
      if (ns.length) notes.push({ cls: "warn", mark: "!", text: t.warnNoSales(fmtN(lang, ns.length), ns.join(sep)) });
    }
    bad = { n: r.rows_bad, errors: r.errors };
  }

  return (
    <div className="preview">
      <div className="pv-head">
        <div><b>{t.prevT}</b><span className="muted ltr">{file.name}</span></div>
        <span className="pv-kind">{t.kinds[result.kind]}</span>
      </div>
      {stats.length > 0 && (
        <div className="stats">
          {stats.map(([k, v]) => <div key={k} className="stat"><span>{k}</span><b>{v}</b></div>)}
        </div>
      )}
      {dup && <div className="pv-note warn" role="status"><b aria-hidden="true">!</b><span>{t.dup}</span></div>}
      {notes.map((n, i) => <div key={i} className={"pv-note " + n.cls}><b aria-hidden="true">{n.mark}</b><span>{n.text}</span></div>)}
      <BadRows t={t} lang={lang} bad={bad.n} errors={bad.errors} />
      {sample && <div className="pv-note ok" role="status"><b aria-hidden="true">i</b><span>{t.sampleNote}</span></div>}
      <div className="actions">
        {!dup && !sample && (
          <button type="button" className="b-primary b-dark" onClick={onImport} disabled={importing}>
            {importing && <span className="spin" aria-hidden="true" />}
            {t.importBtn}
          </button>
        )}
        <button type="button" className="b-second" onClick={onCancel} disabled={importing}>{sample ? t.close : t.cancel}</button>
      </div>
    </div>
  );
}

function Loading({ t, failed, onRetry }: { t: AdminText; failed: boolean; onRetry: () => void }) {
  return failed ? (
    <div className="pv-note bad" role="alert" style={{ alignItems: "center" }}>
      <b aria-hidden="true">!</b><span style={{ flex: 1 }}>{t.eFailed}</span>
      <button type="button" className="b-small" onClick={onRetry}>{t.retry}</button>
    </div>
  ) : <p className="muted" style={{ margin: 0 }}>{t.loading}</p>;
}

// One month per page, Saturday first; arrows move between months.
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const lastDay = (m: string) => { const [y, mo] = m.split("-").map(Number); return new Date(y, mo, 0); };

function Calendar({ t, lang, data, onRetry }: { t: AdminText; lang: Lang; data: UploadData; onRetry: () => void }) {
  const today = todayIso();
  const lastLoaded = data.days?.days[data.days.days.length - 1]?.date;
  const [month, setMonth] = useState<string | null>(null);
  const [cal, setCal] = useState<DaysResult | null>(null);
  const [failed, setFailed] = useState(false);
  const shown = month ?? (lastLoaded ? lastLoaded.slice(0, 7) : null);

  useEffect(() => {
    if (!shown) return;
    let live = true;
    const end = lastDay(shown);
    setCal(null); setFailed(false);
    uploadDays(`${shown}-${String(end.getDate()).padStart(2, "0")}`, end.getDate())
      .then((r) => { if (live) setCal(r); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [shown, data.days]);

  const step = (n: number) => {
    if (!shown) return;
    const [y, mo] = shown.split("-").map(Number);
    setMonth(ym(new Date(y, mo - 1 + n, 1)));
  };

  const days = cal?.days ?? [];
  const cells = days.map((d) => {
    const dt = day(d.date);
    const total = cal?.total_branches ?? 0;
    const ok = d.branches_loaded > 0 && d.branches_loaded >= total, isToday = d.date === today, future = d.date > today;
    const part = d.branches_loaded > 0 && !ok;
    const state = ok ? "ok" : part ? "part" : isToday ? "today" : future ? "future" : "miss";
    return {
      key: d.date, state, day: iso(lang, String(dt.getDate())), ok, isToday, future,
      wd: weekdayShort(lang, dt),
      part,
      tip: (future ? "" : (ok ? t.calOk : part ? t.calPartN(iso(lang, String(d.branches_loaded)), iso(lang, String(total)))
        : isToday ? t.calToday : t.calMiss) + " · ") + range(lang, d.date, d.date, false),
    };
  });
  const lead = days.length ? (day(days[0].date).getDay() + 1) % 7 : 0; // Saturday = 0
  const heads = Array.from({ length: 7 }, (_, i) => weekdayShort(lang, new Date(2026, 0, 3 + i))); // 3 Jan 2026 is a Saturday
  const past = cells.filter((c) => !c.future);
  const missDays = past.filter((c) => !c.ok && !c.part && !c.isToday).map((c) => c.wd + " " + c.day);
  const partDays = past.filter((c) => c.part).map((c) => c.wd + " " + c.day);
  const sep = lang === "ar" ? "، " : ", ";
  const loaded = past.filter((c) => c.ok).length;
  const title = shown ? lastDay(shown).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB",
    { month: "long", year: "numeric", numberingSystem: "latn" } as Intl.DateTimeFormatOptions) : "";
  const atNow = shown === today.slice(0, 7);

  return (
    <section className="card cal">
      <span className="eyebrow">{t.calL}</span>
      <div className="cal-head">
        <span className="card-t">{t.calT} · {title}</span>
        <div className="cal-nav">
          <button type="button" className="b-small" onClick={() => step(-1)} aria-label={t.calPrev} disabled={!shown}>{lang === "ar" ? "›" : "‹"}</button>
          <button type="button" className="b-small" onClick={() => step(1)} aria-label={t.calNext} disabled={!shown || atNow}>{lang === "ar" ? "‹" : "›"}</button>
        </div>
      </div>
      {data.failed || failed ? <Loading t={t} failed onRetry={() => { setFailed(false); onRetry(); }} />
        : !cal ? <Loading t={t} failed={false} onRetry={onRetry} /> : (
        <>
          <div className="cal-grid">
            {heads.map((h) => <span key={h} className="cal-wd">{h}</span>)}
            {Array.from({ length: lead }, (_, i) => <div key={"x" + i} className="blank" />)}
            {cells.map((c) => (
              <div key={c.key} title={c.tip} className={c.state}>
                <b>{c.day}</b><span className="sr">{c.tip}</span>
              </div>
            ))}
          </div>
          <div className="legend">
            <span><i style={{ background: "#CDEAD2" }} />{t.calOk}</span>
            <span><i style={{ background: "#F9E3B5" }} />{t.calPart}</span>
            <span><i style={{ background: "#F6CFCA" }} />{t.calMiss}</span>
            <span><i style={{ border: "1.5px dashed #16161A" }} />{t.calToday}</span>
          </div>
          <div className="cal-sum">
            <b>{t.calSumN(iso(lang, String(loaded)), iso(lang, String(past.length)))}</b>
            <span>{(missDays.length ? t.calMissList(missDays.join(sep)) : t.calAllIn)
              + (partDays.length ? " " + t.calPartList(partDays.join(sep)) : "") + " " + t.calBack}</span>
          </div>
        </>
      )}
    </section>
  );
}

const ST_PILL = { imported: "p-good", replaced: "p-mute", undone: "p-mute" } as const;

function History({ t, lang, data, onRetry, onChanged, toast }:
  { t: AdminText; lang: Lang; data: UploadData; onRetry: () => void; onChanged: () => void; toast: (m: string) => void }) {
  const rows: ImportRow[] | null = data.history;
  const [busy, setBusy] = useState<number | null>(null);
  const undo = async (h: ImportRow) => {
    setBusy(h.id);
    try { await undoUpload(h.id); toast(t.undone(h.file_name)); onChanged(); }
    catch { toast(t.undoFailed); }
    finally { setBusy(null); }
  };
  return (
    <section className="card hist">
      <span className="eyebrow">{t.histL}</span>
      <span className="card-t">{t.histT}</span>
      {!rows ? <Loading t={t} failed={data.failed} onRetry={onRetry} /> : rows.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>{t.histEmpty}</p>
      ) : (
        <div className="tbox">
          <table className="htable">
            <thead><tr>{t.histCols.map((c) => <th key={c}>{c}</th>)}<th><span className="sr">{t.undo}</span></th></tr></thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.id} style={h.status === "imported" ? undefined : { opacity: .6 }}>
                  <td className="fname">{h.file_name}</td>
                  <td>{t.kinds.sales}</td>
                  <td>{range(lang, h.date_from, h.date_to, false)}</td>
                  <td className="rows">{h.rows_ok ? fmtN(lang, h.rows_ok) : "—"}</td>
                  <td>{h.imported_by ?? "—"}</td>
                  <td>{when(lang, h.imported_at, { today: t.today, yesterday: t.yesterday })}</td>
                  <td>
                    <span className={"pill " + ST_PILL[h.status]}>{h.status === "imported" ? t.stImported : h.status === "replaced" ? t.stReplaced : t.stUndone}</span>
                    {h.rows_bad > 0 && <span className="sub">{t.histBad(fmtN(lang, h.rows_bad))}</span>}
                    {h.unknown_branches.length > 0 && (
                      <span className="sub" title={h.unknown_branches.join(lang === "ar" ? "، " : ", ")}>{t.histUnknown(fmtN(lang, h.unknown_branches.length))}</span>
                    )}
                  </td>
                  <td style={{ textAlign: "end" }}>
                    {h.can_undo && <button type="button" className="b-undo" aria-label={t.undoL(h.file_name)} disabled={busy !== null} onClick={() => undo(h)}>{t.undo}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
