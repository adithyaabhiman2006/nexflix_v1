'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

/** The Sort menu on a category page. Each choice is an address, so the order survives a reload or a shared link. */
export function SortSelect({ label, value, options }: { label: string; value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  return (
    <label className="sort-box" aria-busy={busy}>
      {label}
      <select
        // A new key after each change keeps the menu in step with the address, also on Back.
        key={value}
        className="input"
        defaultValue={value}
        onChange={e => {
          const to = options.find(o => o.value === e.target.value)?.href;
          if (to) startTransition(() => router.replace(to, { scroll: false }));
        }}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
