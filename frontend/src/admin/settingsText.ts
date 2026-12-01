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
};

export const settingsText = (lang: "ar" | "en") => (lang === "ar" ? ar : en);
