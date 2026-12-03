// Reports screen copy, from the owner's design (Reports2.dc.html). Only the ready-made reports the data can
// already fill are listed (owner, 2026-12-03: target achievement and month comparison first), with the builder
// and the recent files. Scheduled sending and PDF need a way to send and a PDF writer, so they come later.
const en = {
  title: "Reports",
  libL: "REPORT LIBRARY", libT: "Ready-made reports", catL: "Category", cats: ["All", "Monthly", "Comparison"],
  onDemand: "On demand", preview: "Preview", download: "Download", close: "Close",
  reports: {
    month: { name: "Monthly summary", desc: "Area and branch achievement for the month, line by line.", file: "Monthly_Summary" },
    quarter: { name: "Quarter to date", desc: (q: string) => `${q} sales against the quarterly target per branch and line.`, file: "Quarter_To_Date" },
    compare: { name: "This month vs last month", desc: "Same days compared, for each branch and line.", file: "Month_Comparison" },
  },
  allBranches: "All branches",
  sample: (r: string) => `SAMPLE · ${r}`,
  sampleNote: "The full file adds the four lines, the area and sector of each branch, and the totals row.",
  cols: ["Branch", "Sales", "Target to date", "Achievement"],
  cmpCols: ["Branch", "This month", "Same days last month", "Change"],
  noTarget: "No target", noData: "No sales data yet. Upload a sales file first.",
  x: { branch: "Branch", area: "Area", sector: "Sector", total: "Total", sales: "Sales", target: "Target", toDate: "Target to date",
       pace: "Pace", ach: "Achievement", now: "This month", last: "Same days last month", change: "Change" },
  downloading: (f: string) => `Downloading ${f}`, failed: "Couldn’t create the file. Try again.",
  buildL: "BUILD A REPORT", buildT: "Pick a period and lines", periodL: "Period",
  periods: (q: string) => ["Yesterday", "This month", "Last month", q], linesL: "Lines",
  create: "Create report", creating: "Creating…", pickLine: "Pick at least one line.", custom: "Custom report",
  customFile: "Custom", dayTarget: "Daily target", created: (f: string) => `Created ${f}`,
  filesTileL: "FILES THIS WEEK", filesTileSub: "Each part is one of the last 7 days. Filled days have files.",
  filesUnit: (n: number): string => (n === 1 ? "file" : "files"), ringL: (n: number, d: number) => `${n} files in the last 7 days, on ${d} days`,
  arcL: "RECENT FILES", arcT: "Created and downloaded", searchL: "Search", searchPh: "Report name", noFiles: "No files match.",
  noFilesYet: "Files you create or download appear here.", dlL: (n: string) => `Download ${n}`, today: "Today", yesterday: "Yesterday",
  kb: (n: string) => `${n} KB`,
};

const ar: typeof en = {
  title: "التقارير",
  libL: "مكتبة التقارير", libT: "تقارير جاهزة", catL: "الفئة", cats: ["الكل", "شهري", "مقارنة"],
  onDemand: "عند الطلب", preview: "معاينة", download: "تنزيل", close: "إغلاق",
  reports: {
    month: { name: "الملخص الشهري", desc: "إنجاز المنطقة والفروع عن الشهر، بنداً بنداً.", file: "الملخص_الشهري" },
    quarter: { name: "الربع حتى اليوم", desc: (q) => `مبيعات ${q} مقابل تارجت الربع لكل فرع وبند.`, file: "الربع_حتى_اليوم" },
    compare: { name: "هذا الشهر مقابل الماضي", desc: "مقارنة نفس الأيام لكل فرع وبند.", file: "مقارنة_الشهور" },
  },
  allBranches: "كل الفروع",
  sample: (r) => `عينة · ${r}`,
  sampleNote: "الملف الكامل يضيف البنود الأربعة ومنطقة وقطاع كل فرع وصف الإجمالي.",
  cols: ["الفرع", "المبيعات", "التارجت حتى اليوم", "الإنجاز"],
  cmpCols: ["الفرع", "هذا الشهر", "نفس الأيام من الشهر الماضي", "التغير"],
  noTarget: "بلا تارجت", noData: "لا توجد بيانات مبيعات بعد. ارفع ملف مبيعات أولاً.",
  x: { branch: "الفرع", area: "المنطقة", sector: "القطاع", total: "الإجمالي", sales: "المبيعات", target: "التارجت", toDate: "التارجت حتى اليوم",
       pace: "المعدل", ach: "الإنجاز", now: "هذا الشهر", last: "نفس الأيام من الشهر الماضي", change: "التغير" },
  downloading: (f) => `جارٍ تنزيل ${f}`, failed: "تعذّر إنشاء الملف. حاول مرة أخرى.",
  buildL: "إنشاء تقرير", buildT: "اختر الفترة والبنود", periodL: "الفترة",
  periods: (q) => ["أمس", "هذا الشهر", "الشهر الماضي", q], linesL: "البنود",
  create: "إنشاء التقرير", creating: "جارٍ الإنشاء…", pickLine: "اختر بنداً واحداً على الأقل.", custom: "تقرير مخصص",
  customFile: "تقرير_مخصص", dayTarget: "التارجت اليومي", created: (f) => `تم إنشاء ${f}`,
  filesTileL: "ملفات هذا الأسبوع", filesTileSub: "كل جزء يوم من آخر 7 أيام، والملوّن فيه ملفات.",
  filesUnit: (n) => (n === 1 ? "ملف" : n === 2 ? "ملفان" : n > 2 && n <= 10 ? "ملفات" : "ملفاً"), ringL: (n, d) => `${n} ملفات في آخر 7 أيام، على ${d} أيام`,
  arcL: "أحدث الملفات", arcT: "المنشأة والمنزّلة", searchL: "بحث", searchPh: "اسم التقرير", noFiles: "لا توجد ملفات مطابقة.",
  noFilesYet: "الملفات التي تنشئها أو تنزّلها تظهر هنا.", dlL: (n) => `تنزيل ${n}`, today: "اليوم", yesterday: "أمس",
  kb: (n) => `${n} ك.ب`,
};

export const reportsText = (lang: "ar" | "en") => (lang === "ar" ? ar : en);
