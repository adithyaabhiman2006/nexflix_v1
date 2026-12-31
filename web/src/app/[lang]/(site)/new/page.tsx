import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { lang as rootLang } from 'next/root-params';
import { Suspense } from 'react';
import { RemindButton } from '@/components/RemindButton';
import { sampleComing } from '@/config/sample-coming';
import { SAMPLE_TITLES } from '@/config/sample-titles';
import { getSessionUser } from '@/core/auth/session';
import { fresh, upcoming } from '@/core/catalogue/coming';
import { reminderIds } from '@/core/reminders';
import { dayAndMonth } from '@/i18n/format';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translate, translator } from '@/i18n/t';

export async function generateMetadata({ params }: PageProps<'/[lang]/new'>): Promise<Metadata> {
  const { lang } = await params;
  return { title: hasLocale(lang) ? translate(lang, 'newComing') : undefined };
}

/* New & coming, canvas 07-26. Uses the sample titles in config/sample-coming until titles are in the database. */
export default async function NewPage() {
  const lang = await rootLang();
  if (!hasLocale(lang)) notFound();
  return (
    <Suspense fallback={<div className="page cat-page" aria-hidden="true" />}>
      <NewAndComing lang={lang} />
    </Suspense>
  );
}

/** Signed-out visitors see the welcome page instead, as on the home screen. */
async function NewAndComing({ lang }: { lang: Locale }) {
  const user = await getSessionUser();
  if (!user) redirect(href(lang, '/welcome'));
  const t = translator(lang);
  const si = lang === 'si';
  const now = new Date();
  const coming = upcoming(sampleComing(now), now);
  const newTitles = fresh([...SAMPLE_TITLES.values()], coming.map(x => x.title.id));
  const reminders = await reminderIds(user.id);

  return (
    <div className="page cat-page new-page">
      <h1 className="page-title">{t('newComing')}</h1>
      {coming.length === 0 && newTitles.length === 0 && <div className="empty"><p>{t('comingEmpty')}</p></div>}

      {coming.length > 0 && (
        <section aria-labelledby="coming-head">
          <h2 id="coming-head">{t('rowSoon')}</h2>
          <ol className="coming-list">
            {coming.map(({ title, art, releaseAt, hasTrailer }, i) => {
              const { day, month } = dayAndMonth(lang, releaseAt);
              const name = si ? title.si : title.en;
              const about = [
                t(title.seasons ? 'kindTeledrama' : 'kindFilm'),
                title.genres.map(g => t(`genre_${g}`)).join(', '),
                ...(hasTrailer ? [t('trailerAvailable')] : []),
              ];
              return (
                <li key={title.id} className="coming-item">
                  <time className="coming-date" dateTime={releaseAt.toISOString()}><span>{month}</span> <b>{day}</b></time>
                  <Link className="coming-art" href={href(lang, `/title/${title.id}`)} aria-label={name}>
                    <Image className="art" src={art} alt="" fill sizes="(max-width: 760px) 80vw, 380px" loading={i < 2 ? 'eager' : 'lazy'} />
                  </Link>
                  <div className="coming-copy">
                    <h3>{name} <span lang={si ? 'en' : 'si'}>{si ? title.en : title.si}</span></h3>
                    <RemindButton
                      titleId={title.id}
                      name={name}
                      initial={reminders.has(title.id)}
                      labels={{ remind: t('remindMe'), set: t('reminderSet'), failed: t('reminderFailed') }}
                    />
                    <p>{about.join(' · ')}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {newTitles.length > 0 && (
        <section aria-labelledby="fresh-head">
          <h2 id="fresh-head">{t('rowNew')}</h2>
          <ul className="poster-grid">
            {newTitles.map(x => (
              <li key={x.id}>
                <Link className="card" href={href(lang, `/title/${x.id}`)}>
                  <Image className="art art-tall" src={x.art} alt={si ? x.si : x.en} fill sizes="(max-width: 760px) 30vw, 190px" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
