// Branches tab copy, from the owner's design (AdminPanel.dc.html). Moving keeps all history (owner, 2026-11-30),
// so the design's "from a date" option is left out. Each unlisted name shows its invoice lines and net
// sales (newest file per day), biggest first, with a likely match when one is close.
const en = {
  monthL: "Month", addBranch: "Add branch",
  brTiles: [["Branches in the list", (n: number) => `In ${n} sectors`], ["Not in the list", "Names that appear only in sales"], ["No target", "This month"], ["No sales", "This month"]] as [string, string | ((n: number) => string)][],
  branchCount: (n: number) => `${n} branches`, areasN: (n: number) => `${n} areas`, areaCount: (n: number) => `· ${n}`,
  flagsN: (n: number) => n + (n === 1 ? " issue" : " issues"), flagNoT: "No target", flagNoS: "No sales", areaOf: (a: string) => `${a} area`, egp: "EGP",
  editW: "Edit", moveW: "Move",
  unlistedL: "NOT IN THE BRANCH LIST", unlistedT: "Names to match",
  unlistedD: "These names are in the sales files and aren’t branches yet. Add them, or fix the name in the export.",
  unlistedNone: "Every branch name in the sales files is in the list.",
  unlSize: (rows: string, net: string) => `${rows} invoice lines · ${net} EGP`, unlNoSize: (f: string) => `Size unknown: last seen in ${f}. Upload a newer file to see it.`,
  hintSecond: (b: string) => `Probably a second ${b} branch`, hintTypo: (b: string) => `Did you mean ${b}?`,
  addAsBranch: "Add as a branch",
  newBranchT: "New branch", editBranchT: (n: string) => `Edit ${n}`, fBCode: "Branch code", fBName: "Branch name", fSector: "Sector", fArea: "Area",
  eBCode: "Enter a numeric code that isn’t used.", eBName: "Enter the branch name.", useMove: "To change the area, use Move.",
  branchSaved: (n: string) => `${n} saved`, branchAdded: (n: string) => `${n} added`,
  moveT: (b: string) => `Move ${b}`, moveFrom: "Now in", moveTo: "Move to",
  movePrevAll: (b: string, f: string, t: string) => `All of ${b}’s sales, sellers and targets will count for ${t} instead of ${f}.`,
  moveBtn: "Move branch", moved: (b: string, t: string) => `${b} moved to ${t}`,
  save: "Save", addW: "Add", cancel: "Cancel", close: "Close",
  loading: "Loading branches…", failed: "Couldn’t load the branches.", retry: "Try again", saveFailed: "Couldn’t save. Try again.",
};

const ar: typeof en = {
  monthL: "الشهر", addBranch: "إضافة فرع",
  brTiles: [["فروع في القائمة", (n) => `في ${n} قطاعات`], ["خارج القائمة", "أسماء موجودة في المبيعات فقط"], ["بلا تارجت", "لهذا الشهر"], ["بلا مبيعات", "لهذا الشهر"]],
  branchCount: (n) => `${n} فرع`, areasN: (n) => `${n} مناطق`, areaCount: (n) => `· ${n}`,
  flagsN: (n) => `${n} مشكلة`, flagNoT: "بلا تارجت", flagNoS: "بلا مبيعات", areaOf: (a) => `منطقة ${a}`, egp: "ج.م",
  editW: "تعديل", moveW: "نقل",
  unlistedL: "خارج قائمة الفروع", unlistedT: "أسماء تحتاج مطابقة",
  unlistedD: "هذه الأسماء موجودة في ملفات المبيعات وليست فروعاً بعد. أضفها أو صحّح الاسم في التصدير.",
  unlistedNone: "كل أسماء الفروع في ملفات المبيعات موجودة في القائمة.",
  unlSize: (rows, net) => `${rows} سطر فاتورة · ${net} ج.م`, unlNoSize: (f) => `الحجم غير معروف، آخر ظهور في ${f}. ارفع ملفاً أحدث لعرضه.`,
  hintSecond: (b) => `غالباً فرع ثانٍ ل${b}`, hintTypo: (b) => `هل تقصد ${b}؟`,
  addAsBranch: "أضفه كفرع",
  newBranchT: "فرع جديد", editBranchT: (n) => `تعديل ${n}`, fBCode: "كود الفرع", fBName: "اسم الفرع", fSector: "القطاع", fArea: "المنطقة",
  eBCode: "اكتب كوداً رقمياً غير مستخدم.", eBName: "اكتب اسم الفرع.", useMove: "لتغيير المنطقة استخدم «نقل».",
  branchSaved: (n) => `تم حفظ ${n}`, branchAdded: (n) => `تمت إضافة ${n}`,
  moveT: (b) => `نقل ${b}`, moveFrom: "الآن في", moveTo: "انقله إلى",
  movePrevAll: (b, f, t) => `كل مبيعات ${b} وبائعيه والتارجت الخاص به ستُحسب لـ ${t} بدلاً من ${f}.`,
  moveBtn: "نقل الفرع", moved: (b, t) => `تم نقل ${b} إلى ${t}`,
  save: "حفظ", addW: "إضافة", cancel: "إلغاء", close: "إغلاق",
  loading: "جارٍ تحميل الفروع…", failed: "تعذّر تحميل الفروع.", retry: "حاول مرة أخرى", saveFailed: "تعذّر الحفظ. حاول مرة أخرى.",
};

export const branchesText = (lang: "ar" | "en") => (lang === "ar" ? ar : en);
