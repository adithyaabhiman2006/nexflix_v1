import { intlLocale, type Locale } from './locales';

/**
 * "27 November 2026". Dates are shown on Sri Lanka time, the same as in emails, because the
 * server doesn't know each viewer's time zone. Only whole days are shown, so this rarely matters.
 */
export const longDate = (lang: Locale, d: Date) =>
  new Intl.DateTimeFormat(intlLocale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Colombo' }).format(d);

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
