import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { href, type Locale } from '@/i18n/locales';
import { translator } from '@/i18n/t';

/** Logo and "1 Plan — 2 Payment — 3 Start watching" (canvas 01-03). `step` is the one in bold. */
export function CheckoutTop({ lang, step }: { lang: Locale; step: 1 | 2 | 3 }) {
  const t = translator(lang);
  const steps = [t('stepPlan'), t('stepPayment'), t('stepWatch')];
  return (
    <header className="co-top">
      <Link className="brand" href={href(lang)}><Logo /></Link>
      <ol className="co-steps" aria-label={t('checkoutSteps')}>
        {steps.map((s, i) => (
          <li key={s} className={i + 1 === step ? 'on' : ''} aria-current={i + 1 === step ? 'step' : undefined}>
            {i + 1} {s}
          </li>
        ))}
      </ol>
    </header>
  );
}
