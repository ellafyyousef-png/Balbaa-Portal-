// English mode: Arabic names (people, branches, areas, sectors, items) written in Latin letters, as the owner chose
// (2026-12-02: automatic, no English columns). Common Egyptian names and the chain's places use their usual
// spelling; anything else is spelled letter by letter.
const WORDS: Record<string, string> = {
  // people
  "محمد": "Mohamed", "احمد": "Ahmed", "أحمد": "Ahmed", "محمود": "Mahmoud", "مصطفى": "Mostafa", "مصطفي": "Mostafa",
  "علي": "Ali", "على": "Ali", "عمر": "Omar", "عمرو": "Amr", "حسن": "Hassan", "حسين": "Hussein", "ابراهيم": "Ibrahim",
  "إبراهيم": "Ibrahim", "اسماعيل": "Ismail", "إسماعيل": "Ismail", "يوسف": "Youssef", "خالد": "Khaled", "كريم": "Karim",
  "عادل": "Adel", "سعد": "Saad", "سعيد": "Saeed", "سامي": "Samy", "طارق": "Tarek", "وليد": "Walid", "أشرف": "Ashraf",
  "اشرف": "Ashraf", "جمال": "Gamal", "صلاح": "Salah", "ناصر": "Nasser", "رضا": "Reda", "فتحي": "Fathy", "ايهاب": "Ehab",
  "إيهاب": "Ehab", "شريف": "Sherif", "حمدي": "Hamdy", "طه": "Taha", "يسري": "Yousry", "عاطف": "Atef", "مجدي": "Magdy",
  "أمين": "Amin", "امين": "Amin", "عماد": "Emad", "هاني": "Hany", "رمضان": "Ramadan", "علاء": "Alaa", "ياسر": "Yasser",
  "نادر": "Nader", "هادي": "Hady", "عمار": "Ammar", "شهاب": "Shehab", "الدين": "El-Din", "حسام": "Hossam", "زياد": "Ziad",
  "فؤاد": "Fouad", "رجب": "Ragab", "فوزي": "Fawzy", "سلامة": "Salama", "بدر": "Badr", "موسى": "Moussa", "موسي": "Moussa",
  "ندا": "Nada", "عاشور": "Ashour", "نصر": "Nasr", "ايمن": "Ayman", "أيمن": "Ayman", "طلبه": "Tolba", "طلبة": "Tolba",
  "بوادي": "Bawady", "زمزم": "Zamzam", "فرغلي": "Farghaly", "الجنايني": "El-Genainy", "ابوطويلة": "Abu Tawila",
  "أبو": "Abu", "ابو": "Abu", "طويلة": "Tawila", "الفريد": "Alfred", "ألفريد": "Alfred", "مارينا": "Marina",
  "كارولين": "Caroline", "سلفانا": "Silvana", "أيوب": "Ayoub", "ايوب": "Ayoub", "بليغ": "Baligh", "المزين": "El-Mozayen",
  "صبحي": "Sobhy", "منصف": "Monsef", "مدحت": "Medhat", "إسلام": "Islam", "اسلام": "Islam", "الصاوي": "El-Sawy",
  "وسام": "Wessam", "القوي": "El-Kawy", "الصواف": "El-Sawaf", "اللاقي": "El-Laky", "الصاقي": "El-Saky",
  "مهران": "Mehran", "عصام": "Essam", "الجواد": "El-Gawad", "عبد": "Abd", "عبدال": "Abdel",
  "سلمى": "Salma", "سلمي": "Salma", "مريم": "Mariam", "منة": "Menna", "منه": "Menna", "الله": "Allah", "نور": "Nour",
  "هبة": "Heba", "آية": "Aya", "اية": "Aya", "أية": "Aya", "ياسمين": "Yasmin", "سارة": "Sara", "ساره": "Sara",
  "فاطمة": "Fatma", "اسماء": "Asmaa", "أسماء": "Asmaa", "ندى": "Nada", "روان": "Rawan", "رنا": "Rana", "دينا": "Dina",
  "مي": "Mai", "نورهان": "Nourhan", "شيماء": "Shaimaa", "اسراء": "Esraa", "إسراء": "Esraa", "رحمة": "Rahma",
  "دعاء": "Doaa", "هند": "Hend", "ملك": "Malak", "فرح": "Farah", "جنى": "Gana", "ريهام": "Reham", "بسمة": "Basma",
  "نادين": "Nadine", "مروة": "Marwa", "منى": "Mona", "هاجر": "Hagar", "دنيا": "Donia", "شروق": "Shorouk",
  "غالية": "Ghalia", "أميرة": "Amira", "اميرة": "Amira", "أمنية": "Omnia", "امنية": "Omnia", "آلاء": "Alaa",
  "الاء": "Alaa", "نيرة": "Nayera", "الرحمن": "El-Rahman", "شكري": "Shoukry", "ريهان": "Rehan",
  "عبدالله": "Abdallah", "عبدالرحمن": "Abdelrahman",
  // places and structure
  "قطاع": "Sector", "منطقة": "Area", "الغرب": "West", "الوسط": "Central", "الشرق": "East",
  "الوزان": "El-Wazzan", "الهانوفيل": "El-Hanoville", "العجمي": "El-Agamy", "العجمى": "El-Agamy", "بوابة": "Gate",
  "الدخيلة": "El-Dekheila", "العروبة": "El-Orouba", "البيطاش": "El-Bitash", "ك": "Km", "مراقيا": "Marakia",
  "محطة": "Station", "الرمل": "Raml", "بوالينو": "Bulkeley", "محرم": "Moharam", "بك": "Bek", "المنشية": "El-Mansheya",
  "الشاطبي": "El-Shatby", "الجندي": "El-Gondy", "المجهول": "El-Maghoul", "سموحة": "Smouha", "المرور": "El-Morour",
  "بن": "Ibn", "أبي": "Abi", "ابي": "Abi", "طالب": "Taleb", "فاروس": "Pharos", "الإبراهيمية": "El-Ibrahimeya",
  "الابراهيميه": "El-Ibrahimeya", "الإبراهيميه": "El-Ibrahimeya", "المشير": "El-Moshir", "سيدي": "Sidi", "سيدى": "Sidi",
  "جابر": "Gaber", "بورسعيد": "Port Said", "الكورنيش": "Corniche", "انباكلا": "Ibrahimeya Anbakla", "المعسكر": "El-Moaskar",
  "المبرة": "El-Mabarra", "النقل": "Transport", "والهندسة": "& Engineering", "كيروسيز": "Kirosis", "رشدي": "Roushdy",
  "رشدى": "Roushdy", "العصافرة": "El-Asafra", "ميامي": "Miami", "المندرة": "El-Mandara", "الأكاديمية": "Academy",
  "الاكاديمية": "Academy", "الوليد": "El-Walid", "فيكتوريا": "Victoria", "حفني": "Hefny", "جليم": "Gleem",
  "زيزينيا": "Zizinia", "الإقبال": "El-Ekbal", "الاقبال": "El-Ekbal", "فلمنج": "Fleming", "الوزارة": "El-Wezara",
  "شعرواي": "Shaarawy", "السيوف": "El-Seyouf", "الرأس": "Ras", "السوداء": "El-Soda", "نجيب": "Naguib",
  "جناكليس": "Gianaclis", "باكوس": "Bacchus", "أسكوت": "Ascot", "اسكوت": "Ascot", "بشر": "Bishr",
};
// Whole texts with their own English.
const PHRASES: Record<string, string> = { "مسؤول النظام": "System admin", "مدير النظام": "System manager", "محطة الرمل": "Raml Station", "منطقة محطة الرمل": "Raml Station Area" };
const LETTERS: Record<string, string> = {
  "ا": "a", "أ": "a", "إ": "e", "آ": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "g", "ح": "h", "خ": "kh", "د": "d", "ذ": "z",
  "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "k",
  "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "ة": "a", "و": "o", "ي": "y", "ى": "a", "ء": "", "ئ": "e", "ؤ": "o",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "،": ",", "ـ": "",
};
const ARABIC = /[؀-ۿ]/;

