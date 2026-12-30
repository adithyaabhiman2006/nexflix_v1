'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { hasLocale, href } from '@/i18n/locales';
import { translator } from '@/i18n/t';

/* "Something went wrong", canvas 10-40 (right half). The digest is the code support looks up in the logs. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  const params = useParams<{ lang: string }>();
  const lang = hasLocale(params.lang) ? params.lang : 'en';
  const t = translator(lang);
  return (
    <div className="status-page">
      <div className="status-body">
        <span className="status-icon"><Icon name="alert" /></span>
        <h1>{t('errorTitle')}</h1>
        <p>{t('errorBody')}</p>
        {digest && <p className="status-code">{t('errorCode')} <b>{digest}</b></p>}
        <div className="status-actions">
          <button type="button" className="btn btn-primary" onClick={() => retry()}>{t('tryAgain')}</button>
          <Link className="btn btn-secondary" href={href(lang)}>{t('goHome')}</Link>
        </div>
      </div>
    </div>
  );
}
