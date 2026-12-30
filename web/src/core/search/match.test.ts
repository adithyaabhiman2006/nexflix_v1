import { describe, expect, it } from 'vitest';
import { SAMPLE_TITLES } from '@/config/sample-titles';
import { isSure, MAX_QUERY, normalise, searchTitles } from './match';

const titles = [...SAMPLE_TITLES.values()];
const ids = (q: string) => searchTitles(titles, q).map(m => m.title.id);

describe('title search', () => {
  it('finds every title first by its own English and Sinhala name', () => {
    for (const t of titles) {
      expect(ids(t.en)[0], t.en).toBe(t.id);
      expect(ids(t.si)[0], t.si).toBe(t.id);
    }
  });

  it.each([
    ['koombiyo', 'koombiyo'], ['kumbiyo', 'koombiyo'], ['KUMBIYO ', 'koombiyo'], ['koobiyo', 'koombiyo'], ['the ants', 'koombiyo'],
    ['tala', 'thaala'], ['thala', 'thaala'], ['walampuri', 'valampuri'], ['modatharindu', 'moda-tharindu'],
    ['prawegaya', 'pravegaya'], ['gadaffi', 'oic-gadafi'], ['mariya', 'maariya'], ['wijayaba', 'vijayaba-kollaya'],
    ['nelum', 'sihina-nelum-mal'], ['uturn', 'u-turn'], ['maya', 'maya-3d'],
  ])('English letters: %s finds %s', (q, id) => expect(ids(q)[0]).toBe(id));

  it.each([
    ['කූඹි', 'koombiyo'], ['කුඹියෝ', 'koombiyo'], ['නෙළුම්', 'sihina-nelum-mal'],
    ['ප්රවේගය', 'pravegaya'], // typed without the invisible joiner
  ])('Sinhala script: %s finds %s', (q, id) => expect(ids(q)[0]).toBe(id));

  it('one letter only matches the start of a word', () => {
    expect(ids('k').length).toBeGreaterThan(0);
    for (const m of searchTitles(titles, 'k')) {
      expect([m.title.en, m.title.si, ...(m.title.aliases ?? [])].some(n => ` ${normalise(n)}`.includes(' k')), m.title.en).toBe(true);
    }
  });

  it('finds nothing for blanks, punctuation or nonsense', () => {
    for (const q of ['', '   ', '!!!', '%', 'zzzxqj', 'breaking bad']) expect(ids(q), q).toEqual([]);
  });

  it('copes with very long input', () => {
    expect(ids('x'.repeat(100_000))).toEqual([]);
    expect(ids('koombiyo' + ' '.repeat(MAX_QUERY * 10) + 'zzz')[0]).toBe('koombiyo');
  });

  it('is sure of a real name, not of a guess', () => {
    expect(isSure(searchTitles(titles, 'koombiyo')[0])).toBe(true);
    expect(isSure(searchTitles(titles, 'koobiyo')[0])).toBe(false);
  });
});
