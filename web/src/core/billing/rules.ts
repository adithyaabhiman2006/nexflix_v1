import { randomInt } from 'node:crypto';

/* Pure billing rules: no database, so they are easy to test (rules.test.ts). */

export const TRIAL_DAYS = 7; // canvas 01-03: "7 days free, then billed monthly"
const DAY = 86_400_000;

export type Method = 'card' | 'dialog' | 'voucher';
export const METHODS: readonly Method[] = ['card', 'dialog', 'voucher'];
export const isMethod = (v: string): v is Method => (METHODS as readonly string[]).includes(v);

/** One free trial per account. */
export const trialEligible = (trialUsedAt: Date | null) => trialUsedAt === null;

export const trialEnd = (from: Date) => new Date(from.getTime() + TRIAL_DAYS * DAY);

/**
 * One calendar month later, keeping the time of day. A start on 31 January renews on the last
 * day of February, not in March.
 */
export function addMonth(from: Date): Date {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** What a new subscription looks like when its first payment (or trial) is confirmed. */
export function firstPeriod(trial: boolean, now: Date) {
  if (trial) {
    const end = trialEnd(now);
    return { status: 'trial' as const, trialEndsAt: end, currentPeriodEnd: end };
  }
  return { status: 'active' as const, trialEndsAt: null, currentPeriodEnd: addMonth(now) };
}

/** A subscription gives access until its period ends, including after it is cancelled. */
export function givesAccess(s: { status: string; currentPeriodEnd: Date }, now: Date) {
  return (s.status === 'trial' || s.status === 'active' || s.status === 'cancelled') && s.currentPeriodEnd > now;
}

/* Payment references, e.g. NX-7KQ2MD4P. No 0/O or 1/I, so they read clearly over the phone. */
const REF_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const paymentReference = () => 'NX-' + Array.from({ length: 8 }, () => REF_CHARS[randomInt(REF_CHARS.length)]).join('');
export const REFERENCE_PATTERN = /^NX-[2-9A-HJ-NP-Z]{8}$/;
