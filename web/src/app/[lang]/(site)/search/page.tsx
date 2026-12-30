import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SearchField } from '@/components/SearchField';
import { SAMPLE_TITLES, type SampleCategory, type SampleTitle } from '@/config/sample-titles';
import { getSessionUser } from '@/core/auth/session';
import { currentMembership } from '@/core/billing/membership';
import { isSure, MAX_QUERY, searchTitles } from '@/core/search/match';
import { viewerCountryName } from '@/core/viewer-country';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translate, translator, type T } from '@/i18n/t';

type PageArgs = PageProps<'/[lang]/search'>;

export async function generateMetadata({ params }: PageArgs): Promise<Metadata> {
  const { lang } = await params;
  return { title: hasLocale(lang) ? translate(lang, 'search') : undefined, robots: { index: false } };
}

/* Search, canvas 09-34 (phones: 02-06). Uses the sample titles in config/sample-titles until titles are in the database. */
export default async function SearchPage({ params, searchParams }: PageArgs) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <Suspense fallback={<div className="page search-page" aria-hidden="true" />}>
      <Search lang={lang} searchParams={searchParams} />
    </Suspense>
  );
}

const CATEGORIES: { key: SampleCategory; label: 'catTeledrama' | 'catCinema' }[] = [
  { key: 'teledrama', label: 'catTeledrama' },
  { key: 'cinema', label: 'catCinema' },
];
/** Posters shown under the top result: matches first, then titles that share a genre. */
const GRID_SIZE = 7;

/** Signed-out visitors see the welcome page instead, as on the home screen. */
async function Search({ lang, searchParams }: { lang: Locale; searchParams: PageArgs['searchParams'] }) {
  const user = await getSessionUser();
  if (!user) redirect(href(lang, '/welcome'));
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, MAX_QUERY);
  const t = translator(lang);
  return (
    <div className="page search-page">
      <h1 className="sr">{t('search')}</h1>
      <SearchField
        action={href(lang, '/search')}
        initial={q}
        maxLength={MAX_QUERY}
        labels={{ search: t('search'), placeholder: t('searchPh'), hint: t('searchHint'), clear: t('searchClear') }}
      />
      {q
        ? <Results lang={lang} q={q} type={one(sp.type)} userId={user.id} />
        : <p className="search-note">{t('searchEmpty', { a: 'කූඹියෝ', b: 'koombiyo' })}</p>}
    </div>
  );
}

async function Results({ lang, q, type, userId }: { lang: Locale; q: string; type: string; userId: string }) {
  const t = translator(lang);
  const all = searchTitles(SAMPLE_TITLES.values(), q);
  if (all.length === 0) {
    return (
      <div className="empty" role="status">
        <h2>{t('searchNone', { q, country: await viewerCountryName(lang) })}</h2>
        <p>{t('searchEmpty', { a: 'කූඹියෝ', b: 'koombiyo' })}</p>
      </div>
    );
  }

  const chips = CATEGORIES.map(c => ({ ...c, n: all.filter(m => m.title.cat === c.key).length })).filter(c => c.n > 0);
  const picked = chips.find(c => c.key === type)?.key;
  const matches = picked ? all.filter(m => m.title.cat === picked) : all;
  const top = matches[0].title;
  const others = matches.slice(1).map(m => m.title);
  const found = new Set(all.map(m => m.title.id));
  const related = [...SAMPLE_TITLES.values()]
    .filter(x => !found.has(x.id) && (!picked || x.cat === picked) && x.genres.some(g => top.genres.includes(g)))
    .slice(0, Math.max(0, GRID_SIZE - others.length));

  // Name the title in the other script too, once it's clear which title was meant.
  const altName = isSure(all[0]) ? (/\p{Script=Sinhala}/u.test(q) ? all[0].title.en : all[0].title.si) : null;
  const link = (cat?: string) => `${href(lang, '/search')}?q=${encodeURIComponent(q)}${cat ? `&type=${cat}` : ''}`;
  const chip = (label: string, n: number, cat?: SampleCategory) => (
    <Link key={label} className={`chip ${picked === cat ? 'on' : ''}`} href={link(cat)} aria-current={picked === cat ? 'true' : undefined} scroll={false} replace>
      {label} · {n}
    </Link>
  );
  const member = await currentMembership(userId);

  return (
    <>
      <p className="search-note" role="status">
        {t('searchFor')} <b>{q}</b>{altName && <> {t('and')} <b>{altName}</b></>}
        <span className="sr">. {t('searchCount', { n: all.length })}</span>
      </p>
      <nav className="chips" aria-label={t('filter')}>
        {chip(t('all'), all.length)}
        {chips.map(c => chip(t(c.label), c.n, c.key))}
      </nav>
      <TopResult lang={lang} title={top} t={t} member={!!member} />
      <PosterGrid heading={t('alsoClose')} titles={others} lang={lang} t={t} />
      <PosterGrid heading={t('moreLikeThis')} titles={related} lang={lang} t={t} />
    </>
  );
}

function TopResult({ lang, title, t, member }: { lang: Locale; title: SampleTitle; t: T; member: boolean }) {
  const si = lang === 'si';
  const to = href(lang, `/title/${title.id}`);
  return (
    <section className="top-result" aria-labelledby="top-name">
      <Link className="tr-art" href={to} tabIndex={-1} aria-hidden="true">
        <Image className="art" src={title.art} alt="" fill sizes="(max-width: 760px) 90px, 300px" loading="eager" />
      </Link>
      <div className="tr-text">
        <div className="kicker"><span className="tr-top">{t('topResult')} · </span>{t(title.cat === 'teledrama' ? 'kindTeledrama' : 'kindFilm')}</div>
        <h2 id="top-name">
          <Link href={to}>{si ? title.si : title.en}</Link>{' '}
          <span className="tp-alt" lang={si ? 'en' : 'si'}>{si ? title.en : title.si}</span>
        </h2>
        <p>{metaLine(title, t).join(' · ')}</p>
      </div>
      {/* Without a membership this leads to the plans, as Play does on the title page. */}
      <Link className="btn btn-primary btn-lg" href={member ? to : href(lang, '/plans')}>{watchLabel(title, t)}</Link>
    </section>
  );
}

function PosterGrid({ heading, titles, lang, t }: { heading: string; titles: SampleTitle[]; lang: Locale; t: T }) {
  if (titles.length === 0) return null;
  return (
    <section className="search-more">
      <h2>{heading}</h2>
      <ul className="poster-grid">
        {titles.map(x => (
          <li key={x.id}>
            <Link className="pcell" href={href(lang, `/title/${x.id}`)}>
              <span className="card"><Image className="art art-tall" src={x.art} alt="" fill sizes="(max-width: 760px) 30vw, 180px" /></span>
              <b>{lang === 'si' ? x.si : x.en}</b>
              <span>{t(x.cat === 'teledrama' ? 'kindTeledrama' : 'kindFilm')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function metaLine(x: SampleTitle, t: T) {
  const length = x.seasons?.length
    ? [x.seasons.length === 1 ? t('seasonOne') : t('seasons', { n: x.seasons.length }), t('episodesCount', { n: x.seasons.reduce((a, b) => a + b, 0) })]
    : [t('minutes', { n: x.mins })];
  return [...length, x.genres.map(g => t(`genre_${g}`)).join(', '), t('heroLangLine')];
}

function watchLabel(x: SampleTitle, t: T) {
  if (x.progress?.s && x.progress.e) return t('continueAt', { s: x.progress.s, e: x.progress.e });
  return t(x.progress ? 'continueWatching' : 'play');
}

/** First value of a search parameter: ?q=a&q=b gives "a". */
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
