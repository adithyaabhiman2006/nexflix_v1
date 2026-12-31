'use server';

import { revalidatePath } from 'next/cache';
import { sampleComing } from '@/config/sample-coming';
import { getSessionUser } from '@/core/auth/session';
import { upcoming } from '@/core/catalogue/coming';
import { setReminder } from '@/core/reminders';

/** Returns false when nothing was saved: signed out, or not a title that is still to come. */
export async function remindAction(titleId: string, on: boolean): Promise<boolean> {
  const user = await getSessionUser();
  if (!user || typeof titleId !== 'string' || typeof on !== 'boolean') return false;
  const now = new Date();
  if (on && !upcoming(sampleComing(now), now).some(x => x.title.id === titleId)) return false;
  await setReminder(user.id, titleId, on);
  revalidatePath('/[lang]/new', 'page');
  return true;
}
