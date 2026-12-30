'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { switchLocalePath, type Locale } from '@/i18n/locales';
import { translate } from '@/i18n/t';

/**
 * The "සිං | EN" pill from the canvas. The current language is highlighted; tapping goes to the other one.
 * It links to the same page in the other language, so it needs the address. On pages like /title/[id]
 * the address isn't known when the shell is prerendered, so a look-alike shows until it is.
 */
export function LangSwitch({ lang }: { lang: Locale }) {
  return (
    <Suspense fallback={<span className="lang-pill" aria-hidden="true"><Labels lang={lang} /></span>}>
      <LangLink lang={lang} />
    </Suspense>
  );
}

function LangLink({ lang }: { lang: Locale }) {
  const pathname = usePathname() || `/${lang}`;
  const router = useRouter();
  const other: Locale = lang === 'si' ? 'en' : 'si';
  const to = switchLocalePath(pathname, other);
  return (
    <Link
      className="lang-pill"
      href={to}
      hrefLang={other}
      lang={other}
      aria-label={translate(lang, 'switchLanguage')}
      prefetch={false}
      scroll={false}
      onClick={e => {
        // Keep the search when switching on the search page. Read on click, so pages can still be prerendered.
        if (!/\/search$/.test(pathname) || !location.search || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        router.push(to + location.search, { scroll: false });
      }}
    >
      <Labels lang={lang} />
    </Link>
  );
}

function Labels({ lang }: { lang: Locale }) {
  return (
    <>
      <span className={lang === 'si' ? 'on' : ''} lang="si">සිං</span>
      <span className="sep" aria-hidden="true">|</span>
      <span className={lang === 'en' ? 'on' : ''} lang="en">EN</span>
    </>
  );
}
