/*
 * Title search in Sinhala script or English letters, forgiving about spelling.
 * Plain functions with no database, so the rules can be tested. The fuzzy step compares groups of
 * three letters, as PostgreSQL's pg_trgm does, so it can move into the database with the titles.
 */

export type Searchable = { id: string; en: string; si: string; aliases?: string[] };
export type Match<Title> = { title: Title; score: number };

/** Longest search we look at. Nobody types more, and it keeps the work per request small. */
export const MAX_QUERY = 80;
/** Fuzzy matches below this likeness (0 to 1) are left out. */
const MIN_LIKENESS = 0.34;

/** Lower case, one space between words, no punctuation or invisible joiners (ප්‍ර and ප්ර are the same word). */
export function normalise(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

/** One spelling for the common ways of writing a Sinhala sound in English letters: koombiyo = kumbiyo, thaala = tala. */
export function foldSpelling(s: string): string {
  return s
    .replace(/w/g, 'v').replace(/oo|ou/g, 'u').replace(/ee/g, 'i')
    .replace(/([tdsbgk])h/g, '$1').replace(/ph/g, 'f')
    .replace(/([a-z])\1+/g, '$1');
}

function trigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (const word of s.split(' ')) {
    const p = `  ${word} `;
    for (let i = 0; i < p.length - 2; i++) out.add(p.slice(i, i + 3));
  }
  return out;
}

function likeness(a: string, b: string): number {
  const x = trigrams(a), y = trigrams(b);
  let both = 0;
  for (const g of x) if (y.has(g)) both++;
  return both / (x.size + y.size - both);
}

/** How well one name answers the query: exact, starts with, a word starts with, contains, then similar spelling. 0 is no match. */
function scoreName(name: string, q: string): number {
  if (name === q) return 100;
  const tight = name.replace(/ /g, ''), tightQ = q.replace(/ /g, '');
  if (tight === tightQ) return 95;
  if (name.startsWith(q)) return 80;
  if (` ${name}`.includes(` ${q}`)) return 70;
  // One or two letters are too few to look inside words or guess at spelling.
  if (tightQ.length < 3) return 0;
  if (tight.includes(tightQ)) return 55;
  const words = name.split(' ');
  const best = Math.max(likeness(name, q), ...(words.length > 1 ? words.map(w => likeness(w, q) * 0.9) : []));
  return best >= MIN_LIKENESS ? best * 50 : 0;
}

/** Titles that answer the query, best first. Equal scores keep the order they came in. */
export function searchTitles<Title extends Searchable>(titles: Iterable<Title>, query: string): Match<Title>[] {
  const q = normalise(query.slice(0, MAX_QUERY));
  if (!q) return [];
  const foldedQ = foldSpelling(q);
  const out: Match<Title>[] = [];
  for (const title of titles) {
    let score = 0;
    for (const raw of [title.en, title.si, ...(title.aliases ?? [])]) {
      const name = normalise(raw);
      // A match on the letters as typed beats the same match after evening out the spelling.
      score = Math.max(score, scoreName(name, q), scoreName(foldSpelling(name), foldedQ) - 1);
    }
    if (score > 0) out.push({ title, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** The top result is certain enough to name it in both scripts ("Showing results for koombiyo and කූඹියෝ"). */
export const isSure = (m: Match<unknown>) => m.score >= 79;
