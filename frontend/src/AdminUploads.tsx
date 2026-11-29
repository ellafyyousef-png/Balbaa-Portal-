import { useRef, useState } from "react";
import { ApiError, BranchesResult, Me, SalesResult, uploadSheet } from "./api";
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
      </main>
    </div>
  );
}

function ResultView({ t, result }: { t: (typeof TX)["ar"]; result: Result }) {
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

function Tile({ label, value, bad }: { label: string; value: number | string; bad?: boolean }) {
  return (
    <div className={"tile" + (bad ? " bad" : "")}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
