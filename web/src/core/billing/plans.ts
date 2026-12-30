import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { db } from '../db';
import { METHODS, type Method } from './rules';

export type PricedPlan = {
  key: string; nameEn: string; nameSi: string; screens: number; dataSaver: boolean; featured: boolean;
  monthlyMinor: number; currency: string;
};
export type CountryOffer = {
  code: string; nameEn: string; nameSi: string; currency: string; methods: Method[]; plans: PricedPlan[];
};

/**
 * What we sell in one country: its active plans with their monthly price, and the payment
 * methods offered there. Cached; the admin price screen refreshes the "plans" tag on save.
 * Null when we don't sell in that country.
 */
export async function offerFor(countryCode: string): Promise<CountryOffer | null> {
  'use cache';
  cacheTag('plans', 'countries');
  cacheLife('hours');
  const c = await db.country.findUnique({
    where: { code: countryCode },
    select: {
      code: true, nameEn: true, nameSi: true, currency: true, methods: true,
      planPrices: {
        where: { plan: { active: true } },
        select: { monthlyMinor: true, plan: { select: { key: true, nameEn: true, nameSi: true, screens: true, dataSaver: true, featured: true, sortOrder: true } } },
      },
    },
  });
  if (!c) return null;
  const plans = c.planPrices
    .sort((a, b) => a.plan.sortOrder - b.plan.sortOrder)
    .map(({ monthlyMinor, plan: p }) => ({
      key: p.key, nameEn: p.nameEn, nameSi: p.nameSi, screens: p.screens, dataSaver: p.dataSaver, featured: p.featured,
      monthlyMinor, currency: c.currency,
    }));
  // Always in the canvas order (card, Dialog, voucher), whatever order the country lists them in.
  const methods = METHODS.filter(m => c.methods.includes(m));
  return { code: c.code, nameEn: c.nameEn, nameSi: c.nameSi, currency: c.currency, methods, plans };
}
