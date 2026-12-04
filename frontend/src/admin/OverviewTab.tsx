import { useCallback, useEffect, useMemo, useState } from "react";
import { englishCopy } from "../translit";
import { AdminOverview, LogRow, getAdminOverview, getChangeLog } from "../api";
import { Lang } from "../i18n";
import type { UploadData } from "./AdminPanel";
import { clock, day, dayMonth, dayMonthYear, fmtN, iso, periodName, range, when } from "./format";
import "./users.css";

// Copy from the owner's design (AdminPanel.dc.html, tOverview). The design read files from a Drive folder;
// here the gauge counts days loaded this month and the table lists the last imported sales files.
const TX = {
  en: {
    healthL: "DATA HEALTH", lastRefresh: (h: string) => `Last refreshed ${h}`,
    heads: ["Everything is ready for today.", "One thing needs fixing before people see the numbers.", "Two things need fixing before people see the numbers.", "Three things need fixing before people see the numbers.", "Four things need fixing before people see the numbers."],
    iss: {
      today: ["Today’s file isn’t in yet", "Upload today’s sales file from the Uploads tab."],
      users: ["Users with a problem", "They can’t sign in, or see the wrong branches"],
      targets: (m: string) => [`Missing targets for ${m}`, "These branches show no achievement"],
      unlisted: ["Branch names in sales that aren’t in the list", "Their sales don’t count for any branch"],
    },
    ok: {
      today: ["Today’s file is in", (d: string) => `Figures are up to date through ${d}`] as const,
      wait: ["Today’s file isn’t due yet", (h: string) => `Upload it by ${h}`] as const,
      users: ["All users are set up", "Everyone can sign in and sees the right branches"] as const,
      targets: (m: string) => [`Targets for ${m} are complete`, (b: string) => `All ${b} branches have a target`] as const,
      unlisted: ["Every branch name in sales is in the list", "All sales count toward their branches"] as const,
    },
    daysL: "DAYS LOADED", daysSub: (n: number, m: string) => `of ${n} days in ${m}`, toFix: "Need fixing before the next refresh", issuesL: "OPEN ISSUES",
    periodsL: "LOADED PERIODS", periodsT: "What the dashboards can show", complete: "Complete", partial: (a: number, b: number) => `Partial · ${a} of ${b} days`, running: "In progress", empty: "No data",
    filesL: "SALES FILES", filesT: "Last files imported", colFile: "File", colKind: "Type", colCovers: "Covers", colRows: "Rows", colStatus: "Status",
    sales: "Daily sales", used: "Used", unknownNote: (n: number) => `${n} branch names not in the list`, badNote: (n: number) => `${n} rows skipped`, noFiles: "No files imported yet.",
    loading: "Loading…", failed: "Couldn’t load the overview.", retry: "Try again",
    logL: "RECENT CHANGES", logT: "What changed in the admin panel", logEmpty: "No changes yet.", today: "Today", yesterday: "Yesterday",
    kinds: { sales: "sales", branches: "branch list", users: "users", targets: "targets", sellers: "beauty sellers" } as Record<string, string>,
    lg: {
      upload: (f: string, k: string) => `Imported ${f} (${k})`, undo: (f: string) => `Undid ${f}`, add: (n: string) => `Added the account ${n}`, edit: (n: string) => `Edited ${n}`,
      pw: (n: string) => `Set a new password for ${n}`, mypw: (n: string) => `${n} changed their own password`, pwok: (n: string) => `Approved the password reset request from ${n}`, pwno: (n: string) => `Rejected the password reset request from ${n}`, pwreset: (n: string) => `${n} set a new password after approval`, rules: () => "Changed the line rules", deadline: (h: string) => `Set the daily upload deadline to ${h}`, del: (n: string) => `Deleted the account ${n}`, on: (n: string) => `Allowed ${n} to sign in`,
      off: (n: string) => `Stopped ${n} from signing in`, addB: (n: string) => `Added the branch ${n}`, editB: (n: string) => `Edited the branch ${n}`,
      move: (b: string, t: string) => moveLine("en", b, t), unmove: (b: string, t: string) => `Undid the move of ${b}, back in ${t}`,
    } as Record<string, (a: string, b: string) => string>,
  },
  ar: {
    healthL: "سلامة البيانات", lastRefresh: (h: string) => `آخر تحديث ${h}`,
    heads: ["كل شيء جاهز لليوم.", "شيء واحد يحتاج إصلاحاً قبل أن يرى الناس الأرقام.", "شيئان يحتاجان إصلاحاً قبل أن يرى الناس الأرقام.", "ثلاثة أشياء تحتاج إصلاحاً قبل أن يرى الناس الأرقام.", "أربعة أشياء تحتاج إصلاحاً قبل أن يرى الناس الأرقام."],
    iss: {
      today: ["ملف اليوم لم يُرفع بعد", "ارفع ملف مبيعات اليوم من تبويب الرفع اليومي."],
      users: ["مستخدمون لديهم مشكلة", "لا يستطيعون الدخول أو يرون فروعاً خطأ"],
      targets: (m: string) => [`تارجت ناقص لشهر ${m}`, "هذه الفروع بلا نسبة تحقيق"],
      unlisted: ["أسماء فروع في المبيعات غير موجودة في القائمة", "مبيعاتها لا تُحسب لأي فرع"],
    },
    ok: {
      today: ["ملف اليوم مرفوع", (d: string) => `الأرقام محدّثة حتى ${d}`] as const,
      wait: ["لم يحن موعد ملف اليوم بعد", (h: string) => `يُرفع قبل الساعة ${h}`] as const,
      users: ["حسابات المستخدمين سليمة", "الجميع يستطيع الدخول ويرى فروعه الصحيحة"] as const,
      targets: (m: string) => [`تارجت شهر ${m} مكتمل`, (b: string) => `كل الفروع لها تارجت · عدد الفروع: ${b}`] as const,
      unlisted: ["كل أسماء الفروع في المبيعات موجودة في القائمة", "كل المبيعات تُحسب لفروعها"] as const,
    },
    daysL: "أيام محمّلة", daysSub: (n: number, m: string) => `من ${n} يوماً في ${m}`, toFix: "تحتاج إصلاحاً قبل التحديث القادم", issuesL: "مشكلات مفتوحة",
    periodsL: "الفترات المحمّلة", periodsT: "ما تستطيع اللوحات عرضه", complete: "مكتمل", partial: (a: number, b: number) => `جزئي · ${a} من ${b} يوماً`, running: "جارٍ", empty: "بلا بيانات",
    filesL: "ملفات المبيعات", filesT: "آخر الملفات المستوردة", colFile: "الملف", colKind: "النوع", colCovers: "الفترة", colRows: "الصفوف", colStatus: "الحالة",
    sales: "تصدير مبيعات", used: "مستخدم", unknownNote: (n: number) => `${n} أسماء فروع غير موجودة في القائمة`, badNote: (n: number) => `${n} صف متجاهل`, noFiles: "لم يُستورد أي ملف بعد.",
    loading: "جارٍ التحميل…", failed: "تعذّر تحميل النظرة العامة.", retry: "حاول مرة أخرى",
    logL: "آخر التغييرات", logT: "ما تغيّر في لوحة الإدارة", logEmpty: "لا توجد تغييرات بعد.", today: "اليوم", yesterday: "أمس",
    kinds: { sales: "مبيعات", branches: "قائمة الفروع", users: "المستخدمون", targets: "التارجت", sellers: "بائعو التجميل" } as Record<string, string>,
    lg: {
      upload: (f: string, k: string) => `استيراد ${f} (${k})`, undo: (f: string) => `تراجع عن ${f}`, add: (n: string) => `إضافة حساب ${n}`, edit: (n: string) => `تعديل ${n}`,
      pw: (n: string) => `تعيين كلمة مرور جديدة لـ ${n}`, mypw: (n: string) => `${n} غيّر كلمة المرور الخاصة به`, pwok: (n: string) => `الموافقة على طلب استعادة كلمة المرور من ${n}`, pwno: (n: string) => `رفض طلب استعادة كلمة المرور من ${n}`, pwreset: (n: string) => `${n} عيّن كلمة مرور جديدة بعد الموافقة`, rules: () => "تعديل قواعد البنود", deadline: (h: string) => `ضبط موعد الرفع اليومي على ${h}`, del: (n: string) => `حذف حساب ${n}`, on: (n: string) => `السماح لـ ${n} بالدخول`,
      off: (n: string) => `إيقاف دخول ${n}`, addB: (n: string) => `إضافة فرع ${n}`, editB: (n: string) => `تعديل فرع ${n}`,
      move: (b: string, t: string) => moveLine("ar", b, t), unmove: (b: string, t: string) => `تراجع عن نقل ${b}، وعاد إلى ${t}`,
    } as Record<string, (a: string, b: string) => string>,
  },
};
const LOG_C: Record<string, string> = { pwok: "#2F7D43", pwno: "#B42318", upload: "#2F7D43", add: "#2F7D43", addB: "#2F7D43", on: "#2F7D43", del: "#B42318", off: "#8A5300", undo: "#8A5300", move: "#5B3FA6", unmove: "#8A5300" };
// A move's detail is "sector · area", plus " · YYYY-MM-DD" when only the days from that date moved.
function moveLine(lang: "ar" | "en", b: string, detail: string): string {
  const m = detail.match(/^(.*) · (\d{4}-\d{2}-\d{2})$/);
  const to = m ? m[1] : detail;
  const h = m ? (lang === "ar" ? "من " : "from ") + dayMonthYear(lang, day(m[2])) : lang === "ar" ? "كل السجل" : "all history";
  return lang === "ar" ? `نقل ${b} إلى ${to} (${h})` : `Moved ${b} to ${to} (${h})`;
}
const TONE = {
  bad: { background: "#FDECEA", color: "#B42318" }, warn: { background: "#FFF1D6", color: "#8A5300" },
  ok: { background: "#E6F4EA", color: "#2F7D43" }, wait: { background: "#F1F0F5", color: "#6B6A75" },
};
const SHIELD = "M12 2l8 4v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6z";

