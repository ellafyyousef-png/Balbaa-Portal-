import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, BranchesResult, DaysResult, ImportRow, Me, SalesResult, uploadDays, uploadHistory, uploadSheet } from "./api";
import { Lang } from "./i18n";

type Kind = "sales" | "branches";

const TX = {
  ar: {
    title: "الرفع اليومي", hello: (n: string) => "أهلاً، " + n, signOut: "تسجيل الخروج",
    kindL: "نوع الملف", kinds: { sales: "مبيعات يومية", branches: "قائمة الفروع" },
    salesD: "ملف المبيعات من نظام الصيدلية. كل فرع ويوم في الملف بيتكتب من جديد، والملف المكرر بيتجاهل.",
    branchesD: "شيت الفروع: كود الفرع، اسم الفرع، المنطقة، القطاع. الفروع الجديدة بتتضاف والقديمة بتتحدث.",
    drop: "اسحب الملف هنا", or: "أو", browse: "اختر ملفاً", accept: "Excel (.xlsx)",
    importBtn: "استيراد", importing: "جارٍ الاستيراد…", change: "ملف آخر",
    doneT: "تم الاستيراد", dupT: "الملف ده اترفع قبل كده", dupD: "مفيش حاجة اتغيرت.",
    rowsOk: "صفوف اتسجلت", rowsBad: "صفوف فيها مشكلة", days: "أيام اتكتبت من جديد", covers: "الفترة",
    created: "فروع جديدة", updated: "فروع اتعدلت",
    unknownT: "فروع مش موجودة في القائمة", unknownD: "مبيعاتها ما اتحسبتش. ضيفها في شيت الفروع وارفع الملف تاني.",
    rowsN: (n: number) => n + " صف", badT: "صفوف فيها مشكلة", rowL: (n: number) => "صف " + n,
    eForbidden: "الشاشة دي للأدمن بس.", eBig: "الملف أكبر من 50 ميجا.", eOffline: "مش قادرين نوصل للسيرفر.",
    eFailed: "حصل خطأ. جرّب تاني.", eFile: "الملف ده مش مظبوط: ",
    calT: "الأيام المرفوعة", calSub: (d: string) => "آخر 14 يوم لحد " + d, calSum: (a: number, b: number) => a + " من " + b + " يوم مرفوعين",
    calMiss: "ناقص", calPart: (a: number, b: number) => a + " من " + b + " فرع", calFull: "كل الفروع",
    calBack: "ملف متأخر ليوم فات بيترفع بنفس الطريقة، وبيملا اليوم ده بس.",
    histT: "سجل الرفع", histCols: ["الملف", "الفترة", "الصفوف", "بواسطة", "الوقت"], histEmpty: "لسه مفيش ملفات اترفعت.",
    badN: (n: number) => n + " فيها مشكلة", unknownN: (n: number) => n + " فرع مش معروف",
  },
  en: {
    title: "Daily uploads", hello: (n: string) => "Hi, " + n, signOut: "Sign out",
    kindL: "File type", kinds: { sales: "Daily sales", branches: "Branch list" },
    salesD: "The sales export from the pharmacy system. Every branch and day in the file is replaced; a file already imported is skipped.",
    branchesD: "Branch sheet: branch code, branch name, area, sector. New branches are added and existing ones updated.",
    drop: "Drag the file here", or: "or", browse: "choose a file", accept: "Excel (.xlsx)",
    importBtn: "Import", importing: "Importing…", change: "Another file",
    doneT: "Imported", dupT: "This file was already imported", dupD: "Nothing changed.",
    rowsOk: "Rows saved", rowsBad: "Rows with problems", days: "Days replaced", covers: "Covers",
    created: "New branches", updated: "Updated branches",
    unknownT: "Branches not in the list", unknownD: "Their sales weren’t counted. Add them to the branch sheet and upload the file again.",
    rowsN: (n: number) => n + " rows", badT: "Rows with problems", rowL: (n: number) => "Row " + n,
    eForbidden: "This screen is for admins only.", eBig: "The file is larger than 50 MB.", eOffline: "Can’t reach the server.",
    eFailed: "Something went wrong. Try again.", eFile: "This file isn’t right: ",
    calT: "Days loaded", calSub: (d: string) => "Last 14 days up to " + d, calSum: (a: number, b: number) => a + " of " + b + " days in",
    calMiss: "Missing", calPart: (a: number, b: number) => a + " of " + b + " branches", calFull: "All branches",
    calBack: "A late file for a past day goes in the same way. It fills that day only.",
    histT: "Upload history", histCols: ["File", "Covers", "Rows", "By", "When"], histEmpty: "No files uploaded yet.",
    badN: (n: number) => n + " with problems", unknownN: (n: number) => n + " unknown branches",
  },
};

