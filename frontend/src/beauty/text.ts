// Copy for the beauty screen (beauty manager, beauty supervisor, admin). Ported from the owner's design
// (Beauty.dc.html, T.en / T.ar) with the Arabic kept formal. Lines marked "not in design" cover real-API states.
import { Lang } from "../i18n";

const en = {
  brand: "Balbaa", workspace: "Pharmacies · Beauty", navLabel: "Main menu", soon: "Soon",
  nav: ["Overview", "Beauty", "Branches", "Stock", "Reports"], langL: "Language", signOut: "Sign out",
  soonToast: "This section comes next.", greet: ["Good morning", "Good afternoon", "Good evening"],
  scopeL: "Sector", areaL: "Area", allSectors: "All sectors", allBranches: (n: string) => "All " + n + " branches",
  sectorName: (s: string) => (/sector/i.test(s) ? s : s + " sector"), areaName: (a: string) => (/area/i.test(a) ? a : a + " area"),
  search: "Search advisors", briefL: "BEAUTY BRIEF", through: (d: string) => "Data through " + d,
  heads: ["Beauty is on pace today.", "One thing needs your attention today.", "Two things need your attention today.", "Three things need your attention today."],
  sum: (l: string, p: string, sh: string, g: string, up: boolean) => l + " is at " + p + " of today’s pace. Beauty advisors sold " + sh + " of it, and sales are " + g + (up ? " ahead of" : " behind") + " the same days last month.",
  sumNoTarget: (l: string, sh: string, g: string, up: boolean) => "Beauty advisors sold " + sh + " of " + l + ", and sales are " + g + (up ? " ahead of" : " behind") + " the same days last month.", // not in design
  sumKpi: (k: string) => " Advisors trail branches on " + k + ".",
  tgtMonth: "MONTHLY TARGET", tgtQuarter: "QUARTERLY TARGET", ofTarget: "of target", expected: "Where you should be by today",
  leftTxt: (a: string, u: string, d: string) => a + " " + u + " left · " + d + " a day", doneTxt: "Target reached", expTxt: (p: string) => "Expected today: " + p,
  status: ["On pace", "Slightly behind", "Behind"], noTarget: "No target", // noTarget: not in design
  perfL: "PERFORMANCE", daily: "Daily sales", weekly: "Weekly sales", periodL: "Period", periods: ["Month", "Quarter"], periodWords: ["This month", "This quarter"],
  vsLast: "vs last month", byAdvisors: "Sold by beauty advisors", byRest: "Rest of the branch", needed: "Needed to close",
  avgDay: "Daily target", avgWeek: "Weekly target", advPart: (p: string) => "Advisors " + p,
  onPaceL: "BRANCHES ON PACE", onPaceSub: (n: string) => "of " + n + " branches", viewBranches: "View branch ranking",
  shareL: "ADVISOR SHARE", shareSub: (l: string) => "of " + l + " sold by advisors", viewAdvisors: "View advisors",
  linesL: "BEAUTY LINES", linesT: "Where each line stands", lineSub: (s: string, t: string, u: string) => s + " of " + t + " " + u,
  kpiL: "ADVISORS VS BRANCHES", kpiT: "How advisors sell compared with the branch", advisorsW: "Advisors", branchesW: "Branches",
  kpiN: [["AVT", "Average invoice value"], ["NOI/T", "Items per invoice"], ["RSP", "Average retail price"]],
  topL: "TOP BEAUTY ADVISORS", topT: "Highest sales this period", viewAllAdv: "All advisors",
  noAdvisors: "No beauty advisors yet. Upload the beauty sellers sheet from the admin panel.", // not in design
  lines: { cosmetics: "Cosmetics", must: "Cosmo must sale", tsf: "TSF" } as Record<string, string>, units: { egp: "EGP", pcs: "pcs" },
  drawerAdv: "Beauty advisors", drawerBr: "Beauty by branch", levelL: "Show", levels: ["Advisors", "Branches"], searchL: "Search", searchPh: "Name or branch",
  sortL: "Sort by", sortAdv: ["Highest sales", "Highest share of branch", "Lowest AVT vs branch"], sortBr: ["Lowest pace first", "Highest sales", "Lowest advisor share"],
  none: "Nothing matches.", close: "Close", back: "Back to the list", ofBranch: (p: string) => p + " of branch",
  advSub: (b: string, a: string) => b + " · " + (/area/i.test(a) ? a : a + " area"), brSub: (a: string) => (/area/i.test(a) ? a : a + " area"),
  detShare: "Share of branch", detSales: "Sold this period", detPace: "Pace today", detAdvShare: "Advisor share",
  sold: "Sold", target: "Target", branchTotal: "Branch total", advSold: "By the advisor", vsBranch: (v: string) => "branch " + v,
  noData: "No sales loaded yet.", // not in design
  roleNames: { cosmetics_manager: "Beauty manager", supervisor: "Beauty supervisor", admin: "System admin", owner: "Owner", top_management: "Top management" } as Record<string, string>,
};

