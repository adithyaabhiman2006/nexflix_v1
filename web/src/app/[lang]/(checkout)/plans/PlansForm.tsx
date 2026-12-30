'use client';

import { useActionState, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { Icon, type IconName } from '@/components/Icon';
import type { Locale } from '@/i18n/locales';
import { startCheckoutAction, type PlanFormState } from '../actions';

export type PlanCard = { key: string; name: string; price: string; featured: boolean; features: string[] };
type Method = 'card' | 'dialog' | 'voucher';
type Labels = {
  mostChosen: string; perMonth: string; payHow: string; methods: Record<Method, [string, string]>;
  today: string; free: string; later: string; priceMonth: string; submit: string; working: string;
};

const FORM_ID = 'co-form';
const METHOD_ICON: Record<Method, IconName> = { card: 'card', dialog: 'phone', voucher: 'ticket' };

/**
 * Canvas 01-03: plans on the left, how to pay on the right, one form. The plan radios sit outside
 * the <form> element (the country picker is its own form) and join it through form="co-form".
 * Prices here are for display; the server works out the real charge from the account's country.
 */
export function PlansForm({ lang, intro, fine, cards, methods, defaultMethod, trial, labels }: {
  lang: Locale; trial: boolean; intro: ReactNode; fine: ReactNode; cards: PlanCard[]; methods: Method[]; defaultMethod?: Method; labels: Labels;
}) {
  const [state, action] = useActionState<PlanFormState, FormData>(startCheckoutAction, {});
  const firstPlan = (cards.find(c => c.featured) ?? cards[0]).key;
  const [plan, setPlan] = useState(state.plan ?? firstPlan);
  const [method, setMethod] = useState<Method>(
    (state.method as Method) ?? (defaultMethod && methods.includes(defaultMethod) ? defaultMethod : methods[0]),
  );
  const chosen = cards.find(c => c.key === plan) ?? cards[0];

  return (
    <div className="co-grid">
      <section className="co-plans" aria-labelledby="plans-title">
        {intro}
        <div className="co-cards" role="radiogroup" aria-labelledby="plans-title">
          {cards.map(c => (
            <label key={c.key} className={`co-card ${c.key === plan ? 'on' : ''}`}>
              <input type="radio" name="plan" value={c.key} form={FORM_ID} checked={c.key === plan} onChange={() => setPlan(c.key)} className="sr-only" />
              <CardBody card={c} labels={labels} />
            </label>
          ))}
        </div>
        {fine}
      </section>

      <aside className="co-pay">
        <form id={FORM_ID} action={action}>
          <input type="hidden" name="lang" value={lang} />
          <fieldset className="co-methods">
            <legend className="co-pay-title">{labels.payHow}</legend>
            {methods.map(m => (
              <label key={m} className={`co-method ${m === method ? 'on' : ''}`}>
                <input type="radio" name="method" value={m} checked={m === method} onChange={() => setMethod(m)} />
                <Icon name={METHOD_ICON[m]} />
                <span><b>{labels.methods[m][0]}</b><small>{labels.methods[m][1]}</small></span>
              </label>
            ))}
          </fieldset>
          <dl className="co-summary">
            <div><dt>{labels.today}</dt><dd className="strong">{trial ? labels.free : labels.priceMonth.replace('{price}', chosen.price)}</dd></div>
            {trial && <div><dt>{labels.later}</dt><dd>{labels.priceMonth.replace('{price}', chosen.price)}</dd></div>}
          </dl>
          <div className="form-err" role="alert" aria-live="assertive">{state.error}</div>
          <Submit labels={labels} />
        </form>
      </aside>
    </div>
  );
}

function Submit({ labels }: { labels: Labels }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary btn-block btn-tall" disabled={pending} aria-busy={pending}>
      {pending ? labels.working : labels.submit}
    </button>
  );
}

function CardBody({ card, labels }: { card: PlanCard; labels: Pick<Labels, 'mostChosen' | 'perMonth'> }) {
  return (
    <>
      {card.featured && <span className="co-badge">{labels.mostChosen}</span>}
      <span className="co-card-name">{card.name}</span>
      <span className="co-price">{card.price}<small> {labels.perMonth}</small></span>
      <ul className="co-feats">
        {card.features.map(f => <li key={f}><Icon name="check" />{f}</li>)}
      </ul>
    </>
  );
}

/** The same cards without choosing, for prices in another country. */
export function PlanCards({ cards, labels }: { cards: PlanCard[]; labels: Pick<Labels, 'mostChosen' | 'perMonth'> }) {
  return (
    <div className="co-cards">
      {cards.map(c => <div key={c.key} className={`co-card ${c.featured ? 'on' : ''}`}><CardBody card={c} labels={labels} /></div>)}
    </div>
  );
}

/** "Prices for [Sri Lanka · LKR]". Changes the page straight away; the button is there for when scripts haven't loaded. */
export function CountryPicker({ lang, value, options, labels }: {
  lang: Locale; value: string; options: { code: string; label: string }[]; labels: { pricesFor: string; show: string };
}) {
  return (
    <form className="co-country" action={`/${lang}/plans`} method="get">
      <label htmlFor="co-country">{labels.pricesFor}</label>
      <select id="co-country" className="input" name="country" defaultValue={value} onChange={e => e.currentTarget.form?.requestSubmit()}>
        {options.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}
      </select>
      <noscript><button className="btn btn-ghost btn-sm">{labels.show}</button></noscript>
    </form>
  );
}
