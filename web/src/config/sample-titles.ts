/*
 * Sample titles for the title page (canvas 01-02) until titles live in the database.
 * Names, years and genres come from the HTML demo (js/data.js). Episode counts, runtimes and
 * the viewer's progress are placeholders. Development only: in production the list is empty,
 * so every title address shows "page not found".
 */
const dev = process.env.NODE_ENV !== 'production';
const poster = (id: string) => `/demo/posters/${id}.jpg`;
const banner = (id: string) => `/demo/banners/${id}.jpg`;

export type SampleGenre = 'crime' | 'drama' | 'history' | 'thriller' | 'action' | 'family' | 'romance' | 'comedy' | 'kids';
export type SampleCategory = 'cinema' | 'teledrama';

export type SampleTitle = {
  id: string; en: string; si: string; cat: SampleCategory; year?: number;
  /** Other spellings and names people search for. */
  aliases?: string[];
  genres: SampleGenre[];
  /** Film length, or the usual episode length for a series. */
  mins: number;
  /** Portrait poster, or landscape art when there is no poster. */
  art: string; tall: boolean;
  /** Episodes in each season. Absent for films. */
  seasons?: number[];
  /** New episodes come out weekly; the last two of the latest season are still to come. */
  weekly?: boolean;
  /** A new release. */
  isNew?: boolean;
  /** Where the viewer stopped. `e` only for series. */
  progress?: { s?: number; e?: number; leftMins: number };
};

const T = (t: Omit<SampleTitle, 'art' | 'tall'> & { art?: string; wide?: string }): SampleTitle => {
  const { art, wide, ...rest } = t;
  return { ...rest, art: art ?? wide ?? poster(t.id), tall: !wide || !!art };
};

