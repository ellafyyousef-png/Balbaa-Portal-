import { useCallback, useEffect, useMemo, useState } from "react";
import { englishCopy } from "../translit";
import { LineKey, TargetGrid, getTargets } from "../api";
import { Lang } from "../i18n";
import "./users.css";

// Copy from the owner's design (AdminPanel.dc.html, tTargets). Read-only: targets come from the targets sheet.
const TX = {
  en: { targetsL: "TARGET MAPPING", title: (p: string) => `Targets · ${p}`, periodL: "Period", sectorL: "Sector", all: "All", missOnly: "Missing only",
    lgOwn: "From the sheet", lgDerived: "Quarter = sum of its months", lgMissing: "Missing", missTxt: (n: number) => `${n} missing ${n === 1 ? "value" : "values"}`,
    colBranch: "Branch", total: "Total", fromMonths: "From the months", missing: "Missing", areaOf: (a: string) => `${a} area`,
    lines: { total: "Total sales", pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "Cosmetics" }, units: { egp: "EGP", pcs: "pcs" },
    quarter: (q: number, y: string) => `Q${q} ${y}`, loading: "Loading targets…", failed: "Couldn’t load the targets.", retry: "Try again" },
  ar: { targetsL: "Target mapping", title: (p: string) => `التارجت · ${p}`, periodL: "الفترة", sectorL: "القطاع", all: "الكل", missOnly: "الناقص فقط",
    lgOwn: "من الشيت", lgDerived: "الربع = مجموع شهوره", lgMissing: "ناقص", missTxt: (n: number) => `${n} قيمة ناقصة`,
    colBranch: "الفرع", total: "الإجمالي", fromMonths: "من الشهور", missing: "ناقص", areaOf: (a: string) => `منطقة ${a}`,
    lines: { total: "إجمالي المبيعات", pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "Cosmetics" }, units: { egp: "ج.م", pcs: "قطعة" },
    quarter: (q: number, y: string) => `الربع ${["الأول", "الثاني", "الثالث", "الرابع"][q - 1]} ${y}`, loading: "جارٍ تحميل التارجت…", failed: "تعذّر تحميل التارجت.", retry: "حاول مرة أخرى" },
};
const LINES: LineKey[] = ["total", "pushing", "must", "cosmetics"];
const UNIT: Record<LineKey, "egp" | "pcs"> = { total: "egp", pushing: "egp", must: "pcs", cosmetics: "egp" };

export default function TargetsTab({ lang }: { lang: Lang }) {
  const t = TX[lang];
  const ar = lang === "ar";
  const iso = (s: string | number) => (ar ? "⁦" + s + "⁩" : String(s));
  const fmt = (n: number) => iso(Math.round(n).toLocaleString("en-US"));
  const [period, setPeriod] = useState<string | undefined>();
  const [sector, setSector] = useState<number | null>(null);
  const [missOnly, setMissOnly] = useState(false);
  const [raw, setData] = useState<TargetGrid | null>(null);
  const data = useMemo(() => (raw && !ar ? englishCopy(raw) : raw), [raw, ar]);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); getTargets(period).then(setData).catch(() => setFailed(true)); }, [period]);
  useEffect(load, [load]);

  if (failed) return <section className="card us-card" role="alert"><p className="muted">{t.failed}</p><button type="button" className="b-second" style={{ alignSelf: "flex-start" }} onClick={load}>{t.retry}</button></section>;
  if (!data) return <section className="card us-card"><p className="muted">{t.loading}</p></section>;

  const label = (p: string) => {
    const q = p.match(/^(\d{4})-Q(\d)$/);
    if (q) return t.quarter(Number(q[2]), q[1]);
    return new Date(p + "-01T00:00:00").toLocaleDateString(ar ? "ar-EG" : "en-GB", { month: "long", year: "numeric", numberingSystem: "latn" } as Intl.DateTimeFormatOptions);
  };
  const inSector = data.rows.filter((r) => sector === null || r.sector_id === sector);
  const miss = (r: (typeof inSector)[number]) => LINES.some((ln) => r.lines[ln].source === "missing");
  const rows = missOnly ? inSector.filter(miss) : inSector;
  const missing = inSector.reduce((k, r) => k + LINES.filter((ln) => r.lines[ln].source === "missing").length, 0);
  const sums = LINES.map((ln) => inSector.reduce((k, r) => k + (r.lines[ln].value ?? 0), 0));

  return (
    <section className="card tg-card" role="tabpanel">
      <div className="us-head">
        <div className="us-head-t"><span className="eyebrow">{t.targetsL}</span><span className="card-t">{t.title(label(data.period))}</span></div>
        <div className="tg-tools">
          <div role="group" aria-label={t.periodL} className="tg-seg">
            {data.periods.map((p) => <button key={p} type="button" className={"seg-btn" + (p === data.period ? " on" : "")} aria-pressed={p === data.period} onClick={() => setPeriod(p)}>{label(p)}</button>)}
          </div>
          <div role="group" aria-label={t.sectorL} className="tg-seg">
            {[{ id: null as number | null, name: t.all }, ...data.sectors].map((s) => (
              <button key={String(s.id)} type="button" className={"seg-btn" + (sector === s.id ? " on" : "")} aria-pressed={sector === s.id} onClick={() => setSector(s.id)}>{s.name}</button>
            ))}
          </div>
          <label className="tg-miss"><input type="checkbox" checked={missOnly} onChange={(e) => setMissOnly(e.target.checked)} />{t.missOnly}</label>
        </div>
      </div>
      <div className="tg-legend">
        <span><i aria-hidden="true" style={{ background: "#FFFFFF", border: "1px solid #D9D8E0" }} />{t.lgOwn}</span>
        <span><i aria-hidden="true" style={{ background: "#FFF1D6" }} />{t.lgDerived}</span>
        <span><i aria-hidden="true" style={{ background: "#FDECEA" }} />{t.lgMissing}</span>
        <span className="tg-misscount" style={{ color: missing ? "#B42318" : "#2F7D43" }}>{t.missTxt(missing)}</span>
      </div>
      <div className="tg-wrap">
        <table className="tg-table">
          <thead><tr><th>{t.colBranch}</th>{LINES.map((ln) => <th key={ln} className="num">{t.lines[ln]}<small>{t.units[UNIT[ln]]}</small></th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><span className="tg-b"><b>{r.name}</b><span>{t.areaOf(r.area)}</span></span></td>
                {LINES.map((ln) => {
                  const c = r.lines[ln];
                  return (
                    <td key={ln} className={"num tg-" + c.source}>
                      {c.value === null ? t.missing : fmt(c.value)}
                      {c.source === "months" && <small>{t.fromMonths}</small>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>{t.total}</td>{sums.map((s, i) => <td key={i} className="num">{fmt(s)}</td>)}</tr></tfoot>
        </table>
      </div>
    </section>
  );
}
