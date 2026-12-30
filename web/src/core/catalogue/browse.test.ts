import { describe, expect, it } from 'vitest';
import { SAMPLE_TITLES } from '@/config/sample-titles';
import { browse, filtersFor, isCategory, isSort } from './browse';

const all = [...SAMPLE_TITLES.values()];
const tv = all.filter(t => t.cat === 'teledrama');
const films = all.filter(t => t.cat === 'cinema');
const ids = (l: { id: string }[]) => l.map(t => t.id);

describe('category pages', () => {
  it('knows its categories and sorts, and nothing else', () => {
    expect(isCategory('cinema')).toBe(true);
    for (const s of ['', 'nope', 'constructor', 'toString', '__proto__']) expect(isCategory(s), s).toBe(false);
    expect(isSort('az')).toBe(true);
    expect(isSort('constructor')).toBe(false);
  });

  it('offers only filters that match something', () => {
    for (const list of [tv, films]) for (const f of filtersFor(list)) expect(browse(list, f, 'new', 'en').length, f).toBeGreaterThan(0);
    expect(filtersFor(tv)[0]).toBe('weekly');
    expect(filtersFor(tv).at(-1)).toBe('completed');
    expect(filtersFor(films)).not.toContain('weekly');
    expect(filtersFor([])).toEqual([]);
  });

  it('splits series into running and completed', () => {
    expect(ids(browse(tv, 'weekly', 'az', 'en'))).toEqual(['koombiyo', 'sidu']);
    expect(ids(browse(tv, 'completed', 'az', 'en'))).toEqual(['siri-sirimal', 'wes']);
  });

  it('sorts newest first with new releases on top, and leaves the list it was given alone', () => {
    const before = ids(films);
    const sorted = browse(films, null, 'new', 'en');
    expect(sorted[0].id).toBe('the-wife');
    expect(sorted.at(-1)!.year).toBeUndefined();
    expect(ids(films)).toEqual(before);
  });

  it('sorts oldest first, with unknown years last', () => {
    const years = browse(films, null, 'old', 'en').map(t => t.year ?? 9999);
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });

  it('sorts A to Z by the name on screen', () => {
    expect(ids(browse(tv, null, 'az', 'en'))).toEqual(['koombiyo', 'sidu', 'siri-sirimal', 'wes']);
    const si = browse(films, null, 'az', 'si').map(t => t.si);
    expect(si).toEqual([...si].sort((a, b) => a.localeCompare(b, 'si')));
  });

  it('an unknown filter matches nothing', () => expect(browse(tv, 'constructor', 'new', 'en')).toEqual([]));
});