type Result = { kind: "sales"; data: SalesResult } | { kind: "branches"; data: BranchesResult };

export default function AdminUploads({ lang, setLang, user, onSignOut }:
  { lang: Lang; setLang: (l: Lang) => void; user: Me; onSignOut: () => void }) {
  const t = TX[lang];
  const [kind, setKind] = useState<Kind>("sales");
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [history, setHistory] = useState<ImportRow[] | null>(null);
  const [cal, setCal] = useState<DaysResult | null>(null);

  // The calendar ends at the newest day in the latest file, or today if nothing is loaded.
  const refresh = useCallback(async () => {
    try {
      const h = await uploadHistory();
      setHistory(h);
      const end = h.map((r) => r.date_to).filter(Boolean).sort().pop() ?? undefined;
      setCal(await uploadDays(end));
    } catch {
      /* the upload card still works; the lists stay hidden */
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f); setResult(null); setError(null);
  };
  const reset = () => { setFile(null); setResult(null); setError(null); if (input.current) input.current.value = ""; };

  const run = async () => {
    if (!file || busy) return;
    setBusy(true); setError(null);
    try {
      const data = await uploadSheet(kind, file);
      setResult({ kind, data } as Result);
      refresh();
    } catch (e) {
      const s = e instanceof ApiError ? e.status : -1;
      setError(s === 403 ? t.eForbidden : s === 413 ? t.eBig : s === 0 ? t.eOffline
        : s === 422 ? t.eFile + ((e as ApiError).detail ?? "") : t.eFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <main className="main admin">
        <div className="top">
          <div className="brand">
            <b>{t.title}</b>
            <span className="small">{t.hello(user.name)}</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <div className="seg" role="group" aria-label="Language">
              <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
              <button type="button" aria-pressed={lang === "ar"} onClick={() => setLang("ar")}>ع</button>
            </div>
            <button type="button" className="btn ghost sm" onClick={onSignOut}>{t.signOut}</button>
          </div>
        </div>

        <section className="upcard">
          <div className="seg" role="group" aria-label={t.kindL}>
            {(["sales", "branches"] as Kind[]).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} disabled={busy}
                onClick={() => { setKind(k); reset(); }}>{t.kinds[k]}</button>
            ))}
          </div>
          <p className="sub">{kind === "sales" ? t.salesD : t.branchesD}</p>

          <label
            className={"drop" + (over ? " over" : "")}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
          >
            <input ref={input} type="file" accept=".xlsx" hidden disabled={busy}
              onChange={(e) => pick(e.target.files?.[0])} />
            {file ? (
              <b>{file.name}</b>
            ) : (
              <span>{t.drop} {t.or} <u>{t.browse}</u></span>
            )}
            <span className="small">{t.accept}</span>
          </label>

          {error && <div className="note err" role="alert"><b aria-hidden="true">!</b><span>{error}</span></div>}

          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" className="btn grow" disabled={!file || busy || !!result} onClick={run}>
              {busy && <span className="spinner" aria-hidden="true" />}
              <span>{busy ? t.importing : t.importBtn}</span>
            </button>
            {file && !busy && <button type="button" className="btn ghost" onClick={reset}>{t.change}</button>}
          </div>
        </section>

        {result && <ResultView t={t} result={result} />}
        {cal && <Calendar t={t} lang={lang} cal={cal} />}
        {history && <History t={t} lang={lang} rows={history} />}
      </main>
    </div>
  );
}

