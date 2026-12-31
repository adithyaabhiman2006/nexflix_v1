'use client';

import { useState, useTransition } from 'react';
import { remindAction } from '@/app/[lang]/(site)/new/actions';
import { Icon } from './Icon';
import { useToast } from './Toast';

type Props = { titleId: string; name: string; initial: boolean; labels: { remind: string; set: string; failed: string } };

/** "+ Remind me" / "✓ Reminder set". Changes at once, and goes back if saving fails. */
export function RemindButton({ titleId, name, initial, labels }: Props) {
  const [on, setOn] = useState(initial);
  const [saving, start] = useTransition();
  const toast = useToast();

  const toggle = () => {
    const next = !on;
    setOn(next);
    start(async () => {
      const saved = await remindAction(titleId, next).catch(() => false);
      if (!saved) { setOn(!next); toast(labels.failed); }
    });
  };

  const label = on ? labels.set : labels.remind;
  return (
    <button type="button" className={`btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`} aria-label={`${label}: ${name}`} disabled={saving} onClick={toggle}>
      <Icon name={on ? 'check' : 'plus'} />{label}
    </button>
  );
}