const ar: typeof en = {
  brand: "بلبع", workspace: "صيدليات · التجميل", navLabel: "القائمة الرئيسية", soon: "قريباً",
  nav: ["نظرة عامة", "التجميل", "الفروع", "المخزون", "التقارير"], langL: "اللغة", signOut: "تسجيل الخروج",
  soonToast: "هذا القسم في المرحلة التالية.", greet: ["صباح الخير", "مساء الخير", "مساء الخير"],
  scopeL: "القطاع", areaL: "المنطقة", allSectors: "كل القطاعات", allBranches: (n) => "كل الفروع الـ" + n,
  sectorName: (s) => (s.startsWith("قطاع") ? s : "قطاع " + s), areaName: (a) => (a.startsWith("منطقة") ? a : "منطقة " + a),
  search: "ابحث عن مسؤولة تجميل", briefL: "ملخص التجميل", through: (d) => "البيانات حتى " + d,
  heads: ["التجميل على المسار اليوم.", "أمر واحد يحتاج إلى انتباهك اليوم.", "أمران يحتاجان إلى انتباهك اليوم.", "ثلاثة أمور تحتاج إلى انتباهك اليوم."],
  sum: (l, p, sh, g, up) => l + " عند " + p + " من المطلوب حتى اليوم. باعت مسؤولات التجميل " + sh + " منه، والمبيعات " + (up ? "أعلى بـ " : "أقل بـ ") + g + " من الأيام نفسها في الشهر الماضي.",
  sumNoTarget: (l, sh, g, up) => "باعت مسؤولات التجميل " + sh + " من " + l + "، والمبيعات " + (up ? "أعلى بـ " : "أقل بـ ") + g + " من الأيام نفسها في الشهر الماضي.",
  sumKpi: (k) => " المسؤولات أقل من الفروع في " + k + ".",
  tgtMonth: "تارجت الشهر", tgtQuarter: "تارجت الربع", ofTarget: "من التارجت", expected: "المستوى المتوقع حتى اليوم",
  leftTxt: (a, u, d) => "المتبقي " + a + " " + u + " · " + d + " يومياً", doneTxt: "تم تحقيق التارجت", expTxt: (p) => "المتوقع اليوم: " + p,
  status: ["على المسار", "متأخر قليلاً", "متأخر"], noTarget: "بلا تارجت",
  perfL: "الأداء", daily: "المبيعات اليومية", weekly: "المبيعات الأسبوعية", periodL: "الفترة", periods: ["الشهر", "الربع"], periodWords: ["هذا الشهر", "هذا الربع"],
  vsLast: "مقارنة بالشهر الماضي", byAdvisors: "مبيعات مسؤولات التجميل", byRest: "باقي الفرع", needed: "المطلوب للإغلاق",
  avgDay: "التارجت اليومي", avgWeek: "التارجت الأسبوعي", advPart: (p) => "المسؤولات " + p,
  onPaceL: "فروع على المسار", onPaceSub: (n) => "من " + n + " فرع", viewBranches: "عرض ترتيب الفروع",
  shareL: "حصة المسؤولات", shareSub: (l) => "من " + l + " باعته المسؤولات", viewAdvisors: "عرض المسؤولات",
  linesL: "بنود التجميل", linesT: "موقف كل بند", lineSub: (s, t, u) => s + " من " + t + " " + u,
  kpiL: "المسؤولات مقابل الفروع", kpiT: "كيف تبيع المسؤولات مقارنة بالفرع", advisorsW: "المسؤولات", branchesW: "الفروع",
  kpiN: [["AVT", "متوسط قيمة الفاتورة"], ["NOI/T", "عدد الأصناف في الفاتورة"], ["RSP", "متوسط سعر الصنف"]],
  topL: "أعلى مسؤولات التجميل", topT: "الأعلى مبيعاً في الفترة", viewAllAdv: "كل المسؤولات",
  noAdvisors: "لا توجد مسؤولات تجميل بعد. ارفع شيت بائعي التجميل من لوحة الإدارة.",
  lines: { cosmetics: "Cosmetics", must: "Cosmo must sale", tsf: "TSF" }, units: { egp: "ج.م", pcs: "قطعة" },
  drawerAdv: "مسؤولات التجميل", drawerBr: "التجميل حسب الفرع", levelL: "العرض", levels: ["المسؤولات", "الفروع"], searchL: "بحث", searchPh: "الاسم أو الفرع",
  sortL: "الترتيب", sortAdv: ["الأعلى مبيعاً", "الأعلى حصة من الفرع", "الأقل AVT مقارنة بالفرع"], sortBr: ["الأقل في المسار أولاً", "الأعلى مبيعاً", "الأقل حصة للمسؤولات"],
  none: "لا توجد نتائج.", close: "إغلاق", back: "العودة إلى القائمة", ofBranch: (p) => p + " من الفرع",
  advSub: (b, a) => b + " · " + (a.startsWith("منطقة") ? a : "منطقة " + a), brSub: (a) => (a.startsWith("منطقة") ? a : "منطقة " + a),
  detShare: "الحصة من الفرع", detSales: "المباع في الفترة", detPace: "المسار اليوم", detAdvShare: "حصة المسؤولات",
  sold: "المباع", target: "التارجت", branchTotal: "إجمالي الفرع", advSold: "من المسؤولة", vsBranch: (v) => "الفرع " + v,
  noData: "لم تُرفع مبيعات بعد.",
  roleNames: { cosmetics_manager: "مدير التجميل", supervisor: "سوبرفايزر التجميل", admin: "مسؤول النظام", owner: "المالك", top_management: "الإدارة العليا" },
};

export const beautyText = (lang: Lang) => (lang === "ar" ? ar : en);
