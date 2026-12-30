import 'server-only';
import { connection } from 'next/server';
import { Prisma } from '@/generated/prisma/client';
import { db } from '../db';
import { queueEmail } from '../messages/outbox';
import { receiptEmail } from '../messages/templates';
import { hit } from '../rate-limit';
import { currentMembership } from './membership';
import { offerFor } from './plans';
import { activeProvider, hostedCheckoutUrl } from './provider';
import { firstPeriod, paymentReference, trialEligible, type Method } from './rules';

/*
 * Every money rule for joining lives here. Screens call these functions and translate the error codes.
 *
 * - The price, currency and trial are worked out here from the member's account country,
 *   never taken from the browser.
 * - Access starts only in settleCheckout(), which the provider's confirmation calls.
 *   Coming back from the payment page proves nothing.
 * - settleCheckout() can be called more than once for the same answer (providers retry webhooks);
 *   only the first call changes anything.
 */

const CHECKOUT_MINUTES = 60;

export type CheckoutError = 'noPlan' | 'methodNotOffered' | 'alreadyMember' | 'voucherLater' | 'unavailable' | 'rateLimited';
type Fail = { ok: false; error: CheckoutError };

export async function startCheckout(o: { userId: string; planKey: string; method: Method; lang: 'en' | 'si' }):
  Promise<{ ok: true; checkoutId: string; url: string } | Fail> {
  const user = await db.user.findUnique({ where: { id: o.userId }, select: { id: true, country: true, trialUsedAt: true } });
  if (!user) return { ok: false, error: 'noPlan' };

  const offer = await offerFor(user.country);
  const plan = offer?.plans.find(p => p.key === o.planKey);
  if (!offer || !plan) return { ok: false, error: 'noPlan' };
  if (!offer.methods.includes(o.method)) return { ok: false, error: 'methodNotOffered' };
  // Vouchers redeem a prepaid code instead of paying; that screen (canvas 07-27) comes with voucher batches.
  if (o.method === 'voucher') return { ok: false, error: 'voucherLater' };
  if (await currentMembership(user.id)) return { ok: false, error: 'alreadyMember' };

  const provider = activeProvider();
  if (!provider) return { ok: false, error: 'unavailable' };
  if (!(await hit(`checkout:${user.id}`, 10, 3600)).ok) return { ok: false, error: 'rateLimited' };

  const trial = trialEligible(user.trialUsedAt);
  const checkout = await db.checkout.create({
    data: {
      userId: user.id, planKey: plan.key, countryCode: offer.code, currency: plan.currency,
      amountMinor: trial ? 0 : plan.monthlyMinor, monthlyMinor: plan.monthlyMinor, trial,
      method: o.method, language: o.lang, provider, expiresAt: new Date(Date.now() + CHECKOUT_MINUTES * 60_000),
    },
  });
  return { ok: true, checkoutId: checkout.id, url: hostedCheckoutUrl(provider, checkout.id, o.lang) };
}

export type Outcome = 'approved' | 'pending' | 'declined';

/**
 * The provider's answer for one checkout. Call only from the provider's verified webhook
 * (or, in development, the simulator). Returns the checkout's status afterwards.
 */
