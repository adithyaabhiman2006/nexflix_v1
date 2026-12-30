'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Icon } from './Icon';

type Props = {
  /** The search page's address, without the query. */
  action: string;
  initial: string;
  maxLength: number;
  labels: { search: string; placeholder: string; hint: string; clear: string };
};

/** The big box on the search page. Results follow a moment after typing stops; the address keeps the search, so it can be shared. */
export function SearchField({ action, initial, maxLength, labels }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [q, setQ] = useState(initial);
  const [busy, startTransition] = useTransition();

  // Ready to type when there is nothing to show yet; with results, a phone's keyboard would cover them.
  useEffect(() => {
    if (!input.current?.value) input.current?.focus();
    return () => clearTimeout(timer.current);
  }, []);

  function show(value: string, wait: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const v = value.trim();
      startTransition(() => router.replace(v ? `${action}?q=${encodeURIComponent(v)}` : action, { scroll: false }));
    }, wait);
  }

  return (
    <form role="search" className="search-big" action={action} aria-busy={busy} onSubmit={e => { e.preventDefault(); show(q, 0); }}>
      <Icon name="search" />
      <label className="sr" htmlFor="search-page">{labels.search}</label>
      <input
        ref={input}
        id="search-page"
        name="q"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={maxLength}
        value={q}
        placeholder={labels.placeholder}
        onChange={e => { setQ(e.target.value); show(e.target.value, 250); }}
      />
      <span className="hint">{labels.hint}</span>
      {q && (
        <button type="button" className="search-x" aria-label={labels.clear} onClick={() => { setQ(''); show('', 0); input.current?.focus(); }}>
          <Icon name="x" />
        </button>
      )}
    </form>
  );
}
