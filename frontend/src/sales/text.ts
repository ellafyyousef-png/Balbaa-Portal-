// Copy for the managers' sales screen. Ported from the owner's design (AreaView.dc.html, T.en / T.ar),
// with the Arabic kept formal. Lines marked "not in design" cover real-API states the design does not show.
import { Lang } from "../i18n";

const en = {
  brand: "Balbaa", workspace: "Pharmacies · Sales", navLabel: "Main menu", soon: "Soon",
  nav: ["Overview", "Branches", "Beauty", "Stock", "Reports"], settings: "Settings", langL: "Language",
  soonToast: "This section comes next.", signOut: "Sign out",
  greet: ["Good morning", "Good afternoon", "Good evening"],
  briefL: "DAILY BRIEF", through: (d: string) => "Data through " + d,
  heads: ["Everything is on pace today.", "One thing needs your attention today.", "Two things need your attention today.", "Three things need your attention today."],
  sumPace: (l: string, p: string) => l + " is at " + p + " of today’s pace",
  sumGrowth: (g: string, up: boolean) => (up ? ", " + g + " ahead of" : ", " + g + " behind") + " the same days last month.",
  sumWeak: (l: string, p: string) => " " + l + " is furthest behind at " + p + ".",
  sumAllGood: " Every line is on pace.",
  tgtMonth: "MONTHLY TARGET", tgtQuarter: "QUARTERLY TARGET",
  ofTarget: "of target", expected: "Where you should be by today",
  leftTxt: (a: string, u: string, d: string) => a + " " + u + " left · " + d + " a day", doneTxt: "Target reached",
  expTxt: (p: string) => "Expected today: " + p,
  status: ["On pace", "Slightly behind", "Behind"],
  perfL: "PERFORMANCE", daily: "Daily sales", weekly: "Weekly sales", periodL: "Period", periods: ["Month", "Quarter"], periodWords: ["This month", "This quarter"],
  vsLast: "vs last month", sold: "Sold", needed: "Needed to close", avgDay: "Daily target", avgWeek: "Weekly target",
  onPaceL: "BRANCHES ON PACE", onPaceSub: (n: string) => "of " + n + " branches",
  monthGone: "MONTH GONE", daysLeft: (n: string) => "days · " + n + " left",
  growthL: "GROWTH", vsSameDays: "vs the same days last month",
  linesL: "LINE TARGETS", linesT: "Where each line stands", lineSub: (s: string, t: string, u: string) => s + " of " + t + " " + u,
  attnL: "NEEDS ATTENTION", attnT: "Furthest behind pace", areaOf: (a: string) => "Area · " + a,
  lines: { total: "Total sales", pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "Cosmetics" },
  units: { egp: "EGP", pcs: "pcs" },
  noTarget: "No target", // not in design
  noData: "No sales loaded yet for your branches.", // not in design
  loading: "Loading…", failed: "Couldn’t load the numbers.", retry: "Try again", // not in design
};

const ar: typeof en = {
  brand: "بلبع", workspace: "صيدليات · المبيعات", navLabel: "القائمة الرئيسية", soon: "قريباً",
  nav: ["نظرة عامة", "الفروع", "التجميل", "المخزون", "التقارير"], settings: "الإعدادات", langL: "اللغة",
  soonToast: "هذا القسم في المرحلة التالية.", signOut: "تسجيل الخروج",
  greet: ["صباح الخير", "مساء الخير", "مساء الخير"],
  briefL: "ملخص اليوم", through: (d: string) => "البيانات حتى " + d,
  heads: ["كل شيء على المسار اليوم.", "شيء واحد يحتاج انتباهك اليوم.", "شيئان يحتاجان انتباهك اليوم.", "ثلاثة أشياء تحتاج انتباهك اليوم."],
  sumPace: (l: string, p: string) => l + " عند " + p + " من المطلوب حتى اليوم",
  sumGrowth: (g: string, up: boolean) => (up ? "، وأعلى بـ " : "، وأقل بـ ") + g + " من نفس الأيام في الشهر الماضي.",
  sumWeak: (l: string, p: string) => " أبعد بند عن المسار هو " + l + " عند " + p + ".",
  sumAllGood: " كل البنود على المسار.",
  tgtMonth: "تارجت الشهر", tgtQuarter: "تارجت الربع",
  ofTarget: "من التارجت", expected: "المفروض الوصول إليه اليوم",
  leftTxt: (a: string, u: string, d: string) => "باقي " + a + " " + u + " · " + d + " في اليوم", doneTxt: "تم تحقيق التارجت",
  expTxt: (p: string) => "المتوقع اليوم: " + p,
  status: ["على المسار", "متأخر قليلاً", "متأخر"],
  perfL: "الأداء", daily: "المبيعات اليومية", weekly: "المبيعات الأسبوعية", periodL: "الفترة", periods: ["الشهر", "الربع"], periodWords: ["هذا الشهر", "هذا الربع"],
  vsLast: "مقارنة بالشهر الماضي", sold: "المباع", needed: "المطلوب للإغلاق", avgDay: "التارجت اليومي", avgWeek: "التارجت الأسبوعي",
  onPaceL: "فروع على المسار", onPaceSub: (n: string) => "من " + n + " فرع",
  monthGone: "ما مضى من الشهر", daysLeft: (n: string) => "يوم · باقي " + n,
  growthL: "النمو", vsSameDays: "مقارنة بنفس الأيام في الشهر الماضي",
  linesL: "تارجت البنود", linesT: "موقف كل بند", lineSub: (s: string, t: string, u: string) => s + " من " + t + " " + u,
  attnL: "يحتاج انتباه", attnT: "الأبعد عن المسار", areaOf: (a: string) => "المنطقة · " + a,
  lines: { total: "إجمالي المبيعات", pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "الكوزمتكس" },
  units: { egp: "ج.م", pcs: "قطعة" },
  noTarget: "بلا تارجت",
  noData: "لا توجد مبيعات مرفوعة لفروعك حتى الآن.",
  loading: "جارٍ التحميل…", failed: "تعذّر تحميل الأرقام.", retry: "حاول مرة أخرى",
};

export const salesText = (lang: Lang) => (lang === "ar" ? ar : en);
export type SalesText = typeof en;