function ResultView({ t, result }: { t: Tx; result: Result }) {
  if (result.kind === "sales" && result.data.status === "skipped_duplicate") {
    return <div className="note warn rise" role="status"><b aria-hidden="true">!</b><span>{t.dupT}. {t.dupD}</span></div>;
  }
  const errors = "errors" in result.data ? result.data.errors : [];
  return (
    <section className="upcard rise" role="status">
      <h2>{t.doneT}</h2>
      <div className="tiles">
        {result.kind === "sales" && result.data.status === "imported" ? (
          <>
            <Tile label={t.rowsOk} value={result.data.rows_ok} />
            <Tile label={t.rowsBad} value={result.data.rows_bad} bad={result.data.rows_bad > 0} />
            <Tile label={t.days} value={result.data.days_replaced} />
            <Tile label={t.covers} value={result.data.date_from ? `${result.data.date_from} → ${result.data.date_to}` : "—"} />
          </>
        ) : result.kind === "branches" ? (
          <>
            <Tile label={t.created} value={result.data.created} />
            <Tile label={t.updated} value={result.data.updated} />
            <Tile label={t.rowsBad} value={result.data.rows_bad} bad={result.data.rows_bad > 0} />
          </>
        ) : null}
      </div>

      {result.kind === "sales" && result.data.status === "imported" && result.data.unknown_branches.length > 0 && (
        <div className="note warn">
          <b aria-hidden="true">!</b>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span><b>{t.unknownT}.</b> {t.unknownD}</span>
            <ul className="list">
              {result.data.unknown_branches.map((u) => <li key={u.name}>{u.name} · {t.rowsN(u.rows)}</li>)}
            </ul>
          </div>
        </div>
      )}

      {errors.length > 0 && (
        <details className="errs">
          <summary>{t.badT} ({errors.length})</summary>
          <ul className="list">
            {errors.map((e) => <li key={e.row}>{t.rowL(e.row)}: {e.reason}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

type Tx = (typeof TX)["ar"];
const dayFmt = (lang: Lang, iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso + "T00:00:00").toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", opts);

function Calendar({ t, lang, cal }: { t: Tx; lang: Lang; cal: DaysResult }) {
  const loaded = cal.days.filter((d) => d.branches_loaded > 0).length;
  const last = cal.days[cal.days.length - 1].date;
  return (
    <section className="upcard">
      <div>
        <h2>{t.calT}</h2>
        <span className="small">{t.calSub(dayFmt(lang, last, { day: "numeric", month: "long" }))} · {t.calSum(loaded, cal.days.length)}</span>
      </div>
      <ol className="cal">
        {cal.days.map((d) => {
          const state = d.branches_loaded === 0 ? "miss" : d.branches_loaded < cal.total_branches ? "part" : "ok";
          const label = state === "miss" ? t.calMiss : state === "part" ? t.calPart(d.branches_loaded, cal.total_branches) : t.calFull;
          return (
            <li key={d.date} className={state} title={label}>
              <span>{dayFmt(lang, d.date, { weekday: "short" })}</span>
              <b>{dayFmt(lang, d.date, { day: "numeric" })}</b>
              <small>{state === "ok" ? "✓" : state === "miss" ? "—" : d.branches_loaded}</small>
              <span className="sr">{label}</span>
            </li>
          );
        })}
      </ol>
      <span className="small">{t.calBack}</span>
    </section>
  );
}

function History({ t, lang, rows }: { t: Tx; lang: Lang; rows: ImportRow[] }) {
  const range = (r: ImportRow) => r.date_from
    ? dayFmt(lang, r.date_from, { day: "numeric", month: "short" }) + (r.date_to !== r.date_from ? " – " + dayFmt(lang, r.date_to!, { day: "numeric", month: "short" }) : "")
    : "—";
  return (
    <section className="upcard">
      <h2>{t.histT}</h2>
      {rows.length === 0 ? <p className="sub">{t.histEmpty}</p> : (
        <div className="tablebox">
          <table>
            <thead><tr>{t.histCols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="fname">{r.file_name}</td>
                  <td>{range(r)}</td>
                  <td>
                    {r.rows_ok}
                    {r.rows_bad > 0 && <span className="tag bad">{t.badN(r.rows_bad)}</span>}
                    {r.unknown_branches.length > 0 && <span className="tag warn" title={r.unknown_branches.join("، ")}>{t.unknownN(r.unknown_branches.length)}</span>}
                  </td>
                  <td>{r.imported_by ?? "—"}</td>
                  <td>{new Date(r.imported_at).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Tile({ label, value, bad }: { label: string; value: number | string; bad?: boolean }) {
  return (
    <div className={"tile" + (bad ? " bad" : "")}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
