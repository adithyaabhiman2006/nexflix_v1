import type { Locale } from './locales';

/*
 * Sinhala month names, long and short. Newer browsers and Node name January "දුරුතු", after the
 * lunar months, which is wrong for a payment or release date, so these are written out here.
 */
const SI_MONTHS = [
  ['ජනවාරි', 'ජන'], ['පෙබරවාරි', 'පෙබ'], ['මාර්තු', 'මාර්තු'], ['අප්‍රේල්', 'අප්‍රේල්'], ['මැයි', 'මැයි'], ['ජූනි', 'ජූනි'],
  ['ජූලි', 'ජූලි'], ['අගෝස්තු', 'අගෝ'], ['සැප්තැම්බර්', 'සැප්'], ['ඔක්තෝබර්', 'ඔක්'], ['නොවැම්බර්', 'නොවැ'], ['දෙසැම්බර්', 'දෙසැ'],
];

function dateParts(lang: Locale, d: Date, length: 'long' | 'short') {
  const get = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'Asia/Colombo' }).format(d);
  const month = lang === 'si' ? SI_MONTHS[Number(get({ month: 'numeric' })) - 1][length === 'long' ? 0 : 1] : get({ month: length });
  return { day: get({ day: 'numeric' }), month, year: get({ year: 'numeric' }) };
}

/**
 * "27 November 2026". Dates are shown on Sri Lanka time, the same as in emails, because the
 * server doesn't know each viewer's time zone. Only whole days are shown, so this rarely matters.
 */
export function longDate(lang: Locale, d: Date) {
  const { day, month, year } = dateParts(lang, d, 'long');
  return lang === 'si' ? `${year} ${month} ${day}` : `${day} ${month} ${year}`;
}

/** "Jan" and "1" for a release date, on Sri Lanka time. */
export function dayAndMonth(lang: Locale, d: Date) {
  const { day, month } = dateParts(lang, d, 'short');
  return { day, month };
}

/** Splits "See the {refund} and {terms}." around its placeholders, so links can sit in the gaps. */
export function splitAround(text: string, ...marks: string[]): string[] {
  const out: string[] = [];
  let rest = text;
  for (const m of marks) {
    const i = rest.indexOf(m);
    out.push(i < 0 ? rest : rest.slice(0, i));
    rest = i < 0 ? '' : rest.slice(i + m.length);
  }
  out.push(rest);
  return out;
}
