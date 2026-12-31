/*
 * What the New & coming page shows (canvas 07-26). Plain functions with no database, so the rules
 * can be tested; they become the query's WHERE and ORDER BY when titles move into the database.
 */

/** Titles still to be released, soonest first. */
export function upcoming<X extends { releaseAt: Date }>(list: X[], now: Date): X[] {
  return list.filter(x => x.releaseAt > now).sort((a, b) => a.releaseAt.getTime() - b.releaseAt.getTime());
}

/** New releases and series with weekly episodes, leaving out anything still to come. */
export function fresh<X extends { id: string; isNew?: boolean; weekly?: boolean }>(titles: X[], comingIds: string[]): X[] {
  return titles.filter(x => (x.isNew || x.weekly) && !comingIds.includes(x.id));
}
