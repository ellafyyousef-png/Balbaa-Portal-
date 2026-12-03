// System pages copy, from the owner's design (NotFound, Forbidden, Loading boards).
// The Loading board's Google Drive steps were dropped: the portal reads uploaded sheets, not Drive.
const en = {
  brand: "Balbaa", workspace: "Pharmacies · Sales", langL: "Language",
  nf: { code: "404", h1: "We couldn’t find that page", sub: "The link may be old or typed wrong. Your dashboard and data are fine.", primary: "Go to my dashboard", copy: "Copy the link to report it", help: "Still stuck? Send the link to your system admin." },
  fb: { code: "403", h1: "This page is for system admins", sub: "Your account can see sales for your own branches. Ask the system admin if you need the admin panel.", primary: "Back to my dashboard", copy: "Copy the page link", help: "Access is set in the users sheet by the system admin." },
  copied: "Link copied",
  who: (name: string, role: string) => `Signed in as ${name} · ${role}`,
  loadingT: "Getting your numbers ready", loadingSub: "Usually a few seconds",
  failT: "Couldn’t load the numbers", failSub: "The server didn’t answer",
  failBody: "Nothing is lost. Try again in a minute, or tell the system admin if it keeps happening.",
  retry: "Try again",
  viewing: (n: string) => `You’re viewing the portal as ${n}. Sales show only what they see.`, stopView: "Stop viewing",
};

const ar: typeof en = {
  brand: "بلبع", workspace: "صيدليات · المبيعات", langL: "اللغة",
  nf: { code: "404", h1: "لم نجد هذه الصفحة", sub: "قد يكون الرابط قديماً أو مكتوباً بشكل خاطئ. لوحتك وبياناتك سليمة.", primary: "اذهب إلى لوحتي", copy: "انسخ الرابط للإبلاغ", help: "ما زالت المشكلة؟ أرسل الرابط لمسؤول النظام." },
  fb: { code: "403", h1: "هذه الصفحة لمسؤولي النظام", sub: "حسابك يرى مبيعات فروعك فقط. اطلب من مسؤول النظام إن كنت تحتاج لوحة الإدارة.", primary: "العودة إلى لوحتي", copy: "انسخ رابط الصفحة", help: "الصلاحيات تُضبط في شيت المستخدمين بواسطة مسؤول النظام." },
  copied: "تم نسخ الرابط",
  who: (name: string, role: string) => `مسجّل باسم ${name} · ${role}`,
  loadingT: "نجهّز أرقامك", loadingSub: "عادة بضع ثوانٍ",
  failT: "تعذّر تحميل الأرقام", failSub: "لم يستجب الخادم",
  failBody: "لم يضِع شيء. حاول بعد دقيقة، أو أبلغ مسؤول النظام إن تكرر الأمر.",
  retry: "حاول مرة أخرى",
  viewing: (n) => `أنت تشاهد اللوحة بصلاحيات ${n}. المبيعات تعرض ما يراه فقط.`, stopView: "إيقاف العرض",
};

export const sysText = { en, ar };
