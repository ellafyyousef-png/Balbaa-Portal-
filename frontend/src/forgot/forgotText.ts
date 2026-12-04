// Forgot-password copy. Layout and wording follow the design's Forgot2 / Verify2 / NewPassword2 / Success2 boards;
// the text-message steps are replaced by an admin approval inside the portal (owner, 2026-12-04: no messages at all).
const ar = {
  backSignIn: "العودة لتسجيل الدخول", stepOf: (a: number, b: number) => `الخطوة ${a} من ${b}`,
  h1: "استعادة كلمة المرور", sub: "اكتب كود الموظف. يصل طلبك إلى مسؤول النظام داخل البوابة، وبعد موافقته تعيّن كلمة مرور جديدة من هذا الجهاز.",
  code: "كود الموظف", codePh: "مثال: 9001", empty: "اكتب كود الموظف.", unknown: "لم نجد هذا الكود. راجعه أو اسأل مسؤول النظام.",
  inactive: "هذا الحساب موقوف. تواصل مع مسؤول النظام.", offline: "تعذّر الاتصال بالخادم.", failed: "حدث خطأ. حاول مرة أخرى.",
  send: "إرسال الطلب", sending: "جارٍ الإرسال…",
  sameDevice: "أكمل الخطوات من هذا الجهاز والمتصفح نفسه، فالطلب مرتبط بهما.",
  waitH1: "بانتظار موافقة مسؤول النظام", waitSub: (c: string) => `أُرسل طلب استعادة كلمة المرور للكود ${c}. تتحدّث هذه الصفحة تلقائياً عند الرد.`,
  changeCode: "تغيير كود الموظف", checking: "يتم التحقق من حالة الطلب كل 15 ثانية.", checkNow: "تحقّق الآن", cancel: "إلغاء الطلب",
  leave: "يمكنك إغلاق هذه الصفحة والعودة لاحقاً من الجهاز نفسه، وستجد الطلب كما هو.",
  approved: "وافق مسؤول النظام على طلبك. لديك 24 ساعة لتعيين كلمة المرور.", next: "تعيين كلمة مرور جديدة",
  rejected: "رفض مسؤول النظام الطلب. تواصل معه، أو أرسل طلباً جديداً.", expired: "انتهت صلاحية الطلب بعد 24 ساعة. أرسل طلباً جديداً.",
  closed: "أُغلق هذا الطلب. أرسل طلباً جديداً إذا احتجت.", again: "إرسال طلب جديد",
  pwH1: "تعيين كلمة مرور جديدة", pwSub: "اختر كلمة لم تستخدمها من قبل. ستستخدمها في الدخول القادم.",
  pw1: "كلمة المرور الجديدة", pw2: "أعد كتابة كلمة المرور", show: "إظهار كلمات المرور", hide: "إخفاء كلمات المرور",
  levels: ["", "ضعيفة", "متوسطة", "جيدة", "قوية"],
  rules: ["8 أحرف على الأقل", "رقم واحد على الأقل", "حرف كبير أو رمز", "الإدخالان متطابقان"],
  save: "حفظ كلمة المرور", saving: "جارٍ الحفظ…", saveGone: "لم يعد الطلب صالحاً. أرسل طلباً جديداً.",
  doneH1: "تم تحديث كلمة المرور", doneSub: "سجّل الدخول بكود الموظف وكلمة المرور الجديدة.",
  doneNotes: ["أُغلق الطلب ولا يمكن استخدامه مرة أخرى.", "إن لم تقم بهذا التغيير، أبلغ مسؤول النظام فوراً."],
  go: "الذهاب لتسجيل الدخول", goIn: (s: number) => `الذهاب لتسجيل الدخول (${s})`,
};

const en: typeof ar = {
  backSignIn: "Back to sign in", stepOf: (a, b) => `Step ${a} of ${b}`,
  h1: "Reset your password", sub: "Enter your employee code. Your request goes to the system admin inside the portal. Once they approve it, you set a new password on this device.",
  code: "Employee code", codePh: "e.g. 9001", empty: "Enter your employee code.", unknown: "We couldn’t find this code. Check it, or ask your system admin.",
  inactive: "This account is disabled. Contact the admin.", offline: "Can’t reach the server.", failed: "Something went wrong. Try again.",
  send: "Send request", sending: "Sending…",
  sameDevice: "Finish the steps on this device and browser. The request is tied to them.",
  waitH1: "Waiting for the system admin", waitSub: (c) => `Your reset request for code ${c} has been sent. This page updates by itself when the admin answers.`,
  changeCode: "Change employee code", checking: "Checking the request every 15 seconds.", checkNow: "Check now", cancel: "Cancel request",
  leave: "You can close this page and come back later on the same device. Your request will still be here.",
  approved: "The system admin approved your request. You have 24 hours to set the password.", next: "Set a new password",
  rejected: "The system admin turned down the request. Contact them, or send a new request.", expired: "The request expired after 24 hours. Send a new one.",
  closed: "This request is closed. Send a new one if you need to.", again: "Send a new request",
  pwH1: "Set a new password", pwSub: "Pick one you haven’t used before. You’ll use it next time you sign in.",
  pw1: "New password", pw2: "Repeat the new password", show: "Show passwords", hide: "Hide passwords",
  levels: ["", "Weak", "Fair", "Good", "Strong"],
  rules: ["At least 8 characters", "At least one number", "A capital letter or a symbol", "Both entries match"],
  save: "Save password", saving: "Saving…", saveGone: "This request is no longer valid. Send a new one.",
  doneH1: "Password updated", doneSub: "Sign in with your employee code and the new password.",
  doneNotes: ["The request is closed and can’t be used again.", "If you didn’t make this change, tell your system admin right away."],
  go: "Go to sign in", goIn: (s) => `Go to sign in (${s})`,
};

export const forgotText = { ar, en };
