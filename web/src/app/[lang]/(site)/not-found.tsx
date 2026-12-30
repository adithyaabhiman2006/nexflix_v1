import Link from 'next/link';
import { lang as rootLang } from 'next/root-params';
import { hasLocale, href } from '@/i18n/locales';
import { translator } from '@/i18n/t';

/* "Page not found", canvas 10-40 (left half). */
export default async function NotFound() {
  const value = await rootLang();
  const t = translator(hasLocale(value) ? value : 'en');
  const lang = hasLocale(value) ? value : 'en';
  return (
    <div className="status-page">
      <div className="status-body">
        <p className="status-404" aria-hidden="true">404</p>
        <h1>{t('notFound')}</h1>
        <p>{t('notFoundBody')}</p>
        <div className="status-actions">
          <Link className="btn btn-primary" href={href(lang)}>{t('goHome')}</Link>
        </div>
      </div>
    </div>
  );
}
