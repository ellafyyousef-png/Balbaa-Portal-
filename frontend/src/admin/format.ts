// Number and date formatting, matching the design: Latin digits, Arabic numbers wrapped in
// directional isolates, Arabic month and weekday names from ar-EG.
import { Lang } from "../i18n";

export const iso = (lang: Lang, s: string) => (lang === "ar" ? "⁦" + s + "⁩" : s);
export const fmtN = (lang: Lang, n: number) => iso(lang, Math.round(n).toLocaleString("en-US"));

const loc = (lang: Lang) => (lang === "ar" ? "ar-EG" : "en-GB");
const part = (lang: Lang, d: Date, o: Intl.DateTimeFormatOptions) =>
  d.toLocaleDateString(loc(lang), { ...o, numberingSystem: "latn" } as Intl.DateTimeFormatOptions);

export const day = (isoDate: string) => new Date(isoDate + "T00:00:00");
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const weekdayShort = (lang: Lang, d: Date) => part(lang, d, { weekday: "short" });
const monthShort = (lang: Lang, d: Date) => part(lang, d, { month: lang === "ar" ? "long" : "short" });
const monthLong = (lang: Lang, d: Date) => part(lang, d, { month: "long" });

// Header: 'Sunday, 22 November' / 'الأحد، 22 نوفمبر'
export const headerDate = (lang: Lang, d: Date) =>
  part(lang, d, { weekday: "long" }) + (lang === "ar" ? "، " : ", ") + iso(lang, String(d.getDate())) + " " + monthLong(lang, d);

// Sidebar: 'Sat, 21 Nov' / 'السبت 21 نوفمبر'
export const throughDate = (lang: Lang, d: Date) =>
  lang === "ar"
    ? part(lang, d, { weekday: "long" }) + " " + iso(lang, String(d.getDate())) + " " + monthLong(lang, d)
    : weekdayShort(lang, d) + ", " + d.getDate() + " " + monthShort(lang, d);

// '21 Nov' / '21 نوفمبر'
export const dayMonth = (lang: Lang, d: Date) => iso(lang, String(d.getDate())) + " " + monthShort(lang, d);
// '22 Nov 2026' / '22 نوفمبر 2026'
export const dayMonthYear = (lang: Lang, d: Date) => dayMonth(lang, d) + " " + iso(lang, String(d.getFullYear()));

export function range(lang: Lang, from: string | null, to: string | null, withYear: boolean): string {
  if (!from) return "—";
  const a = day(from), b = day(to ?? from);
  const one = withYear ? dayMonthYear : dayMonth;
  if (from === (to ?? from)) return one(lang, a);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return iso(lang, a.getDate() + "–" + b.getDate()) + " " + monthShort(lang, a) + (withYear ? " " + iso(lang, String(a.getFullYear())) : "");
  }
  return one(lang, a) + " – " + one(lang, b);
}

const hhmm = (lang: Lang, d: Date) => iso(lang, String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"));
export const clock = hhmm;

/** A whole hour with morning/evening spelled out: '9:00 صباحاً' / '9:00 AM', '9:00 مساءً' / '9:00 PM'. */
export function hourText(lang: Lang, h: number): string {
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return iso(lang, h12 + ":00") + " " + (lang === "ar" ? (h < 12 ? "صباحاً" : h === 12 ? "ظهراً" : "مساءً") : (h < 12 ? "AM" : "PM"));
}

// History 'When': 'Today 08:40', 'Yesterday 08:55', 'Thu 09:02', '1 Nov 10:12'
export function when(lang: Lang, at: string, words: { today: string; yesterday: string }): string {
  // A time without a zone (SQLite) is UTC on the server.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : at + "Z");
  if (isNaN(d.getTime())) return "—";
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86400000);
  const head = diff === 0 ? words.today : diff === 1 ? words.yesterday
    : diff > 1 && diff < 7 ? part(lang, d, { weekday: lang === "ar" ? "long" : "short" }) : dayMonth(lang, d);
  return head + " " + hhmm(lang, d);
}

// Net sales: '1.94M EGP' / '1.94M ج.م'
export function money(lang: Lang, s: string, unit: string): string {
  const n = Number(s);
  if (!isFinite(n)) return "—";
  const v = Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + "M" : Math.round(n).toLocaleString("en-US");
  return iso(lang, v) + " " + unit;
}

// Target period: '2026-11' -> 'Nov 2026' / 'نوفمبر 2026'; '2026-Q4' -> 'Q4 2026' / 'الربع الرابع 2026'
const QUARTERS_AR = ["الأول", "الثاني", "الثالث", "الرابع"];
export function periodName(lang: Lang, p: string): string {
  const [y, rest] = p.split("-");
  if (rest.startsWith("Q")) {
    const q = Number(rest.slice(1));
    return lang === "ar" ? "الربع " + QUARTERS_AR[q - 1] + " " + iso(lang, y) : "Q" + q + " " + y;
  }
  return monthShort(lang, new Date(Number(y), Number(rest) - 1, 1)) + " " + iso(lang, y);
}

// Preview 'Covers': 'Oct–Dec 2026 · Q4' / 'أكتوبر–ديسمبر 2026 · الربع الرابع'
export function periodsLabel(lang: Lang, periods: string[]): string {
  const months = periods.filter((p) => !p.includes("Q")).map((p) => new Date(Number(p.slice(0, 4)), Number(p.slice(5)) - 1, 1));
  const quarters = periods.filter((p) => p.includes("Q")).map((p) => periodName(lang, p).replace(/\s*\u2066?\d{4}\u2069?$/, ""));
  const parts: string[] = [];
  if (months.length) {
    const a = months[0], b = months[months.length - 1];
    parts.push((months.length > 1 ? monthShort(lang, a) + "–" + monthShort(lang, b) : monthShort(lang, a)) + " " + iso(lang, String(b.getFullYear())));
  }
  if (quarters.length) parts.push(quarters.join(lang === "ar" ? "، " : ", "));
  return parts.join(" · ") || "—";
}
