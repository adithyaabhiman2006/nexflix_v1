'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { EpisodeState } from '@/config/sample-titles';
import { Icon } from './Icon';
import { useToast } from './Toast';

/* Interactive parts of the title page (canvas 01-02). Play and trailer wait for the player. */

type ActionLabels = { trailer: string; share: string; copied: string; soon: string };

/** `planHref` is set for viewers without a membership: Play takes them to the plans instead. */
export function TitleActions({ play, planHref, labels }: { play: string; planHref?: string; labels: ActionLabels }) {
  const toast = useToast();
  const soon = () => toast(labels.soon);

  const share = async () => {
    const url = window.location.href.split('?')[0];
    try {
      await navigator.clipboard.writeText(url);
      toast(labels.copied);
    } catch {
      window.prompt(labels.share, url);
    }
  };

  return (
    <div className="tp-cta">
      {planHref
        ? <Link className="btn btn-primary btn-lg" href={planHref}><Icon name="play" />{play}</Link>
        : <button type="button" className="btn btn-primary btn-lg" onClick={soon}><Icon name="play" />{play}</button>}
      <button type="button" className="btn btn-secondary btn-lg" onClick={soon}>{labels.trailer}</button>
      <button type="button" className="btn btn-ghost btn-lg" onClick={share}><Icon name="upload" />{labels.share}</button>
    </div>
  );
}

export type EpisodeRow = { n: number; name: string; status: string; length: string; state: EpisodeState; share?: number };

export function EpisodeList({ art, episodes, labels }: { art: string; episodes: EpisodeRow[]; labels: { soon: string; notOut: string } }) {
  const toast = useToast();
  return (
    <ol className="tp-ep-list">
      {episodes.map(ep => {
        const locked = ep.state === 'upcoming';
        return (
          <li key={ep.n}>
            <button
              type="button"
              className={`tp-ep ${ep.state === 'current' ? 'current' : ''} ${locked ? 'locked' : ''}`}
              aria-current={ep.state === 'current' ? 'true' : undefined}
              onClick={() => toast(locked ? labels.notOut.replace('{n}', String(ep.n)) : labels.soon)}
            >
              <span className="tp-ep-n">{ep.n}</span>
              <span className="tp-ep-art">
                <Image className="art" src={art} alt="" fill sizes="150px" />
                {ep.share ? <span className="progress"><i style={{ width: `${Math.round(ep.share * 100)}%` }} /></span> : null}
              </span>
              <span className="tp-ep-text">
                <b>{ep.name}</b>
                {ep.status && <span>{ep.status}</span>}
              </span>
              <span className="tp-ep-len">{ep.length}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