export async function settleCheckout(checkoutId: string, outcome: Outcome, info: { providerRef?: string; reason?: string } = {}) {
  const result = await db.$transaction(async tx => {
    // Lock the row so two deliveries of the same webhook can't both start a subscription.
    const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM checkouts WHERE id = ${checkoutId}::uuid FOR UPDATE`;
    if (!rows[0]) return null;
    if (rows[0].status !== 'open' && rows[0].status !== 'pending') return { status: rows[0].status, receipt: null };

    const c = await tx.checkout.findUniqueOrThrow({
      where: { id: checkoutId },
      include: { user: { select: { id: true, email: true, trialUsedAt: true } }, plan: { select: { nameEn: true, nameSi: true } } },
    });
    const now = new Date();
    let status: 'approved' | 'pending' | 'declined' = outcome;
    let reason = info.reason ?? null;

    if (status === 'approved') {
      // Re-check inside the lock: another checkout may have used the trial or started a membership meanwhile.
      // With a real provider a refused paid checkout must also be refunded; that arrives with the provider.
      const member = await tx.subscription.findFirst({
        where: { userId: c.userId, status: { in: ['trial', 'active', 'cancelled'] }, currentPeriodEnd: { gt: now } },
        select: { id: true },
      });
      if (member) { status = 'declined'; reason = 'alreadyMember'; }
      else if (c.trial && !trialEligible(c.user.trialUsedAt)) { status = 'declined'; reason = 'trialUsed'; }
    }

    let subscriptionId: string | null = null;
    if (status === 'approved') {
      const period = firstPeriod(c.trial, now);
      const sub = await tx.subscription.create({
        data: {
          userId: c.userId, planKey: c.planKey, countryCode: c.countryCode, currency: c.currency,
          monthlyMinor: c.monthlyMinor, method: c.method, ...period,
        },
      });
      subscriptionId = sub.id;
      if (c.trial) await tx.user.update({ where: { id: c.userId }, data: { trialUsedAt: now } });
    }

    await tx.checkout.update({
      where: { id: c.id },
      data: { status, subscriptionId, providerRef: info.providerRef ?? c.providerRef, declineReason: status === 'declined' ? reason : null },
    });

    const paymentStatus = status === 'approved' ? (c.trial ? 'trial' : 'paid') : status === 'pending' ? 'pending' : 'failed';
    const payment = await upsertPayment(tx, c, paymentStatus, subscriptionId, info.providerRef ?? null, status === 'declined' ? reason : null);

    const receipt = status === 'approved' && c.user.email
      ? { to: c.user.email, lang: c.language as 'en' | 'si', plan: c.language === 'si' ? c.plan.nameSi : c.plan.nameEn,
          trial: c.trial, amountMinor: c.amountMinor, monthlyMinor: c.monthlyMinor, currency: c.currency,
          reference: payment.reference, periodEnd: firstPeriod(c.trial, now).currentPeriodEnd }
      : null;
    return { status, receipt };
  });

  if (result?.receipt) {
    const r = result.receipt;
    await queueEmail(r.to, r.trial ? 'trial_started' : 'payment_receipt', r.lang, receiptEmail(r.lang, r));
  }
  return result?.status ?? null;
}

async function upsertPayment(
  tx: Prisma.TransactionClient,
  c: { id: string; userId: string; method: Method; amountMinor: number; currency: string },
  status: 'trial' | 'paid' | 'pending' | 'failed', subscriptionId: string | null, providerRef: string | null, failureReason: string | null,
) {
  const data = { status, subscriptionId, providerRef, failureReason };
  for (let attempt = 0; ; attempt++) {
    try {
      return await tx.payment.upsert({
        where: { checkoutId: c.id },
        update: data,
        create: { ...data, userId: c.userId, checkoutId: c.id, method: c.method, amountMinor: c.amountMinor, currency: c.currency, reference: paymentReference() },
      });
    } catch (e) {
      // A reference clash is very unlikely (32^8); try a fresh one.
      if (attempt < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
      throw e;
    }
  }
}

export type CheckoutView = {
  id: string; status: 'open' | 'pending' | 'approved' | 'declined' | 'expired'; trial: boolean; method: Method;
  planNameEn: string; planNameSi: string; amountMinor: number; monthlyMinor: number; currency: string;
  reference: string | null; declineReason: string | null; periodEnd: Date | null; trialEndsAt: Date | null; provider: string;
};

/** One of this member's checkouts, for the result page. Never another member's. */
export async function checkoutForUser(checkoutId: string, userId: string): Promise<CheckoutView | null> {
  await connection();
  if (!/^[0-9a-f-]{36}$/i.test(checkoutId)) return null;
  const c = await db.checkout.findFirst({
    where: { id: checkoutId, userId },
    include: {
      plan: { select: { nameEn: true, nameSi: true } },
      payment: { select: { reference: true } },
      subscription: { select: { currentPeriodEnd: true, trialEndsAt: true } },
    },
  });
  if (!c) return null;
  const expired = c.status === 'open' && c.expiresAt.getTime() < Date.now();
  return {
    id: c.id, status: expired ? 'expired' : c.status, trial: c.trial, method: c.method,
    planNameEn: c.plan.nameEn, planNameSi: c.plan.nameSi, amountMinor: c.amountMinor, monthlyMinor: c.monthlyMinor,
    currency: c.currency, reference: c.payment?.reference ?? null, declineReason: c.declineReason,
    periodEnd: c.subscription?.currentPeriodEnd ?? null, trialEndsAt: c.subscription?.trialEndsAt ?? null, provider: c.provider,
  };
}
