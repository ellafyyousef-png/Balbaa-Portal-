// Copy for the admin panel. Ported verbatim from the owner's design (AdminPanel.dc.html, T.en / T.ar).
// Lines marked "not in design" were added for real-API states the design does not show.
import { Lang } from "../i18n";

export type Kind = "sales" | "targets" | "users" | "branches" | "sellers";

const en = {
  brand: "Balbaa", workspace: "Pharmacies · Sales", navLabel: "Main menu", manage: "MANAGEMENT", soon: "Soon",
  nav: ["Overview", "Branches", "Beauty", "Stock", "Reports", "Admin panel", "Settings"],
  // design: 'Data through Sat, 21 Nov' (the date now comes from the newest imported day)
  through: (d: string) => "Data through " + d,
  noData: "No sales loaded yet", // not in design
  refreshed: (h: string) => "Last refresh " + h, meRole: "Admin",
  title: "Admin panel", langL: "Language", refresh: "Refresh data", refreshing: "Reading files",
  soonToast: "This section comes next.",
  tabsL: "Admin sections", tabs: ["Overview", "Uploads", "Users", "Branches", "Targets"],
  upL: "DAILY UPLOAD", upT: "Upload today’s sales file",
  // design said "Excel or CSV"; the backend reads .xlsx only
  upD: "The Excel export from the pharmacy system. The screens show the new figures after import.",
  todayMissing: "Today’s file isn’t in yet", todayWait: (h: string) => `Today’s file is due by ${h}`, todayDone: "Today’s file is in",
  drop: "Drag the file here", or: "or", browse: "choose a file", accept: "Excel (.xlsx)",
  kindL: "File type", // not in design
  sample: "Try a sample file", templates: "Templates", tplToast: (n: string) => `Downloading the ${n.toLowerCase()} template`,
  tplFailed: "Couldn’t download the template. Try again.", close: "Close",
  sampleNote: "This is a sample file with your own branch names. It is only a preview and won’t be imported.",
  reading: "Reading the file", importingT: "Importing the file", readSteps: ["Opening the file", "Finding the columns", "Matching branches and sellers", "Checking the days"],
  prevT: "Check before importing",
  kinds: { sales: "Daily sales", targets: "Target mapping", users: "Users", branches: "Branch list", sellers: "Beauty sellers" } as Record<Kind, string>,
  cancel: "Cancel",
  okTargets: "Targets are read. A period uploaded again replaces that branch's old figures.",
  okSellers: "Every seller has a branch code that is in the branch list.",
  warnNoSales: (n: string, l: string) => n + " sellers have no sales under this name yet: " + l + ". Check the name matches the sales file.",
  usersNote: "Passwords are encrypted on upload and never stored as written. An empty password keeps the user's current one.",
  pv: { covers: "Covers", rows: "Rows", branches: "Branches", sellers: "Sellers", net: "Net sales", added: "New", changed: "Changed", missing: "Without a target" },
  egp: "EGP",
  warnUnknown: (n: string, l: string) => n + " branch names aren’t in the list: " + l + ". Their sales won’t count until you match or add them.",
  warnReplace: "This day is already loaded. Importing replaces the earlier file for that day.",
  warnReplaceN: "Some of these days are already loaded. Importing replaces the earlier file for those days.", // not in design (multi-day file)
  okNew: "This day isn’t loaded yet. Nothing gets replaced.",
  okNewN: "These days aren’t loaded yet. Nothing gets replaced.", // not in design (multi-day file)
  dup: "This file was already imported. Nothing changes.", // not in design
  badRows: (n: string) => n + " rows can’t be read and will be skipped.", // not in design
  badMore: (n: string) => "Showing the first " + n + ".", // not in design
  rowL: (r: string, why: string) => "Row " + r + ": " + why, // not in design
  importBtn: "Import", importedT: "Imported", importedD: (k: string) => k + " imported.", another: "Upload another file",
  calSumN: (a: string, b: string) => a + " of " + b + " days in", calMissList: (l: string) => "Missing: " + l + ".", calAllIn: "No days missing.",
  calBack: "A late file for a past day goes in the same way. It fills that day only.",
  calL: "BY MONTH", calPrev: "Previous month", calNext: "Next month", calT: "Daily files", calOk: "Uploaded", calPart: "Some branches", calPartN: (a: string, b: string) => a + " of " + b + " branches", calPartList: (l: string) => "Some branches only: " + l + ".", calMiss: "Missing", calToday: "Today",
  histL: "UPLOAD HISTORY", histT: "Files imported", histCols: ["File", "Type", "Covers", "Rows", "By", "When", "Status"],
  stImported: "Imported", stReplaced: "Replaced", stUndone: "Undone", undo: "Undo", undoL: (f: string) => `Undo ${f}`,
  undone: (f: string) => `${f} undone. The numbers went back.`, undoFailed: "Couldn’t undo. A newer file may have replaced its days.",
  histEmpty: "No files imported yet.", // not in design
  histBad: (n: string) => n + " rows skipped", // not in design
  histUnknown: (n: string) => n + " branch names not in the list", // not in design
  today: "Today", yesterday: "Yesterday",
  loading: "Loading", retry: "Try again", // not in design
  eForbidden: "This screen is for admins only.", eBig: "The file is larger than 50 MB.",
  eOffline: "Can’t reach the server.", eFailed: "Something went wrong. Try again.",
  eFile: (d: string) => "This file can’t be read: " + d, eType: "Choose an Excel .xlsx file.", // not in design
  signOut: "Sign out",
};

