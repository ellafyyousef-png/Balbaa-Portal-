// Settings page for every signed-in user who is not the admin (managers and beauty roles).
// The admin has its own Settings page (admin/settingsText.ts); the password card here reuses its wording.
const en = {
  title: "Settings", settings: "Settings", langL: "Language", signOut: "Sign out",
  infoL: "MY ACCOUNT", infoT: "Account details",
  infoD: "The admin manages these details. If something is wrong, contact the admin.",
  name: "Name", code: "Employee code", role: "Role", scope: "Scope",
  branches: (n: number) => (n === 1 ? "1 branch" : `${n.toLocaleString("en")} branches`), noBranches: "No branches",
  pwL: "PASSWORD", pwT: "Change your password",
  pwD: "You need your current password. The new one works the next time you sign in, on every device.",
  fCur: "Current password", fNew: "New password", fNew2: "Repeat the new password",
  ePw: (n: number) => `Use at least ${n} characters, and type the same password twice.`,
  eCur: "The current password is wrong.", failed: "Couldn’t save. Try again.",
  save: "Change password", saving: "Saving…", saved: "Your password was changed",
  lost: "Forgot it? Contact the admin to set a new password for you.",
  viewing: "You are viewing this account as the admin, so its password can’t be changed here.",
};

const ar: typeof en = {
  title: "الإعدادات", settings: "الإعدادات", langL: "اللغة", signOut: "تسجيل الخروج",
  infoL: "حسابي", infoT: "بيانات الحساب",
  infoD: "يدير مسؤول النظام هذه البيانات. إن وجدت فيها خطأ فتواصل معه.",
  name: "الاسم", code: "كود الموظف", role: "الدور", scope: "النطاق",
  branches: (n) => (n === 1 ? "فرع واحد" : n === 2 ? "فرعان" : `${n.toLocaleString("ar-EG")} فروع`), noBranches: "لا توجد فروع",
  pwL: "كلمة المرور", pwT: "تغيير كلمة المرور",
  pwD: "تحتاج كلمة المرور الحالية. الجديدة تعمل من أول دخول قادم، على كل الأجهزة.",
  fCur: "كلمة المرور الحالية", fNew: "كلمة المرور الجديدة", fNew2: "أعد كتابة الجديدة",
  ePw: (n) => `${n} أحرف على الأقل، واكتب كلمة المرور نفسها مرتين.`,
  eCur: "كلمة المرور الحالية غير صحيحة.", failed: "تعذّر الحفظ. حاول مرة أخرى.",
  save: "تغيير كلمة المرور", saving: "جارٍ الحفظ…", saved: "تم تغيير كلمة المرور",
  lost: "نسيتها؟ تواصل مع مسؤول النظام ليعيّن لك كلمة مرور جديدة.",
  viewing: "أنت تعرض هذا الحساب بصفتك مسؤول النظام، لذلك لا يمكن تغيير كلمة مروره من هنا.",
};

export const accountText = (lang: "ar" | "en") => (lang === "ar" ? ar : en);

/** Gear icon of the design's side menu "Settings" button. */
export const GEAR = "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z";
