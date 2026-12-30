import 'server-only';
import { COUNTRY_COOKIE } from '@/config/consent';
import type { Locale } from '@/i18n/locales';
import { listCountries } from './countries';
import { readCookie } from './request';

/** The viewer's country name, for "Trending in …" and "Nothing matches … in …"; Sri Lanka when unknown. */
export async function viewerCountryName(lang: Locale) {
  const code = (await readCookie(COUNTRY_COOKIE)) ?? 'LK';
  const c = (await listCountries()).find(x => x.code === code);
  return c ? (lang === 'si' ? c.nameSi : c.nameEn) : (lang === 'si' ? 'ශ්‍රී ලංකාව' : 'Sri Lanka');
}
