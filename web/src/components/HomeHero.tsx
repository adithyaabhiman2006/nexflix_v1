'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { useToast } from './Toast';

export type HeroSlide = {
  id: string;
  name: string;
  altName: string;
  kicker?: string;
  meta: string[];
  langLine: string;
  synopsis: string;
  art: string;
  position: string;
  infoHref: string;
};

type Labels = { featured: string; play: string; moreInfo: string; addToList: string; soon: string };

const SECONDS = 9;

/** The home banner (canvas 01-01): one featured title at a time, moving on every few seconds. */
export function HomeHero({ slides, labels }: { slides: HeroSlide[]; labels: Labels }) {
  const [on, setOn] = useState(0);
  const [paused, setPaused] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (paused || slides.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setTimeout(() => setOn(i => (i + 1) % slides.length), SECONDS * 1000);
    return () => clearTimeout(id);
  }, [on, paused, slides.length]);

  const soon = () => toast(labels.soon);

  return (
    <section className="hero home-hero" aria-label={labels.featured} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {slides.map((s, i) => (
        <div key={s.id} className={`hero-slide ${i === on ? 'on' : ''}`} aria-hidden={i !== on}>
          <div className="hero-art">
            <Image className="art art-banner" src={s.art} alt="" fill sizes="100vw" priority={i === 0} style={{ objectPosition: s.position }} />
          </div>
          <div className="hero-body">
            {s.kicker && <div className="hero-kicker"><span className="hero-badge">{s.kicker}</span></div>}
            <h1 className="hero-name font-display">{s.name}</h1>
            <div className="hero-alt" lang="si">{s.altName}</div>
            <div className="hero-meta">
              {s.meta.map((m, n) => <span key={n}>{m}</span>)}
              <span className="rating">[RATING]</span>
              <span>{s.langLine}</span>
            </div>
            <p className="hero-syn">{s.synopsis}</p>
            <div className="hero-cta">
              <button type="button" className="btn btn-primary btn-lg" onClick={soon} tabIndex={i === on ? 0 : -1}><Icon name="play" />{labels.play}</button>
              <Link className="btn btn-secondary btn-lg" href={s.infoHref} tabIndex={i === on ? 0 : -1}><Icon name="info" />{labels.moreInfo}</Link>
              <button type="button" className="icon-btn" onClick={soon} aria-label={labels.addToList} tabIndex={i === on ? 0 : -1}><Icon name="plus" /></button>
            </div>
          </div>
        </div>
      ))}
      {slides.length > 1 && (
        <div className="hero-dots">
          {slides.map((s, i) => (
            <button key={s.id} type="button" className={i === on ? 'on' : ''} onClick={() => setOn(i)} aria-label={s.name} aria-current={i === on} />
          ))}
        </div>
      )}
    </section>
  );
}
