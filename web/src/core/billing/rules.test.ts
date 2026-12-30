import { describe, expect, it } from 'vitest';
import { addMonth, firstPeriod, givesAccess, paymentReference, REFERENCE_PATTERN, trialEligible } from './rules';

describe('billing periods', () => {
  it('renews one calendar month later at the same time', () => {
    expect(addMonth(new Date('2026-11-20T10:30:00Z')).toISOString()).toBe('2026-12-20T10:30:00.000Z');
    expect(addMonth(new Date('2026-12-15T08:00:00Z')).toISOString()).toBe('2027-01-15T08:00:00.000Z');
  });

  it('keeps month-end starts inside the next month', () => {
    expect(addMonth(new Date('2027-01-31T12:00:00Z')).toISOString()).toBe('2027-02-28T12:00:00.000Z');
    expect(addMonth(new Date('2028-01-31T12:00:00Z')).toISOString()).toBe('2028-02-29T12:00:00.000Z');
    expect(addMonth(new Date('2026-08-31T12:00:00Z')).toISOString()).toBe('2026-09-30T12:00:00.000Z');
  });

  it('starts a 7-day trial, or a paid month', () => {
    const now = new Date('2026-11-20T10:00:00Z');
    expect(firstPeriod(true, now)).toEqual({ status: 'trial', trialEndsAt: new Date('2026-11-27T10:00:00Z'), currentPeriodEnd: new Date('2026-11-27T10:00:00Z') });
    expect(firstPeriod(false, now)).toEqual({ status: 'active', trialEndsAt: null, currentPeriodEnd: new Date('2026-12-20T10:00:00Z') });
  });
});

describe('access and trials', () => {
  const now = new Date('2026-11-20T10:00:00Z');
  const later = new Date('2026-11-21T10:00:00Z');
  const earlier = new Date('2026-11-19T10:00:00Z');

  it('gives access while the period lasts, even after cancelling', () => {
    expect(givesAccess({ status: 'trial', currentPeriodEnd: later }, now)).toBe(true);
    expect(givesAccess({ status: 'active', currentPeriodEnd: later }, now)).toBe(true);
    expect(givesAccess({ status: 'cancelled', currentPeriodEnd: later }, now)).toBe(true);
  });

  it('gives no access once the period has ended or the subscription expired', () => {
    expect(givesAccess({ status: 'active', currentPeriodEnd: earlier }, now)).toBe(false);
    expect(givesAccess({ status: 'expired', currentPeriodEnd: later }, now)).toBe(false);
  });

  it('allows one free trial per account', () => {
    expect(trialEligible(null)).toBe(true);
    expect(trialEligible(earlier)).toBe(false);
  });
});

describe('payment references', () => {
  it('look like NX-7KQ2MD4P and avoid look-alike characters', () => {
    for (let i = 0; i < 200; i++) expect(paymentReference()).toMatch(REFERENCE_PATTERN);
  });
});
