import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { lang as rootLang } from 'next/root-params';
import { Suspense } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { getSessionUser } from '@/core/auth/session';
import { checkoutForUser, type CheckoutView } from '@/core/billing/checkout';
import { offerFor } from '@/core/billing/plans';
import { simulatorEnabled } from '@/core/billing/provider';
import { formatPrice } from '@/core/countries';
import { longDate } from '@/i18n/format';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translator, type T } from '@/i18n/t';
import { CheckoutTop } from '../../ui';

export const metadata: Metadata = { title: 'Payment', robots: { index: false } };

/*
 * After the payment page, canvas 09-36. What this shows comes only from the server's record of the
 * provider's answer; arriving here proves nothing, so an unanswered checkout reads as "confirming".
 */
export default async function CheckoutResultPage({ params }: PageProps<'/[lang]/checkout/[id]'>) {
  const lang = await rootLang();
  if (!hasLocale(lang)) notFound();
  return (
    <Suspense fallback={<><CheckoutTop lang={lang} step={2} /><div className="co-body" aria-busy="true" /></>}>
      <Result lang={lang} params={params} />
    </Suspense>
  );
}

async function Result({ lang, params }: { lang: Locale; params: PageProps<'/[lang]/checkout/[id]'>['params'] }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect(`${href(lang, '/login')}?next=${encodeURIComponent(href(lang, `/checkout/${id}`))}`);
  const c = await checkoutForUser(id, user.id);
  if (!c) notFound();
  const t = translator(lang);
  const here = href(lang, `/checkout/${id}`);

  let card;
  if (c.status === 'approved') card = <Approved c={c} lang={lang} t={t} email={user.email} />;
  else if (c.status === 'declined') card = <Declined c={c} lang={lang} t={t} dialog={(await offerFor(user.country))?.methods.includes('dialog') ?? false} />;
  else if (c.status === 'expired') {
    card = (
      <ResultCard icon="clock" tone="warn" title={t('resExpiredTitle')}>
        <p>{t('resExpiredBody')}</p>
        <Link className="btn btn-primary btn-block btn-tall" href={href(lang, '/plans')}>{t('backToPlans')}</Link>
      </ResultCard>
    );
  } else {
    card = (
      <ResultCard icon="clock" tone="warn" title={t('resPendingTitle')}>
        <p>{t('resPendingBody')}</p>
        <div className="co-wait" aria-hidden="true"><i /></div>
        <p>{t('resPendingClose')}</p>
        <a className="btn btn-secondary btn-block btn-tall" href={here}>{t('checkAgain')}</a>
      </ResultCard>
    );
  }

  return (
    <>
      <CheckoutTop lang={lang} step={c.status === 'approved' ? 3 : 2} />
      <div className="co-body co-result">
        {card}
        {c.provider === 'simulator' && simulatorEnabled() && (c.status === 'open' || c.status === 'pending') && (
          <p className="co-dev">Development: <Link href={href(lang, `/dev/gateway/${c.id}`)}>answer this payment in the simulator</Link></p>
        )}
      </div>
    </>
  );
}

function Approved({ c, lang, t, email }: { c: CheckoutView; lang: Locale; t: T; email: string | null }) {
  const price = t('priceMonth', { price: formatPrice(c.monthlyMinor, c.currency) });
  const body = c.trial
    ? (email ? t('resTrialBody', { email }) : t('resTrialBodyNoEmail'))
    : (email ? t('resPaidBody', { email }) : t('resPaidBodyNoEmail'));
  const rows: [string, string][] = [[t('rowPlan'), lang === 'si' ? c.planNameSi : c.planNameEn]];
  if (c.trial) {
    if (c.trialEndsAt) rows.push([t('rowTrialEnds'), longDate(lang, c.trialEndsAt)]);
    rows.push([t('rowThen'), price]);
  } else {
    rows.push([t('rowPaid'), formatPrice(c.amountMinor, c.currency)]);
    if (c.periodEnd) rows.push([t('rowRenews'), longDate(lang, c.periodEnd)]);
  }
  if (c.reference) rows.push([t('rowReference'), c.reference]);
  return (
    <ResultCard icon="check" tone="ok" title={t(c.trial ? 'resTrialTitle' : 'resPaidTitle')}>
      <p>{body}</p>
      <dl className="co-rows">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <Link className="btn btn-primary btn-block btn-tall" href={href(lang)}>{t('stepWatch')}</Link>
    </ResultCard>
  );
}

function Declined({ c, lang, t, dialog }: { c: CheckoutView; lang: Locale; t: T; dialog: boolean }) {
  const reason = c.declineReason === 'alreadyMember' ? t('reasonAlreadyMember')
    : c.declineReason === 'trialUsed' ? t('reasonTrialUsed')
    : c.declineReason;
  const plans = href(lang, '/plans');
  return (
    <ResultCard icon="x" tone="err" title={t('resFailedTitle')}>
      <p>{t(c.method === 'card' ? 'resFailedCard' : 'resFailedOther')}{reason ? ` ${t('resFailedSaid', { reason })}` : ''}</p>
      <Link className="btn btn-primary btn-block btn-tall" href={`${plans}?method=card`}>{t('tryAnotherCard')}</Link>
      <Link className="btn btn-secondary btn-block btn-tall" href={`${plans}?method=voucher`}>{t('useVoucherCode')}</Link>
      {dialog && <Link className="co-link" href={`${plans}?method=dialog`}>{t('dialogInstead')}</Link>}
    </ResultCard>
  );
}

function ResultCard({ icon, tone, title, children }: { icon: IconName; tone: 'ok' | 'warn' | 'err'; title: string; children: React.ReactNode }) {
  return (
    <section className="co-res" aria-labelledby="res-title">
      <span className={`co-res-icon ${tone}`}><Icon name={icon} /></span>
      <h1 id="res-title">{title}</h1>
      {children}
    </section>
  );
}