export default function OverviewTab({ lang, data, todayIn, late, deadline, refreshedAt, goTo }:
  { lang: Lang; data: UploadData; todayIn: boolean | null; late: boolean; deadline: number; refreshedAt: Date | null; goTo: (tab: "uploads" | "users" | "branches" | "targets") => void }) {
  const t = TX[lang];
  const ar = lang === "ar";
  const n = (x: number) => iso(lang, String(x));
  const [ovRaw, setOv] = useState<AdminOverview | null>(null);
  const ov = useMemo(() => (ovRaw && !ar ? englishCopy(ovRaw) : ovRaw), [ovRaw, ar]);
  const [failed, setFailed] = useState(false);
  const [logRaw, setLogRows] = useState<LogRow[]>([]);
  const logRows = useMemo(() => (ar ? logRaw : englishCopy(logRaw)), [logRaw, ar]);
  const load = useCallback(() => {
    setFailed(false);
    getAdminOverview().then(setOv).catch(() => setFailed(true));
    getChangeLog().then(setLogRows).catch(() => setLogRows([]));
  }, []);
  useEffect(load, [load, data.history]);

  if (failed) return <section className="card us-card" role="alert"><p className="muted">{t.failed}</p><button type="button" className="b-second" style={{ alignSelf: "flex-start" }} onClick={load}>{t.retry}</button></section>;
  if (!ov) return <section className="card us-card"><p className="muted">{t.loading}</p></section>;

  const monthOnly = (p: string) => periodName(lang, p).replace(/\s*\S+$/, "");
  const tm = monthOnly(ov.month);
  const tg = t.iss.targets(tm), tgOk = t.ok.targets(tm);
  const checks: { n: string; title: string; sub: string; tone: "bad" | "warn" | "ok" | "wait"; go: () => void }[] = [
    late ? { n: "!", title: t.iss.today[0], sub: t.iss.today[1], tone: "warn", go: () => goTo("uploads") }
      : todayIn ? { n: "✓", title: t.ok.today[0], sub: ov.through ? t.ok.today[1](dayMonth(lang, new Date(ov.through + "T00:00"))) : "", tone: "ok", go: () => goTo("uploads") }
      : { n: "…", title: t.ok.wait[0], sub: t.ok.wait[1](clock(lang, new Date(2000, 0, 1, deadline))), tone: "wait", go: () => goTo("uploads") },
    ov.users_with_issues > 0 ? { n: n(ov.users_with_issues), title: t.iss.users[0], sub: t.iss.users[1], tone: "bad", go: () => goTo("users") }
      : { n: "✓", title: t.ok.users[0], sub: t.ok.users[1], tone: "ok", go: () => goTo("users") },
    ov.no_target > 0 ? { n: n(ov.no_target), title: tg[0], sub: tg[1], tone: "bad", go: () => goTo("targets") }
      : { n: "✓", title: tgOk[0], sub: tgOk[1](n(ov.branches)), tone: "ok", go: () => goTo("targets") },
    ov.unlisted > 0 ? { n: n(ov.unlisted), title: t.iss.unlisted[0], sub: t.iss.unlisted[1], tone: "bad", go: () => goTo("branches") }
      : { n: "✓", title: t.ok.unlisted[0], sub: t.ok.unlisted[1], tone: "ok", go: () => goTo("branches") },
  ];
  const rank = { bad: 0, warn: 1, wait: 2, ok: 3 };
  checks.sort((a, b) => rank[a.tone] - rank[b.tone]);
  const issues = checks.filter((c) => c.tone === "bad" || c.tone === "warn");
  const total = (late ? 1 : 0) + ov.users_with_issues + ov.no_target + ov.unlisted;
  const cur = ov.periods[0];
  const pct = cur && cur.days ? cur.days_loaded / cur.days * 100 : 0;
  const files = (data.history ?? []).slice(0, 8);

  return (
    <>
      <div className="ov-row" role="tabpanel">
        <section className="ov-health">
          <div className="ov-hh">
            <span aria-hidden="true" className="ov-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={SHIELD} /></svg></span>
            <div><span className="ov-eb">{t.healthL}</span>{refreshedAt && <span className="ov-eb2">{t.lastRefresh(clock(lang, refreshedAt))}</span>}</div>
          </div>
          <h2>{t.heads[Math.min(4, issues.length)]}</h2>
          <div className="ov-iss">
            {checks.map((i) => (
              <button key={i.title} type="button" onClick={i.go} className={"ov-c-" + i.tone}>
                <span className="ov-n" style={TONE[i.tone]}>{i.n}</span>
                <span className="ov-it"><b>{i.title}</b><span>{i.sub}</span></span>
                <span aria-hidden="true" className="ov-arr">{ar ? "←" : "→"}</span>
              </button>
            ))}
          </div>
        </section>
        <div className="ov-side">
          <div className="ov-tiles">
            <section className="ov-gauge">
              <span className="ov-gl">{t.daysL}</span>
              <div className="ov-arc">
                <svg width="150" height="84" viewBox="0 0 150 84" aria-hidden="true"><path d="M12 78 A63 63 0 0 1 138 78" fill="none" stroke="#FFFFFF" strokeOpacity=".7" strokeWidth="10" strokeLinecap="round" pathLength={100} /><path d="M12 78 A63 63 0 0 1 138 78" fill="none" stroke="#2F7D43" strokeWidth="10" strokeLinecap="round" pathLength={100} strokeDasharray={`${pct} 100`} /></svg>
                <span>{n(cur?.days_loaded ?? 0)}</span>
              </div>
              <span className="ov-gs">{cur ? t.daysSub(cur.days, monthOnly(cur.period)) : ""}</span>
            </section>
            <section className="ov-open">
              <div><span>{n(total)}</span><small>{t.toFix}</small></div>
              <span className="ov-ol">{t.issuesL}</span>
            </section>
          </div>
          <section className="ov-periods">
            <span className="eyebrow">{t.periodsL}</span>
            <span className="card-t">{t.periodsT}</span>
            {ov.periods.map((p, i) => {
              const q = p.period.includes("Q");
              const [state, style] = p.days_loaded === 0 ? [t.empty, "p-mute"] : q ? [t.running, "p-warn"] : p.days_loaded >= p.days ? [t.complete, "p-good"] : [t.partial(p.days_loaded, p.days), "p-warn"];
              return <div key={i} className="ov-p"><span>{periodName(lang, p.period)}</span><span className={"pill " + style}>{state}</span></div>;
            })}
          </section>
        </div>
      </div>
      <section className="card us-card">
        <div className="us-head-t"><span className="eyebrow">{t.filesL}</span><span className="card-t">{t.filesT}</span></div>
        <div style={{ overflowX: "auto" }}>
          <table className="htable ov-files">
            <thead><tr><th>{t.colFile}</th><th>{t.colKind}</th><th>{t.colCovers}</th><th className="num">{t.colRows}</th><th>{t.colStatus}</th></tr></thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.id}>
                  <td className="fname">{f.file_name}</td>
                  <td>{t.sales}</td>
                  <td>{range(lang, f.date_from, f.date_to, true)}</td>
                  <td className="num rows">{fmtN(lang, f.rows_ok)}</td>
                  <td><span className={"pill " + (f.unknown_branches.length ? "p-warn" : "p-good")}>{t.used}</span>
                    {f.unknown_branches.length > 0 && <span className="sub">{t.unknownNote(f.unknown_branches.length)}</span>}
                    {f.rows_bad > 0 && <span className="sub">{t.badNote(f.rows_bad)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {files.length === 0 && <p className="us-empty">{t.noFiles}</p>}
        </div>
      </section>
      <section className="card ov-log">
        <span className="eyebrow">{t.logL}</span><span className="card-t">{t.logT}</span>
        {logRows.map((g, i) => {
          const fn = t.lg[g.kind];
          const text = !fn ? g.subject : g.kind === "upload" ? fn(g.subject, t.kinds[g.detail ?? ""] ?? g.detail ?? "") : fn(g.subject, g.detail ?? "");
          return (
            <div key={i} className="ov-lg">
              <span aria-hidden="true" style={{ background: LOG_C[g.kind] ?? "#16161A" }} />
              <span className="ov-lt">{text}</span>
              <span className="ov-la">{when(lang, g.at, { today: t.today, yesterday: t.yesterday })}</span>
            </div>
          );
        })}
        {logRows.length === 0 && <p className="ov-le">{t.logEmpty}</p>}
      </section>
    </>
  );
}