function letters(w: string): string {
  if (w.startsWith("ال") && w.length > 3) return "El-" + cap(letters(w.slice(2)));
  let out = "";
  [...w].forEach((ch, i, all) => {
    let l = LETTERS[ch] ?? ch;
    const prevVowel = i > 0 && /[aeiou]$/.test(out);
    if (ch === "ي") l = i === 0 ? "y" : prevVowel || i === all.length - 1 ? "y" : "i";
    if (ch === "و") l = i === 0 ? "w" : prevVowel ? "w" : "o";
    if (i > 0 && !prevVowel && /^[bcdfghjklmnpqrstvwxyz]/.test(l) && !/[aeiouy]$/.test(out) && out.length > 0 && i < all.length) {
      // a consonant after a consonant: put an "a" between, as Arabic names are written without short vowels
      if (!(out.endsWith("h") && ["s", "k", "t", "g"].includes(out.slice(-2, -1)))) l = "a" + l;
    }
    out += l;
  });
  return cap(out);
}
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** One text in English letters; text without Arabic letters is returned as it is. */
export function translit(s: string): string {
  if (!ARABIC.test(s)) return s;
  const whole = PHRASES[s.trim()];
  if (whole) return whole;
  let t = s.trim().replace(/^(د|ا|أ)\s*[/.\-]\s*/, (m) => (m.startsWith("د") ? "Dr. " : ""));
  t = t.replace(/عبد\s*ال(\S+)/g, (_, w: string) => "Abdel" + (WORDS["ال" + w] ? WORDS["ال" + w].replace(/^El-/, "").toLowerCase() : letters(w).toLowerCase()));
  let words = t.split(/\s+/);
  // "قطاع X" -> "X Sector", "منطقة X" -> "X Area"
  let suffix = "";
  if (words[0] === "قطاع" || words[0] === "منطقة") { suffix = " " + WORDS[words[0]]; words = words.slice(1); }
  const out = words.map((w) => (ARABIC.test(w) ? (WORDS[w] ?? letters(w)) : w)).filter(Boolean).join(" ");
  return (out || s) + suffix;
}

/** A copy of an API answer with every Arabic text in English letters (keys are kept). */
export function englishCopy<T>(v: T): T {
  if (typeof v === "string") return translit(v) as T;
  if (Array.isArray(v)) return v.map(englishCopy) as T;
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) o[k] = englishCopy(x);
    return o as T;
  }
  return v;
}
