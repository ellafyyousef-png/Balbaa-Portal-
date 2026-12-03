// Copy for the managers' sales screen. Ported from the owner's design (AreaView.dc.html, T.en / T.ar),
// with the Arabic kept formal. Lines marked "not in design" cover real-API states the design does not show.
import { Lang } from "../i18n";

const en = {
  brand: "Balbaa", workspace: "Pharmacies · Sales", navLabel: "Main menu", soon: "Soon",
  nav: ["Overview", "Branches", "Beauty", "Stock", "Reports"], settings: "Settings", langL: "Language",
  soonToast: "This section comes next.", signOut: "Sign out",
  greet: ["Good morning", "Good afternoon", "Good evening"],
  briefL: "DAILY BRIEF", through: (d: string) => "Data through " + d,
  heads: ["Every line and branch is on pace.", "1 issue today.", "2 issues today.", "3 issues today."],
  sumPace: (l: string, p: string) => l + " is at " + p + " of today’s pace",
  sumGrowth: (g: string, up: boolean) => (up ? ", " + g + " ahead of" : ", " + g + " behind") + " the same days last month.",
  sumWeak: (l: string, p: string) => " " + l + " is furthest below pace at " + p + ".",
  sumAllGood: " Every line is on pace.",
  tgtMonth: "MONTHLY TARGET", tgtQuarter: "QUARTERLY TARGET",
  ofTarget: "of target", expected: "Needed by today",
  leftTxt: (a: string, u: string, d: string) => a + " " + u + " left · " + d + " a day", doneTxt: "Target reached",
  expTxt: (p: string) => "Needed by today: " + p,
  status: ["On pace", "Slightly below pace", "Below pace"],
  perfL: "PERFORMANCE", daily: "Daily sales", weekly: "Weekly sales", periodL: "Period", periods: ["Month", "Quarter"], periodWords: ["This month", "This quarter"],
  vsLast: "vs the same days last month", sold: "Sold", needed: "Needed to close", avgDay: "Daily target", avgWeek: "Weekly target",
  onPaceL: "BRANCHES ON PACE", onPaceSub: (n: string) => "of " + n + " branches",
  monthGone: "MONTH GONE", daysLeft: (n: string) => "days · " + n + " left",
  growthL: "GROWTH", vsSameDays: "vs the same days last month",
  linesL: "LINE TARGETS", linesT: "Where each line stands", lineSub: (s: string, t: string, u: string) => s + " of " + t + " " + u,
  attnL: "BRANCHES", attnT: "3 branches furthest below pace", areaOf: (a: string) => "Area · " + a,
  lines: { total: "Total sales", pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "Cosmetics" },
  units: { egp: "EGP", pcs: "pcs" },
  noTarget: "No target", // not in design
  noData: "No sales loaded yet for your branches.", // not in design
  loading: "Loading", failed: "Couldn’t load the numbers.", retry: "Try again", // not in design
};

const ar: typeof en = {
  brand: "بلبع", workspace: "صيدليات · المبيعات", navLabel: "القائمة الرئيسية", soon: "قريباً",
  nav: ["نظرة عامة", "الفروع", "التجميل", "المخزون", "التقارير"], settings: "الإعدادات", langL: "اللغة",
  soonToast: "هذا القسم في المرحلة التالية.", signOut: "تسجيل الخروج",
  greet: ["صباح الخير", "مساء الخير", "مساء الخير"],
  briefL: "ملخص اليوم", through: (d: string) => "البيانات حتى " + d,
  heads: ["كل البنود والفروع وفق المعدل المطلوب.", "ملاحظة واحدة اليوم.", "ملاحظتان اليوم.", "ثلاث ملاحظات اليوم."],
  sumPace: (l: string, p: string) => l + " عند " + p + " من المطلوب حتى اليوم",
  sumGrowth: (g: string, up: boolean) => (up ? "، وأعلى بـ " : "، وأقل بـ ") + g + " من الأيام نفسها في الشهر الماضي.",
  sumWeak: (l: string, p: string) => " أقل بند في المعدل هو " + l + " عند " + p + ".",
  sumAllGood: " كل البنود وفق المعدل المطلوب.",
  tgtMonth: "تارجت الشهر", tgtQuarter: "تارجت الربع",
  ofTarget: "من التارجت", expected: "المطلوب حتى اليوم",
  leftTxt: (a: string, u: string, d: string) => "باقي " + a + " " + u + " · " + d + " في اليوم", doneTxt: "تم تحقيق التارجت",
  expTxt: (p: string) => "المطلوب حتى اليوم: " + p,
  status: ["وفق المعدل", "أقل من المعدل بقليل", "أقل من المعدل"],
  perfL: "الأداء", daily: "المبيعات اليومية", weekly: "المبيعات الأسبوعية", periodL: "الفترة", periods: ["الشهر", "الربع"], periodWords: ["هذا الشهر", "هذا الربع"],
  vsLast: "مقارنة بالأيام نفسها من الشهر الماضي", sold: "المباع", needed: "المطلوب للإغلاق", avgDay: "التارجت اليومي", avgWeek: "التارجت الأسبوعي",
  onPaceL: "فروع وفق المعدل", onPaceSub: (n: string) => "من " + n + " فرع",
  monthGone: "ما مضى من الشهر", daysLeft: (n: string) => "يوم · باقي " + n,
  growthL: "النمو", vsSameDays: "مقارنة بالأيام نفسها من الشهر الماضي",
  linesL: "تارجت البنود", linesT: "موقف كل بند", lineSub: (s: string, t: string, u: string) => s + " من " + t + " " + u,
  attnL: "الفروع", attnT: "أقل 3 فروع في المعدل", areaOf: (a: string) => "المنطقة · " + a,
  lines: { total: "إجمالي المبيعات", pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "الكوزمتكس" },
  units: { egp: "ج.م", pcs: "قطعة" },
  noTarget: "بلا تارجت",
  noData: "لا توجد مبيعات مرفوعة لفروعك حتى الآن.",
  loading: "جارٍ التحميل…", failed: "تعذّر تحميل الأرقام.", retry: "حاول مرة أخرى",
};

export const salesText = (lang: Lang) => (lang === "ar" ? ar : en);
export type SalesText = typeof en;