const LIST: SampleTitle[] = [
  T({ id: 'koombiyo', en: 'Koombiyo', si: 'කූඹියෝ', aliases: ['kumbiyo', 'the ants', 'ants'], cat: 'teledrama', year: 2017, genres: ['crime', 'drama'], mins: 30, seasons: [10, 10, 6], weekly: true, progress: { s: 1, e: 4, leftMins: 12 } }),
  T({ id: 'wes', en: 'Wes', si: 'වෙස්', aliases: ['ves', 'wes teledrama'], cat: 'teledrama', year: 2018, genres: ['drama', 'thriller'], mins: 30, seasons: [10], progress: { s: 1, e: 8, leftMins: 15 } }),
  T({ id: 'sidu', en: 'Sidu', si: 'සිදු', aliases: ['malee 3'], cat: 'teledrama', year: 2016, genres: ['drama', 'family'], mins: 30, seasons: [12, 14], weekly: true, progress: { s: 2, e: 11, leftMins: 26 } }),
  T({ id: 'siri-sirimal', en: 'Siri Sirimal', si: 'සිරි සිරිමල්', aliases: ['sirimal'], cat: 'teledrama', year: 2007, genres: ['kids', 'family'], mins: 19, seasons: [10] }),

  T({ id: 'ayu', en: 'Ayu', si: 'ආයු', aliases: ['aayu'], cat: 'cinema', year: 2025, genres: ['drama', 'family'], mins: 120 }),
  T({ id: 'valampuri', en: 'Valampuri', si: 'වාලම්පුරි', aliases: ['walampuri'], cat: 'cinema', genres: ['drama'], mins: 120 }),
  T({ id: 'moda-tharindu', en: 'Moda Tharindu', si: 'මෝඩ තරිඳු', aliases: ['moda tharu', 'modatharindu'], cat: 'cinema', year: 2025, genres: ['comedy'], mins: 120 }),
  T({ id: 'devi-kusumasana', en: 'Devi Kusumasana', si: 'දේවි කුසුමාසන', aliases: ['kusumasana', 'kusumasana devi'], cat: 'cinema', genres: ['history', 'action'], mins: 120 }),
  T({ id: 'passport', en: 'Passport', si: 'පාස්පෝට්', aliases: ['pasport'], cat: 'cinema', year: 2024, genres: ['drama', 'romance'], mins: 120 }),
  T({ id: 'sihina-nelum-mal', en: 'Sihina Nelum Mal', si: 'සිහින නෙළුම් මල්', aliases: ['sihina nelum', 'nelum mal'], cat: 'cinema', year: 2024, genres: ['romance', 'drama'], mins: 120 }),
  T({ id: 'gini-avi-saha-gini-keli', en: 'Gini Avi Saha Gini Keli', si: 'ගිනි අවි සහ ගිනි කෙළි', aliases: ['gini avi', 'gini keli'], cat: 'cinema', year: 1998, genres: ['action', 'crime'], mins: 120 }),
  T({ id: 'maya-3d', en: 'Maya 3D', si: 'මායා', aliases: ['maya', 'maaya'], cat: 'cinema', year: 2016, genres: ['thriller'], mins: 120, wide: banner('maya-3d') }),
  T({ id: 'maariya', en: 'Maariya: The Ocean Angel', si: 'මාරියා', aliases: ['maria', 'mariya', 'ocean angel'], cat: 'cinema', year: 2025, genres: ['thriller', 'drama'], mins: 120 }),
  T({ id: 'father', en: 'Father', si: 'ෆාදර්', aliases: ['fadar'], cat: 'cinema', genres: ['action', 'drama'], mins: 120 }),
  T({ id: 'mandara', en: 'Mandara', si: 'මන්දාරා', aliases: ['mandaara'], cat: 'cinema', genres: ['drama'], mins: 120 }),
  T({ id: 'goal', en: 'Goal', si: 'ගෝල්', aliases: ['gol', 'football'], cat: 'cinema', genres: ['drama', 'family'], mins: 120 }),
  T({ id: 'ran-kevita', en: 'Ran Kevita', si: 'රන් කෙවිට', aliases: ['ran kewita'], cat: 'cinema', year: 2007, genres: ['kids', 'family'], mins: 120 }),
  T({ id: 'pravegaya', en: 'Pravegaya', si: 'ප්‍රවේගය', aliases: ['prawegaya', 'pravegeya'], cat: 'cinema', year: 2015, genres: ['action', 'thriller'], mins: 145 }),
  T({ id: 'thaala', en: 'Thaala', si: 'තාල', aliases: ['tala', 'thala'], cat: 'cinema', genres: ['drama', 'family'], mins: 120, progress: { leftMins: 22 } }),
  T({ id: 'sinhawalokanaya', en: 'Sinhawalokanaya', si: 'සිංහාවලෝකනය', aliases: ['singhawalokanaya', 'the cricket film', 'cricket'], cat: 'cinema', year: 2011, genres: ['drama'], mins: 120 }),
  T({ id: 'neera', en: 'Neera', si: 'නීරා', aliases: ['nira'], cat: 'cinema', year: 2025, genres: ['romance', 'drama'], mins: 120, progress: { leftMins: 48 } }),
  T({ id: 'the-wife', en: 'The Wife', si: 'වයිෆ්', aliases: ['wife', 'waif'], cat: 'cinema', year: 2026, isNew: true, genres: ['crime', 'drama'], mins: 120 }),
  T({ id: 'rosa-adare', en: 'Rosa Adare', si: 'රෝස ආදරේ', aliases: ['rosa adara', 'rose adare'], cat: 'cinema', year: 2025, genres: ['romance', 'drama'], mins: 120, wide: poster('rosa-adare') }),
  T({ id: 'jangi-hora', en: 'Jangi Hora', si: 'ජංගි හොරා', aliases: ['underpants thief', 'jangi'], cat: 'cinema', year: 2021, genres: ['drama'], mins: 120 }),
  T({ id: 'oic-gadafi', en: 'O.I.C Gadafi', si: 'ගඩාෆි', aliases: ['oic gadafi', 'gadafi', 'gaddafi', 'oic gaddafi'], cat: 'cinema', year: 2026, genres: ['action', 'crime'], mins: 107, wide: poster('oic-gadafi') }),
  T({ id: 'vijayaba-kollaya', en: 'Vijayaba Kollaya', si: 'විජයබා කොල්ලය', aliases: ['vijayabahu kollaya', 'wijayaba kollaya'], cat: 'cinema', year: 2019, genres: ['history', 'drama'], mins: 120, art: poster('vijayaba-kollaya') }),
  T({ id: 'gajaman', en: 'Gajaman', si: 'ගජමෑන්', aliases: ['gajaman 3d', 'gajamen'], cat: 'cinema', year: 2023, genres: ['comedy', 'kids'], mins: 120, wide: poster('gajaman'), progress: { leftMins: 70 } }),
  T({ id: 'u-turn', en: 'U Turn', si: 'යූ ටර්න්', aliases: ['uturn', 'u-turn'], cat: 'cinema', year: 2019, genres: ['thriller'], mins: 120 }),
];

export const SAMPLE_TITLES: ReadonlyMap<string, SampleTitle> = new Map(dev ? LIST.map(t => [t.id, t]) : []);

export type EpisodeState = 'watched' | 'current' | 'next' | 'upcoming' | 'open';
export type SampleEpisode = { n: number; mins: number; state: EpisodeState; leftMins?: number; share?: number };

/** A season's episodes and where each stands for this viewer. */
export function sampleEpisodes(t: SampleTitle, season: number): SampleEpisode[] {
  const count = t.seasons?.[season - 1] ?? 0;
  const latest = season === t.seasons?.length;
  const p = t.progress;
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const ep: SampleEpisode = { n, mins: t.mins, state: 'open' };
    if (t.weekly && latest && n > count - 2) ep.state = 'upcoming';
    else if (p?.s === season && p.e === n) Object.assign(ep, { state: 'current', leftMins: p.leftMins, share: 1 - p.leftMins / t.mins });
    else if (p?.s && p.e && (season < p.s || (season === p.s && n < p.e))) Object.assign(ep, { state: 'watched', share: 1 });
    else if (p?.s === season && p.e === n - 1) ep.state = 'next';
    return ep;
  });
}
