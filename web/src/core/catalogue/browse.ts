/*
 * Filters and sorting for a category page (canvas 09-35). Plain functions with no database, so the
 * rules can be tested; they become the query's WHERE and ORDER BY when titles move into the database.
 */

/** Categories as in the database (prisma/seed.ts), with their interface text. */
export const CATEGORIES = { cinema: 'catCinema', teledrama: 'catTeledrama', dubbed: 'catDubbed', programme: 'catProgramme' } as const;
export type CategoryKey = keyof typeof CATEGORIES;
export const isCategory = (s: string): s is CategoryKey => Object.hasOwn(CATEGORIES, s);

export const SORTS = ['new', 'az', 'old'] as const;
export type Sort = (typeof SORTS)[number];
export const isSort = (s: string): s is Sort => (SORTS as readonly string[]).includes(s);

export type Browsable = {
  en: string; si: string; year?: number; genres: string[];
  /** Episodes in each season. Absent for films. */
  seasons?: number[];
  /** Still getting a new episode every week. */
  weekly?: boolean;
  isNew?: boolean;
};

/** Filters that aren't genres. */
const SPECIAL: Record<string, (t: Browsable) => boolean> = {
  weekly: t => !!t.weekly,
  completed: t => !!t.seasons?.length && !t.weekly,
};

/** The chips worth showing: only ones that match something, in the canvas order (weekly, genres, completed). */
export function filtersFor(titles: Browsable[]): string[] {
  const has = (f: string) => titles.some(SPECIAL[f]);
  const genres = [...new Set(titles.flatMap(t => t.genres))];
  return [...(has('weekly') ? ['weekly'] : []), ...genres, ...(has('completed') ? ['completed'] : [])];
}

export function browse<Title extends Browsable>(titles: Title[], filter: string | null, sort: Sort, lang: 'en' | 'si'): Title[] {
  const fits = !filter ? () => true : Object.hasOwn(SPECIAL, filter) ? SPECIAL[filter] : (t: Browsable) => t.genres.includes(filter);
  const fresh = (t: Browsable) => (t.weekly || t.isNew ? 1 : 0);
  const order: Record<Sort, (a: Title, b: Title) => number> = {
    // New releases and running series first, then by year. Titles with no year known go last either way.
    new: (a, b) => fresh(b) - fresh(a) || (b.year ?? 0) - (a.year ?? 0),
    old: (a, b) => (a.year ?? 9999) - (b.year ?? 9999),
    az: (a, b) => a[lang].localeCompare(b[lang], lang),
  };
  return titles.filter(fits).sort(order[sort]);
}
