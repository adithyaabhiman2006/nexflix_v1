import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { lang as rootLang } from 'next/root-params';
import { Suspense } from 'react';
import { EpisodeList, TitleActions } from '@/components/TitleActions';
import { SAMPLE_TITLES, sampleEpisodes, type SampleTitle } from '@/config/sample-titles';
import { getSessionUser } from '@/core/auth/session';
import { currentMembership } from '@/core/billing/membership';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translator, type T } from '@/i18n/t';

/* Title page, canvas 01-02. Uses the sample titles in config/sample-titles until titles are in the database. */
export default async function TitlePage({ params, searchParams }: PageProps<'/[lang]/title/[id]'>) {
  // The language is a root param, known when the shell is prerendered. The title id is not,
  // so everything that needs it waits inside the Suspense boundary.
  const lang = await rootLang();
  if (!hasLocale(lang)) notFound();
  return (
    <Suspense fallback={<div className="page title-page" aria-hidden="true" />}>
      <Title lang={lang} params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type Props = {
  lang: Locale;
  params: PageProps<'/[lang]/title/[id]'>['params'];
  searchParams: PageProps<'/[lang]/title/[id]'>['searchParams'];
};

/** Signed-out visitors see the welcome page instead, as on the home screen. */
async function Title({ lang, params, searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect(href(lang, '/welcome'));
  const { id } = await params;
  const title = SAMPLE_TITLES.get(id);
  if (!title) notFound();

  const t = translator(lang);
  const si = lang === 'si';
  // Without a membership, Play leads to the plans (canvas 01-03). Trailers stay free.
  const member = await currentMembership(user.id);
  const seasons = title.seasons ?? [];
  const isSeries = seasons.length > 0;
  const season = pickSeason(await searchParams, seasons.length, title);

  return (
    <div className="page title-page">
      <div className="tp-grid">
        <div className="tp-side">
          <div className={`tp-art ${title.tall ? '' : 'wide'}`}>
            <Image className="art" src={title.art} alt="" fill sizes="(max-width: 760px) 60vw, 300px" loading="eager" fetchPriority="high" />
          </div>
        </div>
        <div className="tp-body">
          <div className="kicker">{t(isSeries ? 'kindTeledrama' : 'kindFilm')}</div>
          <h1 className="tp-name">
            <span className="font-display">{si ? title.si : title.en}</span>{' '}
            <span className="tp-alt" lang={si ? 'en' : 'si'}>{si ? title.en : title.si}</span>
          </h1>
          <div className="tp-meta">
            {metaLine(title, t).map((m, i) => <span key={i}>{m}</span>)}
            <span className="rating">[RATING]</span>
          </div>
          <p className="tp-syn">{t(isSeries ? 'seriesSynopsis' : 'filmSynopsis')}</p>
          <TitleActions
            play={playLabel(title, t)}
            planHref={member ? undefined : href(lang, '/plans')}
            labels={{ trailer: t('trailer'), share: t('shareLink'), copied: t('linkCopied'), soon: t('homeSoon') }}
          />
          <p className="tp-langs">
            <span>{t('audioSinhala')}</span>
            <span>{t('subtitlesAvail')}</span>
            {title.weekly && <span>{t('newEpisodeEvery')}</span>}
          </p>

          {isSeries && (
            <section className="tp-eps" aria-labelledby="eps-head">
              <div className="tp-eps-head">
                <h2 id="eps-head">{t('episodes')}</h2>
                {seasons.length > 1 && (
                  <nav className="tp-seasons" aria-label={t('episodes')}>
                    {seasons.map((_, i) => (
                      <Link
                        key={i}
                        className={`chip ${season === i + 1 ? 'on' : ''}`}
                        href={`${href(lang, `/title/${title.id}`)}?season=${i + 1}`}
                        aria-current={season === i + 1 ? 'page' : undefined}
                        scroll={false}
                        replace
                      >
                        {t('season', { n: i + 1 })}
                      </Link>
                    ))}
                  </nav>
                )}
              </div>
              <EpisodeList
                art={title.art}
                episodes={sampleEpisodes(title, season).map(ep => ({
                  n: ep.n,
                  name: t('episode', { n: ep.n }),
                  status: episodeStatus(ep, t),
                  length: t('minutes', { n: ep.mins }),
                  state: ep.state,
                  share: ep.share,
                }))}
                labels={{ soon: t('homeSoon'), notOut: t('episodeSoon', { n: '{n}' }) }}
              />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** The season in the address, else the one the viewer is part-way through, else the first. */
function pickSeason(sp: Record<string, string | string[] | undefined>, count: number, title: SampleTitle) {
  const asked = Number(sp.season);
  if (Number.isInteger(asked) && asked >= 1 && asked <= count) return asked;
  return title.progress?.s ?? 1;
}

function metaLine(title: SampleTitle, t: T) {
  const out: string[] = [];
  if (title.year) out.push(String(title.year));
  out.push(title.genres.map(g => t(`genre_${g}`)).join(', '));
  if (title.seasons?.length) {
    out.push(title.seasons.length === 1 ? t('seasonOne') : t('seasons', { n: title.seasons.length }));
    out.push(t('episodeLength', { n: title.mins }));
  } else {
    const h = Math.floor(title.mins / 60), m = title.mins % 60;
    out.push(m ? t('hoursMins', { h, m }) : t('hoursOnly', { h }));
  }
  return out;
}

function playLabel(title: SampleTitle, t: T) {
  const p = title.progress;
  if (p?.s && p.e) return t('resumeAt', { s: p.s, e: p.e });
  if (p) return t('resume');
  return title.seasons?.length ? t('playFirst') : t('play');
}

function episodeStatus(ep: ReturnType<typeof sampleEpisodes>[number], t: T) {
  switch (ep.state) {
    case 'watched': return t('watched');
    case 'current': return t('left', { n: ep.leftMins ?? 0 });
    case 'next': return t('upNext');
    case 'upcoming': return t('releases', { date: t('dateTimePlaceholder') });
    default: return '';
  }
}
