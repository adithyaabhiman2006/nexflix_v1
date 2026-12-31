import 'server-only';
import { db } from './db';

/** "Remind me" on titles that aren't out yet. Sending the reminders waits for the release job. */

export async function reminderIds(userId: string): Promise<Set<string>> {
  const rows = await db.reminder.findMany({ where: { userId }, select: { titleId: true } });
  return new Set(rows.map(r => r.titleId));
}

/** Asking twice for the same thing is harmless. */
export async function setReminder(userId: string, titleId: string, on: boolean): Promise<void> {
  if (on) await db.reminder.createMany({ data: [{ userId, titleId }], skipDuplicates: true });
  else await db.reminder.deleteMany({ where: { userId, titleId } });
}
