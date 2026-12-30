import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { HomeHero, type HeroSlide } from '@/components/HomeHero';
import { Row } from '@/components/Row';
import { COUNTRY_COOKIE } from '@/config/consent';
import { SAMPLE_CINEMA, SAMPLE_CONTINUE, SAMPLE_HERO, SAMPLE_TELEDRAMA, SAMPLE_TRENDING } from '@/config/sample-home';
import { getSessionUser } from '@/core/auth/session';
import { listCountries } from '@/core/countries';
import { readCookie } from '@/core/request';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translator, type T } from '@/i18n/t';

/* Home screen, canvas 01-01. Uses the sample titles in config/sample-home until titles are in the database. */
export default async function HomePage({ params }: PageProps<'/[lang]'>) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <Suspense fallback={<div className="hero home-hero" aria-hidden="true" />}>
      <Home lang={lang} />
    </Suspense>
  );
}

/** Signed-out visitors see the welcome page instead (canvas 05-18). */
async function Home({ lang }: { lang: Locale }) {
  const user = await getSessionUser();
  if (!user) redirect(href(lang, '/welcome'));
  const t = translator(lang);
  const rowLabels = { left: t('scrollLeft'), right: t('scrollRight') };
  const country = await viewerCountry(lang);

  if (SAMPLE_HERO.length === 0) {
    return (
      <div className="page">
        <div className="empty">
          <h2>{lang === 'si' ? `ආයුබෝවන්, ${user.name}` : `Welcome back, ${user.name}`}</h2>
          <p>{t('homeSoon')}</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <HomeHero
        slides={SAMPLE_HERO.map(h => toSlide(h, lang, t))}
        labels={{ featured: t('heroFeatured'), play: t('play'), moreInfo: t('moreInfo'), addToList: t('addToList'), soon: t('homeSoon') }}
      />
      <div className="rows home-rows">
        <Row title={t('rowContinue')} labels={rowLabels}>
          {SAMPLE_CONTINUE.map(c => (
            <Link key={c.id} className="cw-item" href={href(lang, `/title/${c.id}`)} aria-label={c.name}>
              <span className="card has-progress">
                <Image className="art art-wide" src={c.art} alt="" fill sizes="(max-width: 760px) 58vw, 280px" />
                <span className="progress"><i style={{ width: `${c.share * 100}%` }} /></span>
              </span>
              <span className="cw-cap">
                <b>{c.name}</b>
                <span>{c.ep ?? leftText(c.left ?? 0, t)}</span>
              </span>
            </Link>
          ))}
        </Row>
        <Row title={t('rowTrending', { country })} labels={rowLabels}>
          {SAMPLE_TRENDING.map((p, i) => (
            <Link key={p.id} className="rank-card" href={href(lang, `/title/${p.id}`)} aria-label={`${i + 1}`}>
              <span className="rank-num" aria-hidden="true">{i + 1}</span>
              <span className="rank-poster"><Image className="art art-tall" src={p.art} alt="" fill sizes="180px" /></span>
            </Link>
          ))}
        </Row>
        <Row title={t('catCinema')} labels={rowLabels}>
          {SAMPLE_CINEMA.map(p => <PosterCard key={p.id} lang={lang} id={p.id} art={p.art} />)}
        </Row>
        <Row title={t('catTeledrama')} labels={rowLabels}>
          {SAMPLE_TELEDRAMA.map(p => <PosterCard key={p.id} lang={lang} id={p.id} art={p.art} />)}
        </Row>
      </div>
    </>
  );
}

function PosterCard({ lang, id, art }: { lang: Locale; id: string; art: string }) {
  return (
    <Link className="card" href={href(lang, `/title/${id}`)}>
      <Image className="art art-tall" src={art} alt="" fill sizes="(max-width: 760px) 40vw, 240px" />
    </Link>
  );
}

function toSlide(h: (typeof SAMPLE_HERO)[number], lang: Locale, t: T): HeroSlide {
  const si = lang === 'si';
  const hours = Math.floor(h.mins / 60), mins = h.mins % 60;
  return {
    id: h.id,
    name: si ? h.si : h.en,
    altName: si ? h.en : h.si,
    kicker: h.isNew ? t('heroNewFilm') : undefined,
    meta: [String(h.year), h.genres.map(g => t(`genre_${g}`)).join(', '), mins ? t('hoursMins', { h: hours, m: mins }) : t('hoursOnly', { h: hours })],
    langLine: t('heroLangLine'),
    synopsis: t('heroSynopsis'),
    art: h.art,
    infoHref: href(lang, `/title/${h.id}`),
    position: h.position,
  };
}

function leftText(minutes: number, t: T) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? t('timeLeft', { time: t('hoursMins', { h, m }) }) : t('left', { n: minutes });
}

/** The viewer's country name for "Trending in …"; Sri Lanka when unknown. */
async function viewerCountry(lang: Locale) {
  const code = (await readCookie(COUNTRY_COOKIE)) ?? 'LK';
  const c = (await listCountries()).find(x => x.code === code);
  return c ? (lang === 'si' ? c.nameSi : c.nameEn) : (lang === 'si' ? 'ශ්‍රී ලංකාව' : 'Sri Lanka');
}
