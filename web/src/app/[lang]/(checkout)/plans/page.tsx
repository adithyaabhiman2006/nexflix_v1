import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { lang as rootLang } from 'next/root-params';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { getSessionUser } from '@/core/auth/session';
import { currentMembership } from '@/core/billing/membership';
import { offerFor, type CountryOffer } from '@/core/billing/plans';
import { isMethod, trialEnd } from '@/core/billing/rules';
import { formatPrice, listCountries } from '@/core/countries';
import { db } from '@/core/db';
import { longDate, splitAround } from '@/i18n/format';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translator } from '@/i18n/t';
import { CheckoutTop } from '../ui';
import { CountryPicker, PlanCards, PlansForm, type PlanCard } from './PlansForm';

export const metadata: Metadata = { title: 'Plans' };

/* Plans and payment, canvas 01-03. */
export default async function PlansPage({ searchParams }: PageProps<'/[lang]/plans'>) {
  const lang = await rootLang();
  if (!hasLocale(lang)) notFound();
  return (
    <>
      <CheckoutTop lang={lang} step={1} />
      <Suspense fallback={<div className="co-body" aria-busy="true" />}>
        <Plans lang={lang} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Plans({ lang, searchParams }: { lang: Locale; searchParams: PageProps<'/[lang]/plans'>['searchParams'] }) {
  const user = await getSessionUser();
  if (!user) redirect(`${href(lang, '/login')}?next=${encodeURIComponent(href(lang, '/plans'))}`);
  const t = translator(lang);
  const si = lang === 'si';

  const member = await currentMembership(user.id);
  if (member) {
    const plan = si ? member.planNameSi : member.planNameEn;
    const date = longDate(lang, member.currentPeriodEnd);
    return (
      <div className="co-body co-narrow">
        <h1 className="co-title">{t('memberAlready')}</h1>
        <p className="co-sub">{t(member.status === 'trial' ? 'memberTrialUntil' : 'memberUntil', { plan, date })}</p>
        <Link className="btn btn-primary btn-tall" href={href(lang)}>{t('stepWatch')}</Link>
      </div>
    );
  }

  const sp = await searchParams;
  const asked = typeof sp.country === 'string' ? sp.country.toUpperCase() : '';
  const [countries, home, account] = await Promise.all([
    listCountries(),
    offerFor(user.country),
    db.user.findUnique({ where: { id: user.id }, select: { trialUsedAt: true } }),
  ]);
  const shownCode = countries.some(c => c.code === asked) ? asked : user.country;
  const shown = shownCode === user.country ? home : await offerFor(shownCode);
  const trial = account?.trialUsedAt === null;
  const countryName = (c: { nameEn: string; nameSi: string }) => (si ? c.nameSi : c.nameEn);

  await connection();
  const firstCharge = trial ? longDate(lang, trialEnd(new Date())) : null;

  const cards = (offer: CountryOffer): PlanCard[] => offer.plans.map(p => ({
    key: p.key,
    name: si ? p.nameSi : p.nameEn,
    price: formatPrice(p.monthlyMinor, p.currency),
    featured: p.featured,
    features: [
      t(p.dataSaver ? 'featSaver' : 'featFullHd'),
      p.screens === 1 ? t('featOneScreen') : t('featScreens', { n: p.screens }),
      t('featSubs'),
    ],
  }));

  const labels = {
    mostChosen: t('mostChosen'), perMonth: t('perMonthShort'), payHow: t('payHow'),
    methods: {
      card: [t('payCard'), t('payCardSub')], dialog: [t('payDialogBill'), t('payDialogSub')], voucher: [t('payVoucher'), t('payVoucherSub')],
    } as Record<'card' | 'dialog' | 'voucher', [string, string]>,
    today: t('payToday'), free: t('free'),
    later: firstCharge ? t('fromDate', { date: firstCharge }) : t('payToday'),
    priceMonth: t('priceMonth', { price: '{price}' }),
    submit: t(trial ? 'startTrialCta' : 'payCta'), working: t('working'),
  };

  const sameCountry = shownCode === user.country;
  const homeName = home ? countryName(home) : user.country;
  const method = typeof sp.method === 'string' && isMethod(sp.method) ? sp.method : undefined;

  const intro = (
    <>
      <h1 id="plans-title" className="co-title">{t('choosePlan')}</h1>
      <p className="co-sub">{t(trial ? 'planIntroTrial' : 'planIntroPaid')}</p>
      <CountryPicker
        lang={lang}
        value={shownCode}
        options={countries.map(c => ({ code: c.code, label: `${countryName(c)} · ${c.currency}` }))}
        labels={{ pricesFor: t('pricesFor'), show: t('showPrices') }}
      />
    </>
  );
  const fine = <p className="co-fine">{t('renewNote')} {trial && t('renewNoteTrial')} <Policies lang={lang} /></p>;

  if (sameCountry && home && home.plans.length > 0) {
    return (
      <div className="co-body">
        <PlansForm lang={lang} intro={intro} fine={fine} cards={cards(home)} methods={home.methods} defaultMethod={method} trial={trial} labels={labels} />
      </div>
    );
  }
  return (
    <div className="co-body co-grid">
      <section className="co-plans" aria-labelledby="plans-title">
        {intro}
        {shown && shown.plans.length > 0 ? <PlanCards cards={cards(shown)} labels={labels} /> : <p className="co-note">{t('notSoldHere')}</p>}
        {fine}
      </section>
      {!sameCountry && (
        <aside className="co-pay">
          <p className="co-pay-note">{t('otherCountryNote', { country: shown ? countryName(shown) : shownCode, home: homeName })}</p>
          <Link className="btn btn-secondary btn-tall btn-block" href={href(lang, '/plans')}>{t('showHomePrices', { home: homeName })}</Link>
        </aside>
      )}
    </div>
  );
}

function Policies({ lang }: { lang: Locale }) {
  const t = translator(lang);
  const text = t('seePolicies');
  const [a, b, c] = splitAround(text, '{refund}', '{terms}');
  return (
    <>
      {a}<Link href={href(lang, '/legal/refunds')}>{t('refundPolicyLink')}</Link>{b}<Link href={href(lang, '/legal/terms')}>{t('termsLink')}</Link>{c}
    </>
  );
}
