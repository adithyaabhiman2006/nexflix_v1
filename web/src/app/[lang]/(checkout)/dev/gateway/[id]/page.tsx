import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { lang as rootLang } from 'next/root-params';
import { Suspense } from 'react';
import { getSessionUser } from '@/core/auth/session';
import { checkoutForUser } from '@/core/billing/checkout';
import { simulatorEnabled } from '@/core/billing/provider';
import { formatPrice } from '@/core/countries';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { simulatorAnswerAction } from '../../../actions';

export const metadata: Metadata = { title: 'Payment simulator', robots: { index: false } };

/**
 * Development only: stands in for the payment provider's hosted page until a provider is chosen.
 * The tester picks how the payment turns out; the answer goes through settleCheckout(), exactly
 * where the provider's webhook will.
 */
export default async function GatewayPage({ params }: PageProps<'/[lang]/dev/gateway/[id]'>) {
  const lang = await rootLang();
  if (!hasLocale(lang) || !simulatorEnabled()) notFound();
  return (
    <div className="co-body co-result">
      <Suspense fallback={<section className="co-res sim" aria-busy="true" />}>
        <Gateway lang={lang} params={params} />
      </Suspense>
    </div>
  );
}

async function Gateway({ lang, params }: { lang: Locale; params: PageProps<'/[lang]/dev/gateway/[id]'>['params'] }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect(href(lang, '/login'));
  const c = await checkoutForUser(id, user.id);
  if (!c) notFound();
  if (c.status !== 'open' && c.status !== 'pending') redirect(href(lang, `/checkout/${id}`));

  return (
    <section className="co-res sim" aria-labelledby="sim-title">
      <p className="kicker">Payment simulator · development only</p>
      <h1 id="sim-title">The provider&apos;s payment page opens here</h1>
      <p>Card numbers are only ever typed on the provider&apos;s page. Choose how this payment should turn out.</p>
      <dl className="co-rows">
        <div><dt>Plan</dt><dd>{c.planNameEn}</dd></div>
        <div><dt>Method</dt><dd>{c.method === 'dialog' ? 'Dialog bill' : 'Card'}</dd></div>
        <div><dt>Charged today</dt><dd>{c.trial ? 'Nothing (free trial)' : formatPrice(c.amountMinor, c.currency)}</dd></div>
        <div><dt>Then</dt><dd>{formatPrice(c.monthlyMinor, c.currency)} a month</dd></div>
        <div><dt>Status</dt><dd>{c.status}</dd></div>
      </dl>
      <form action={simulatorAnswerAction} className="sim-form">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="checkout" value={c.id} />
        <button className="btn btn-primary btn-block btn-tall" name="outcome" value="approved">Approve</button>
        <button className="btn btn-secondary btn-block btn-tall" name="outcome" value="pending">Stays pending</button>
        <div className="sim-decline">
          <select className="input" name="reason" defaultValue="Card declined" aria-label="Decline reason">
            <option>Card declined</option>
            <option>Insufficient funds</option>
            <option>Card expired</option>
          </select>
          <button className="btn btn-ghost btn-tall" name="outcome" value="declined">Decline</button>
        </div>
      </form>
    </section>
  );
}
