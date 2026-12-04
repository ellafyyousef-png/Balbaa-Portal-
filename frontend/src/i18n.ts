export type Lang = "ar" | "en";

const ar = {
  brand: "بلبع", workspace: "صيدليات · المبيعات", langL: "اللغة", copy: "© 2026 صيدليات بلبع",
  panelT: "المبيعات والتارجت لكل فرع.",
  panelD: "أرقام يومية من ملفات الفروع، مقارنة بتارجت كل بند الشهري وربع السنوي.",
  chips: ["المبيعات", "التجميل", "التارجت", "الفروع"],
  welcome: "الدخول إلى بلبع", welcomeSub: "أدخل كود الموظف وكلمة المرور.",
  expired: "انتهت الجلسة. سجّل الدخول مرة أخرى للمتابعة.",
  code: "كود الموظف", codePh: "مثال: 9001", codeEmpty: "اكتب كود الموظف.", codeDigits: "الكود أرقام فقط.",
  password: "كلمة المرور", pwEmpty: "اكتب كلمة المرور.", capsOn: "زر الأحرف الكبيرة (Caps Lock) مفعّل.",
  show: "إظهار كلمة المرور", hide: "إخفاء كلمة المرور", remember: "تذكّرني على هذا الجهاز",
  forgot: "نسيت كلمة المرور؟", forgotNote: "لديك طلب استعادة كلمة مرور مفتوح. افتح «نسيت كلمة المرور؟» لمتابعته.",
  signIn: "تسجيل الدخول", signingIn: "جارٍ تسجيل الدخول…",
  wrong: "الكود أو كلمة المرور غير صحيحة.", inactive: "هذا الحساب موقوف. تواصل مع مسؤول النظام.",
  offline: "تعذّر الاتصال بالخادم.", failed: "حدث خطأ. حاول مرة أخرى.",
  loading: "جارٍ التحميل…",
  helloT: (n: string) => "أهلاً، " + n, helloB: "تم تسجيل الدخول.",
  codeL: "كود الموظف", roleL: "الدور", scopeL: "النطاق", sessionL: "الجلسة",
  branches: (n: number) => (n === 1 ? "فرع واحد" : n + " فروع"), noBranches: "لا توجد فروع",
  sessLong: "على هذا الجهاز", sessShort: "حتى إغلاق المتصفح", signOut: "تسجيل الخروج",
  roles: {
    admin: "مسؤول النظام", top_management: "الإدارة العليا", owner: "المالك",
    sector_manager: "مدير قطاع", area_manager: "مدير منطقة", branch_manager: "مدير فرع",
    cosmetics_manager: "مدير التجميل", supervisor: "مشرف التجميل",
  } as Record<string, string>,
};

const en: typeof ar = {
  brand: "Balbaa", workspace: "Pharmacies · Sales", langL: "Language", copy: "© 2026 Balbaa Pharmacies",
  panelT: "Sales and targets for each branch.",
  panelD: "Daily numbers from the branch files, measured against each line’s monthly and quarterly target.",
  chips: ["Sales", "Beauty", "Targets", "Branches"],
  welcome: "Sign in to Balbaa", welcomeSub: "Enter your employee code and password.",
  expired: "Your session ended. Sign in again to continue.",
  code: "Employee code", codePh: "e.g. 9001", codeEmpty: "Enter your employee code.", codeDigits: "The code is numbers only.",
  password: "Password", pwEmpty: "Enter your password.", capsOn: "Caps Lock is on.",
  show: "Show password", hide: "Hide password", remember: "Keep me signed in on this device",
  forgot: "Forgot your password?", forgotNote: "You have an open password reset request. Open “Forgot your password?” to follow it.",
  signIn: "Sign in", signingIn: "Signing in",
  wrong: "The code or password is incorrect.", inactive: "This account is disabled. Contact the admin.",
  offline: "Can’t reach the server.", failed: "Something went wrong. Try again.",
  loading: "Loading",
  helloT: (n: string) => "Welcome, " + n, helloB: "You’re signed in.",
  codeL: "Employee code", roleL: "Role", scopeL: "Scope", sessionL: "Session",
  branches: (n: number) => (n === 1 ? "1 branch" : n + " branches"), noBranches: "No branches",
  sessLong: "On this device", sessShort: "Until you close the browser", signOut: "Sign out",
  roles: {
    admin: "System admin", top_management: "Top management", owner: "Owner",
    sector_manager: "Sector manager", area_manager: "Area manager", branch_manager: "Branch manager",
    cosmetics_manager: "Beauty manager", supervisor: "Beauty supervisor",
  },
};

export const T = { ar, en };
export type Texts = typeof ar;
