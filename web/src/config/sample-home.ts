/*
 * Sample titles for the home screen (canvas 01-01) until titles live in the database.
 * Taken from the HTML demo (js/data.js); artwork is the local copy in public/demo.
 * Development only: in production these lists are empty and the home shows only the greeting.
 */
import type { SampleGenre } from './sample-titles';

const dev = process.env.NODE_ENV !== 'production';
const poster = (id: string) => `/demo/posters/${id}.jpg`;
const banner = (id: string) => `/demo/banners/${id}.jpg`;

export type SampleHero = {
  id: string; en: string; si: string; year: number; mins: number;
  genres: SampleGenre[]; art: string; position: string; isNew?: boolean;
};

export const SAMPLE_HERO: SampleHero[] = dev ? [
  { id: 'the-wife', en: 'The Wife', si: 'වයිෆ්', year: 2026, mins: 120, genres: ['crime', 'drama'], art: banner('the-wife'), position: '50% 34%', isNew: true },
  { id: 'vijayaba-kollaya', en: 'Vijayaba Kollaya', si: 'විජයබා කොල්ලය', year: 2019, mins: 120, genres: ['history', 'drama'], art: banner('vijayaba-kollaya'), position: '50% 24%' },
  { id: 'maya-3d', en: 'Maya 3D', si: 'මායා', year: 2016, mins: 120, genres: ['thriller'], art: banner('maya-3d'), position: '50% 12%' },
  { id: 'pravegaya', en: 'Pravegaya', si: 'ප්‍රවේගය', year: 2015, mins: 145, genres: ['action', 'thriller'], art: banner('pravegaya'), position: '50% 22%' },
] : [];

/** Continue watching: share watched and what's left. `ep` is set for teledramas. */
export const SAMPLE_CONTINUE = dev ? [
  { id: 'koombiyo', name: 'Koombiyo', art: poster('koombiyo'), share: .6, ep: 'S1 · E4' },
  { id: 'neera', name: 'Neera', art: poster('neera-wide'), share: .35, left: 48 },
  { id: 'sidu', name: 'Sidu', art: poster('sidu'), share: .12, ep: 'S2 · E11' },
  { id: 'gajaman', name: 'Gajaman', art: poster('gajaman'), share: .2, left: 70 },
  { id: 'wes', name: 'Wes', art: poster('wes'), share: .5, ep: 'S1 · E8' },
  { id: 'thaala', name: 'Thaala', art: poster('thaala-wide'), share: .6, left: 22 },
] : [];

export const SAMPLE_TRENDING = dev
  ? ['maariya', 'ayu', 'sihina-nelum-mal', 'ran-kevita', 'goal', 'thaala', 'passport', 'u-turn', 'rosa-adare', 'jangi-hora'].map(id => ({ id, art: poster(id) }))
  : [];

export const SAMPLE_CINEMA = dev
  ? ['oic-gadafi', 'moda-tharindu', 'devi-kusumasana', 'father', 'mandara', 'valampuri', 'sinhawalokanaya', 'gini-avi-saha-gini-keli', 'the-wife', 'pravegaya'].map(id => ({ id, art: poster(id) }))
  : [];

export const SAMPLE_TELEDRAMA = dev
  ? ['koombiyo', 'wes', 'sidu', 'siri-sirimal', 'neera', 'maariya'].map(id => ({ id, art: poster(id) }))
  : [];
