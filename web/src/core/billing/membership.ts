import 'server-only';
import { connection } from 'next/server';
import { db } from '../db';
import { givesAccess } from './rules';

export type Membership = {
  id: string; planKey: string; planNameEn: string; planNameSi: string; status: 'trial' | 'active' | 'cancelled';
  trialEndsAt: Date | null; currentPeriodEnd: Date; monthlyMinor: number; currency: string;
};

/** The subscription that lets this member watch right now, or null. Always read fresh, never cached. */
export async function currentMembership(userId: string): Promise<Membership | null> {
  await connection();
  const now = new Date();
  const subs = await db.subscription.findMany({
    where: { userId, status: { in: ['trial', 'active', 'cancelled'] }, currentPeriodEnd: { gt: now } },
    orderBy: { currentPeriodEnd: 'desc' },
    take: 1,
    include: { plan: { select: { nameEn: true, nameSi: true } } },
  });
  const s = subs[0];
  if (!s || !givesAccess(s, now)) return null;
  return {
    id: s.id, planKey: s.planKey, planNameEn: s.plan.nameEn, planNameSi: s.plan.nameSi,
    status: s.status as Membership['status'], trialEndsAt: s.trialEndsAt, currentPeriodEnd: s.currentPeriodEnd,
    monthlyMinor: s.monthlyMinor, currency: s.currency,
  };
}

/** Whether this member may start a free trial. */
export async function canStartTrial(userId: string): Promise<boolean> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { trialUsedAt: true } });
  return !!u && u.trialUsedAt === null;
}
