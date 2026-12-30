'use server';

import { notFound, redirect } from 'next/navigation';
import { startCheckout, settleCheckout, checkoutForUser, type CheckoutError, type Outcome } from '@/core/billing/checkout';
import { simulatorEnabled } from '@/core/billing/provider';
import { isMethod } from '@/core/billing/rules';
import { getSessionUser } from '@/core/auth/session';
import { hasLocale, href, type Locale } from '@/i18n/locales';
import { translate } from '@/i18n/t';
import type { StringKey } from '@/i18n/strings';

export type PlanFormState = { error?: string; plan?: string; method?: string };

const ERR: Record<CheckoutError, StringKey> = {
  noPlan: 'errNoPlan', methodNotOffered: 'errMethodNotOffered', alreadyMember: 'memberAlready',
  voucherLater: 'errVoucherLater', unavailable: 'errPaymentsOff', rateLimited: 'errCheckoutRate',
};

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '');
const langOf = (fd: FormData): Locale => { const l = str(fd, 'lang'); return hasLocale(l) ? l : 'en'; };

/** "Start 7-day free trial" on canvas 01-03. Only the plan and method come from the form; the price never does. */
export async function startCheckoutAction(_: PlanFormState, fd: FormData): Promise<PlanFormState> {
  const lang = langOf(fd);
  const user = await getSessionUser();
  if (!user) redirect(`${href(lang, '/login')}?next=${encodeURIComponent(href(lang, '/plans'))}`);
  const plan = str(fd, 'plan');
  const method = str(fd, 'method');
  if (!isMethod(method)) return { error: translate(lang, 'errMethodNotOffered'), plan, method };
  const r = await startCheckout({ userId: user.id, planKey: plan, method, lang });
  if (!r.ok) {
    if (r.error === 'alreadyMember') redirect(href(lang, '/plans'));
    return { error: translate(lang, ERR[r.error]), plan, method };
  }
  redirect(r.url);
}

/** Development only: the simulated provider's answer, as its webhook would send it. */
export async function simulatorAnswerAction(fd: FormData): Promise<void> {
  if (!simulatorEnabled()) notFound();
  const lang = langOf(fd);
  const user = await getSessionUser();
  if (!user) notFound();
  const id = str(fd, 'checkout');
  // Only the member who started the checkout can answer it here. The real provider signs its webhooks instead.
  if (!(await checkoutForUser(id, user.id))) notFound();
  const outcome = str(fd, 'outcome');
  if (outcome !== 'approved' && outcome !== 'pending' && outcome !== 'declined') notFound();
  await settleCheckout(id, outcome as Outcome, { providerRef: `SIM-${Date.now()}`, reason: str(fd, 'reason') || undefined });
  redirect(href(lang, `/checkout/${id}`));
}
