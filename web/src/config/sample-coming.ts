/*
 * Sample "Coming soon" titles (canvas 07-26) until release dates live in the database.
 * The three titles are the ones on the canvas; the dates are invented, counted from today.
 * Development only: in production the list is empty.
 */
import { SAMPLE_TITLES, type SampleTitle } from './sample-titles';

export type ComingTitle = { title: SampleTitle; art: string; releaseAt: Date; hasTrailer?: boolean };

const LIST = [
  { id: 'rosa-adare', art: '/demo/posters/rosa-adare.jpg', inDays: 33 },
  { id: 'the-wife', art: '/demo/banners/the-wife.jpg', inDays: 9, hasTrailer: true },
  { id: 'oic-gadafi', art: '/demo/posters/oic-gadafi.jpg', inDays: 20 },
];

export function sampleComing(now: Date): ComingTitle[] {
  return LIST.flatMap(({ id, inDays, ...rest }) => {
    const title = SAMPLE_TITLES.get(id);
    return title ? [{ ...rest, title, releaseAt: new Date(now.getTime() + inDays * 86_400_000) }] : [];
  });
}
