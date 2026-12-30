import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { lang as rootLang } from 'next/root-params';
import { Suspense } from 'react';
import { SortSelect } from '@/components/SortSelect';
import { SAMPLE_TITLES, sampleEpisodes, type SampleGenre, type SampleTitle } from '@/config/sample-titles';
import { getSessionUser } from '@/core/auth/session';
import { browse, CATEGORIES, filtersFor, isCategory, isSort, SORTS, type Sort } from '@/core/catalogue/browse';
import { viewerCountryName } from '@/core/viewer-country';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translate, translator, type T } from '@/i18n/t';

type PageArgs = PageProps<'/[lang]/browse/[category]'>;

export const generateStaticParams = () => Object.keys(CATEGORIES).map(category => ({ category }));

export async function generateMetadata({ params }: PageArgs): Promise<Metadata> {
  const { lang, category } = await params;
  return { title: hasLocale(lang) && isCategory(category) ? translate(lang, CATEGORIES[category]) : undefined };
}

/* Browse a category, canvas 09-35. Uses the sample titles in config/sample-titles until titles are in the database. */
export default async function BrowsePage({ params, searchParams }: PageArgs) {
  // The language is a root param, known when the shell is prerendered. The category waits inside
  // the Suspense boundary, so moving between pages stays instant.
  const lang = await rootLang();
  if (!hasLocale(lang)) notFound();
  return (
    <Suspense fallback={<div className="page cat-page" aria-hidden="true" />}>
      <Browse lang={lang} params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** Signed-out visitors see the welcome page instead, as on the home screen. */
async function Browse({ lang, params, searchParams }: { lang: Locale } & PageArgs) {
  const user = await getSessionUser();
  if (!user) redirect(href(lang, '/welcome'));
  const { category } = await params;
  if (!isCategory(category)) notFound();
  const t = translator(lang);
  const heading = (
    <h1 className="page-title">
      {t(CATEGORIES[category])}{' '}
      <span className="tp-alt" lang={lang === 'si' ? 'en' : 'si'}>{translate(lang === 'si' ? 'en' : 'si', CATEGORIES[category])}</span>
    </h1>
  );

  const all = [...SAMPLE_TITLES.values()].filter(x => x.cat === category);
  if (all.length === 0) {
    return (
      <div className="page cat-page">
        <div className="cat-head">{heading}</div>
        <div className="empty"><p>{t('catEmpty', { country: await viewerCountryName(lang) })}</p></div>
      </div>
    );
  }

  const sp = await searchParams;
  const filters = filtersFor(all);
  const filter = filters.find(f => f === one(sp.show)) ?? null;
  const asked = one(sp.sort);
  const sort: Sort = isSort(asked) ? asked : 'new';
  const titles = browse(all, filter, sort, lang);

  // Defaults stay out of the address: /en/browse/cinema, not ?sort=new.
  const link = (f: string | null, s: Sort) => {
    const q = new URLSearchParams({ ...(f && { show: f }), ...(s !== 'new' && { sort: s }) }).toString();
    return href(lang, `/browse/${category}`) + (q && `?${q}`);
  };
  const sortLabels: Record<Sort, string> = {
    new: t(category === 'teledrama' ? 'sortNewEpisodes' : 'sortNew'), az: t('sortAz'), old: t('sortOld'),
  };

  return (
    <div className="page cat-page">
      <div className="cat-head">
        {heading}
        <SortSelect label={t('sort')} value={sort} options={SORTS.map(s => ({ value: s, label: sortLabels[s], href: link(filter, s) }))} />
      </div>
      <nav className="chips" aria-label={t('filter')}>
        {[null, ...filters].map(f => (
          <Link key={f ?? 'all'} className={`chip ${f === filter ? 'on' : ''}`} href={link(f, sort)} aria-current={f === filter ? 'true' : undefined} scroll={false} replace>
            {filterLabel(f, t)}
          </Link>
        ))}
      </nav>
      <p className="sr" role="status">{t('titlesCount', { n: titles.length })}</p>
      <ul className="poster-grid">
        {titles.map((x, i) => {
          const tag = newTag(x, t);
          return (
            <li key={x.id}>
              <Link className="card" href={href(lang, `/title/${x.id}`)}>
                <Image className="art art-tall" src={x.art} alt={lang === 'si' ? x.si : x.en} fill sizes="(max-width: 760px) 30vw, 190px" loading={i < 7 ? 'eager' : 'lazy'} />
                {tag && <span className="tag-new">{tag}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function filterLabel(f: string | null, t: T) {
  if (!f) return t('all');
  if (f === 'weekly') return t('newThisWeek');
  if (f === 'completed') return t('completedSeries');
  return t(`genre_${f as SampleGenre}`);
}

/** "New E4" on a running series: the latest episode already out. "New" on a new release. */
function newTag(x: SampleTitle, t: T) {
  if (x.weekly && x.seasons) {
    const out = sampleEpisodes(x, x.seasons.length).filter(e => e.state !== 'upcoming').length;
    return t('newEpisodeTag', { n: out });
  }
  return x.isNew ? t('newShort') : null;
}

/** First value of a search parameter: ?sort=a&sort=b gives "a". */
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
