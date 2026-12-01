// Settings page copy (owner approved the page on 2026-12-01: my account, line rules, daily upload deadline).
const en = {
  title: "Settings",
  meL: "MY ACCOUNT", meT: "Change your password",
  meD: "You need your current password. The new one works the next time you sign in, on every device.",
  fCur: "Current password", fNew: "New password", fNew2: "Repeat the new password",
  ePw: (n: number) => `Use at least ${n} characters, and type the same password twice.`,
  eCur: "The current password is wrong.", failed: "Couldn’t save. Try again.",
  save: "Change password", saved: "Your password was changed",
  lost: "Forgot it? The server team can set a new admin password with the create_admin --reset command.",
  rulesL: "LINE RULES", rulesT: "Which sales lines count toward each target",
  rulesD: "A sales line counts when its column matches one of the names exactly (capital letters and extra spaces don’t matter). Changes apply to every screen right away, including past days.",
  lines: { pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "Cosmetics" } as Record<string, string>,
  cols: { department: "Matches the department column (القسم)", category: "Matches the category column (فئة التصنيف)" } as Record<string, string>,
  rows: (n: number) => `${n.toLocaleString("en")} lines`, none: "Not in the last 3 months",
  addPh: "Type a name or pick one", add: "Add", remove: (n: string) => `Remove ${n}`,
  seenL: "In recent files", seenNone: "No sales files yet.",
  eEmpty: "Each line needs at least one name.",
  saveRules: "Save rules", reset: "Back to the original rules", rulesSaved: "Line rules saved", unsaved: "Unsaved changes",
  loading: "Loading…", loadFailed: "Couldn’t load the rules.", retry: "Try again",
};

const ar: typeof en = {
  title: "الإعدادات",
  meL: "حسابي", meT: "تغيير كلمة المرور",
  meD: "تحتاج كلمة المرور الحالية. الجديدة تعمل من أول دخول قادم، على كل الأجهزة.",
  fCur: "كلمة المرور الحالية", fNew: "كلمة المرور الجديدة", fNew2: "أعد كتابة الجديدة",
  ePw: (n) => `${n} أحرف على الأقل، واكتب كلمة المرور نفسها مرتين.`,
  eCur: "كلمة المرور الحالية غير صحيحة.", failed: "تعذّر الحفظ. حاول مرة أخرى.",
  save: "تغيير كلمة المرور", saved: "تم تغيير كلمة المرور",
  lost: "نسيتها؟ يستطيع فريق الخادم تعيين كلمة مرور جديدة للمسؤول بالأمر create_admin --reset.",
  rulesL: "قواعد البنود", rulesT: "أي سطور المبيعات تُحسب في كل تارجت",
  rulesD: "يُحسب سطر المبيعات عندما يطابق العمود أحد الأسماء تماماً (لا يهم حجم الحروف ولا المسافات الزائدة). التغيير يسري على كل الشاشات فوراً، والأيام السابقة أيضاً.",
  lines: { pushing: "Pushing list", must: "Cosmo must sale", cosmetics: "الكوزمتكس" },
  cols: { department: "يطابق عمود القسم", category: "يطابق عمود فئة التصنيف" },
  rows: (n) => `${n.toLocaleString("ar-EG")} سطر`, none: "غير موجود في آخر 3 أشهر",
  addPh: "اكتب اسماً أو اختر من القائمة", add: "إضافة", remove: (n) => `إزالة ${n}`,
  seenL: "موجود في الملفات الأخيرة", seenNone: "لا توجد ملفات مبيعات بعد.",
  eEmpty: "كل بند يحتاج اسماً واحداً على الأقل.",
  saveRules: "حفظ القواعد", reset: "الرجوع إلى القواعد الأصلية", rulesSaved: "تم حفظ قواعد البنود", unsaved: "تغييرات غير محفوظة",
  loading: "جارٍ التحميل…", loadFailed: "تعذّر تحميل القواعد.", retry: "حاول مرة أخرى",
};

export const settingsText = (lang: "ar" | "en") => (lang === "ar" ? ar : en);