const ar: typeof en = {
  brand: "بلبع", workspace: "صيدليات · المبيعات", navLabel: "القائمة الرئيسية", manage: "الإدارة", soon: "قريباً",
  nav: ["نظرة عامة", "الفروع", "التجميل", "المخزون", "التقارير", "لوحة الإدارة", "الإعدادات"],
  through: (d: string) => "البيانات حتى " + d,
  noData: "لا توجد مبيعات محمّلة بعد",
  refreshed: (h: string) => "آخر تحديث " + h, meRole: "مسؤول",
  title: "لوحة الإدارة", langL: "اللغة", refresh: "تحديث البيانات", refreshing: "جارٍ قراءة الملفات…",
  soonToast: "هذا القسم في المرحلة التالية.",
  tabsL: "أقسام الإدارة", tabs: ["نظرة عامة", "الرفع اليومي", "المستخدمون", "الفروع", "التارجت"],
  upL: "الرفع اليومي", upT: "ارفع ملف مبيعات اليوم",
  upD: "ملف Excel من نظام الصيدلية. تظهر الأرقام في الشاشات بعد الاستيراد.",
  todayMissing: "ملف اليوم لم يُرفع بعد", todayWait: (h: string) => `موعد رفع ملف اليوم حتى ${h}`, todayDone: "تم رفع ملف اليوم",
  drop: "اسحب الملف هنا", or: "أو", browse: "اختر ملفاً", accept: "Excel (.xlsx)",
  kindL: "نوع الملف",
  sample: "جرّب بملف تجريبي", templates: "القوالب", tplToast: (n: string) => `جارٍ تنزيل قالب ${n}`,
  tplFailed: "تعذّر تنزيل القالب. حاول مرة أخرى.", close: "إغلاق",
  sampleNote: "هذا ملف تجريبي بأسماء فروعك. يُعرض للمعاينة فقط ولن يُستورد.",
  reading: "جارٍ قراءة الملف…", importingT: "جارٍ استيراد الملف…", readSteps: ["فتح الملف", "التعرف على الأعمدة", "مطابقة الفروع والبائعين", "مراجعة الأيام"],
  prevT: "راجع قبل الاستيراد",
  kinds: { sales: "مبيعات يومية", targets: "Target mapping", users: "المستخدمون", branches: "قائمة الفروع", sellers: "بائعي التجميل" },
  cancel: "إلغاء",
  okTargets: "تمت قراءة التارجت. رفع فترة مرة أخرى يستبدل أرقام الفرع القديمة لهذه الفترة.",
  okSellers: "كل بائع له كود فرع موجود في قائمة الفروع.",
  warnNoSales: (n: string, l: string) => n + " بائع بلا مبيعات بهذا الاسم حتى الآن: " + l + ". تأكد أن الاسم مطابق لملف المبيعات.",
  usersNote: "كلمات المرور تُشفَّر عند الرفع ولا تُحفَظ كما هي. الخانة الفارغة تُبقي كلمة المرور الحالية.",
  pv: { covers: "الفترة", rows: "الصفوف", branches: "الفروع", sellers: "البائعون", net: "صافي المبيعات", added: "جديد", changed: "معدّل", missing: "بلا تارجت" },
  egp: "ج.م",
  warnUnknown: (n: string, l: string) => n + " أسماء فروع غير موجودة في القائمة: " + l + ". لن تُحسب مبيعاتها حتى تطابقها أو تضيفها.",
  warnReplace: "هذا اليوم محمّل بالفعل. الاستيراد يستبدل الملف السابق لليوم نفسه.",
  warnReplaceN: "بعض هذه الأيام محمّل بالفعل. الاستيراد يستبدل الملف السابق للأيام نفسها.",
  okNew: "هذا اليوم غير محمّل بعد. لن يُستبدل شيء.",
  okNewN: "هذه الأيام غير محمّلة بعد. لن يُستبدل شيء.",
  dup: "هذا الملف مستورد من قبل. لن يتغير شيء.",
  badRows: (n: string) => n + " صفوف لا يمكن قراءتها وستُتخطى.",
  badMore: (n: string) => "يظهر أول " + n + " فقط.",
  rowL: (r: string, why: string) => "صف " + r + ": " + why,
  importBtn: "استيراد", importedT: "تم الاستيراد", importedD: (k: string) => "تم استيراد " + k + ".", another: "ارفع ملفاً آخر",
  calSumN: (a: string, b: string) => a + " من " + b + " يوماً مرفوعة", calMissList: (l: string) => "ناقص: " + l + ".", calAllIn: "لا أيام ناقصة.",
  calBack: "ملف متأخر ليوم سابق يُرفع بالطريقة نفسها، ويملأ ذلك اليوم فقط.",
  calL: "حسب الشهر", calPrev: "الشهر السابق", calNext: "الشهر التالي", calT: "الملفات اليومية", calOk: "مرفوع", calPart: "فروع ناقصة", calPartN: (a: string, b: string) => a + " من " + b + " فروع", calPartList: (l: string) => "بعض الفروع فقط: " + l + ".", calMiss: "ناقص", calToday: "اليوم",
  histL: "سجل الرفع", histT: "الملفات المستوردة", histCols: ["الملف", "النوع", "الفترة", "الصفوف", "بواسطة", "الوقت", "الحالة"],
  stImported: "مستورد", stReplaced: "مستبدل", stUndone: "تم التراجع", undo: "تراجع", undoL: (f: string) => `تراجع عن ${f}`,
  undone: (f: string) => `تم التراجع عن ${f}. عادت الأرقام كما كانت.`, undoFailed: "تعذّر التراجع. ربما استبدل ملف أحدث أيامه.",
  histEmpty: "لم تُستورد ملفات بعد.",
  histBad: (n: string) => n + " صفوف متخطاة",
  histUnknown: (n: string) => n + " أسماء فروع خارج القائمة",
  today: "اليوم", yesterday: "أمس",
  loading: "جارٍ التحميل…", retry: "حاول مرة أخرى",
  eForbidden: "هذه الشاشة لمسؤول النظام فقط.", eBig: "الملف أكبر من 50 ميجابايت.",
  eOffline: "تعذّر الاتصال بالخادم.", eFailed: "حدث خطأ. حاول مرة أخرى.",
  eFile: (d: string) => "لا يمكن قراءة هذا الملف: " + d, eType: "اختر ملف Excel بصيغة .xlsx.",
  signOut: "تسجيل الخروج",
};

export const AT = { en, ar };
export type AdminText = typeof en;
export const adminText = (lang: Lang) => AT[lang];
