/* Shared state, helpers and catalogue rules. */

const STORE_KEY = 'nexflix.prefs.v1';
/* Only these preferences stay in the browser. Accounts, membership and progress live in the database. */
const PREF_KEYS = ['lang', 'theme', 'country', 'subLang', 'quality', 'speed', 'autoNext', 'searches', 'cookieChoice', 'bgLevel'];
const DEFAULT_BANNER = ['pravegaya', 'maya-3d', 'vijayaba-kollaya', 'the-wife'];
const DEFAULT_ROWS = ['new', 'trending', 'teledrama', 'cinema', 'dubbed', 'programme', 'soon'];
const STREAM_LIMIT = 2;
const DAY = 86400000;
const NOW = Date.now();

const store = Object.assign({
  lang: 'en', theme: 'dark', country: 'LK',
  user: null,
  sub: { status: 'none', trialUsed: false },
  payments: [], progress: {}, otherStreams: [],
  list: {}, /* My List: title id -> when it was saved */
  likes: {}, /* liked titles: title id -> when */
  autoNext: true, /* the next episode starts by itself */
  searches: [], /* the last few searches on this device, newest first */
  subLang: 'si', quality: 'auto', cookieChoice: null,
  speed: 1, /* playback speed chosen in the player */
  bgLevel: 50, /* background brightness, 0 darkest to 100 lightest; 50 is the design's own shade */
  admin: { over: {}, custom: [], banner: DEFAULT_BANNER.slice(), rows: DEFAULT_ROWS.slice(), links: [] },
}, loadStore());

function loadStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
    return Object.fromEntries(PREF_KEYS.filter(k => k in saved).map(k => [k, saved[k]]));
  } catch (e) { return {}; }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(PREF_KEYS.map(k => [k, store[k]])))); } catch (e) { /* private window: preferences last for this visit only */ }
  if (typeof queueProgressSync === 'function') queueProgressSync();
}

const ACTIONS = {}, FORMS = {}, CHANGES = {}, INPUTS = {};
ACTIONS.reload = () => location.reload();
let CLEAN = [];

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = (en, si) => (store.lang === 'si' ? si : en);
const go = hash => { location.hash = hash; };

const ICON_PATHS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 4h4v16H7zM14 4h4v16h-4z" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  eyeOff: '<path d="M3 3l18 18M10.7 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.4 17.4 0 0 1-3.1 4M6.6 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7c1.6 0 3.1-.4 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  share: '<circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="6" r="2.6"/><circle cx="18" cy="18" r="2.6"/><path d="m8.4 10.8 7.2-3.6M8.4 13.2l7.2 3.6"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v14M16 5v14M3 9.5h5M3 14.5h5M16 9.5h5M16 14.5h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3.5 22 20H2z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  home: '<path d="m3 11 9-7 9 7v9h-6v-6H9v6H3z"/>',
  flame: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.5-6.5C10 9 11 10 11 11c1-2 1-5 1-8z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4.5-7 8-7s7 2 8 7"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
  ticket: '<path d="M3 8a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2.5a1.5 1.5 0 0 0 0 3V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2.5a1.5 1.5 0 0 0 0-3zM14 7v10" />',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M2.5 19h19"/>',
  back10: '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5"/>',
  fwd10: '<path d="M20 12a8 8 0 1 1-2.6-5.9L20 8.5"/><path d="M20 4v4.5h-4.5"/>',
  volume: '<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5z"/><path d="M16.5 9a4.2 4.2 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5z"/><path d="m16.5 9.5 5 5M21.5 9.5l-5 5"/>',
  subs: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6.5 11h5M13.5 11h4M6.5 15h3M11.5 15h6"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  next: '<path d="M5 4.5v15l10-7.5z" fill="currentColor" stroke="none"/><path d="M18.5 5v14"/>',
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.3 1.3"/><path d="M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
  upload: '<path d="M12 16V5M7 9.5 12 4.5l5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  dollar: '<circle cx="12" cy="12" r="9"/><path d="M15 9c-.5-1.2-1.7-1.8-3-1.8-1.8 0-3 .9-3 2.3 0 3.3 6 1.7 6 5 0 1.4-1.2 2.3-3 2.3-1.4 0-2.6-.7-3-1.9M12 5.5v13"/>',
  facebook: '<path d="M14.5 8H17V4.5h-2.5C12 4.5 10.5 6 10.5 8.5V11H8v3.5h2.5V20H14v-5.5h2.5l.5-3.5h-3V8.5c0-.3.2-.5.5-.5z"/>',
  youtube: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="m10.5 9.5 4 2.5-4 2.5z" fill="currentColor"/>',
  instagram: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="3.5"/><path d="M17 7h.01"/>',
};
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;

/* Catalogue */
TITLES.forEach(ti => {
  ti.licenceEnd = NOW + ti.licenceEndDays * DAY;
  if (ti.releaseDays != null) ti.releaseAt = NOW + ti.releaseDays * DAY;
});
function merged(ti) { return Object.assign({}, ti, store.admin.over[ti.id] || {}); }
function allTitles() { return TITLES.concat(store.admin.custom).map(merged); }
function getTitle(id) { return allTitles().find(x => x.id === id) || null; }
const inCountry = (ti, c = store.country) => ti.countries.includes('*') || ti.countries.includes(c);
const licensed = ti => !ti.licenceEnd || ti.licenceEnd > Date.now();
const isReleased = ti => ti.status === 'published' || (ti.status === 'scheduled' && ti.releaseAt && ti.releaseAt <= Date.now());
const isVisible = ti => isReleased(ti) && licensed(ti) && inCountry(ti);
const isUpcoming = ti => ti.status === 'scheduled' && ti.releaseAt > Date.now() && licensed(ti) && inCountry(ti);
const visibleTitles = () => allTitles().filter(isVisible);
const upcomingTitles = () => allTitles().filter(isUpcoming).sort((a, b) => a.releaseAt - b.releaseAt);

const nm = ti => (store.lang === 'si' ? ti.si || ti.en : ti.en);
const altNm = ti => (store.lang === 'si' ? ti.en : ti.si || '');
const synOf = ti => (store.lang === 'si' ? ti.synSi || ti.syn : ti.syn);
const catName = key => (CATEGORIES[key] ? CATEGORIES[key][store.lang === 'si' ? 'si' : 'en'] : key);
const genreName = g => (GENRES[g] ? GENRES[g][store.lang === 'si' ? 1 : 0] : g);
const countryName = c => (store.lang === 'si' ? COUNTRIES[c].siName : COUNTRIES[c].name);
const isSeries = ti => !!(ti.seasons && ti.seasons.length);

/* Portrait artwork only goes in portrait slots and landscape artwork in landscape slots.
   The art-tall / art-wide class lets the CSS give the surrounding slot the matching shape. */
const isTallOnly = ti => !!ti.poster && !ti.wide;
const isWideOnly = ti => !!ti.wide && !ti.poster;
function art(ti, size = 'sm', frame = 'wide') {
  if (ti.poster || ti.wide) {
    const useTall = frame === 'tall' ? !!ti.poster : !ti.wide;
    const banner = !useTall && ti.bannerPos ? ` art-banner" style="object-position:${ti.bannerPos}` : '';
    return `<img class="art ${useTall ? 'art-tall' : 'art-wide'}${banner}" src="${useTall ? ti.poster : ti.wide}" alt="" loading="${size === 'lg' ? 'eager' : 'lazy'}" decoding="async">`;
  }
  return '<div class="art art-blank" aria-hidden="true"></div>';
}

/* Trailers: the title's image shows first, then the video fades in over it.
   They start muted because browsers block autoplay with sound. */
let trailerMuted = true;
const trailersAllowed = () => !matchMedia('(prefers-reduced-motion: reduce)').matches && !(navigator.connection && navigator.connection.saveData);
function stopVideo(v) { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }
/* Runs `fn` once the opening screen has gone (js/loader.js), or at once when it already has. Videos wait
   for this, so they never compete with the page's own files while the app is opening. */
function whenOpened(fn) {
  if (!document.documentElement.classList.contains('nx-loading')) { fn(); return; }
  window.addEventListener('nx-opened', fn, { once: true });
}
function playTrailer(host, ti, { delay = 3000, loop = false, sound = false, onEnd = null } = {}) {
  const none = { stop() {}, pause() {}, resume() {}, running: () => false };
  if (!ti.trailer || !trailersAllowed()) return none;
  let v = null, started = false, held = false, stopped = false, timer = 0;
  const shell = host.closest('.hero-slide, .m-hero');
  /* Fades back to the image, so a trailer's dark last frame never stays on screen. */
  const fadeOut = () => { if (v) v.classList.remove('on'); if (shell) shell.classList.remove('trailer-playing'); };
  const finish = () => { started = false; fadeOut(); if (onEnd) onEnd(); };
  /* The wait before the video is counted from when the opening screen has gone. */
  whenOpened(() => { if (!stopped) timer = setTimeout(() => {
    if (!host.isConnected) return;
    v = document.createElement('video');
    v.className = 'trailer-video';
    v.muted = !sound || trailerMuted;
    v.playsInline = true;
    v.loop = loop;
    v.preload = 'auto';
    v.src = ti.trailer;
    v.setAttribute('aria-hidden', 'true');
    if (sound) v.dataset.sound = '';
    /* Each handler checks v because events can still arrive just after stop() removes the video. */
    v.addEventListener('playing', () => { if (!v) return; started = true; v.classList.add('on'); if (shell) shell.classList.add('trailer-playing'); });
    v.addEventListener('timeupdate', () => { if (v && !loop && v.duration - v.currentTime < 1) fadeOut(); });
    v.addEventListener('ended', finish);
    v.addEventListener('error', () => { if (!v) return; v.remove(); v = null; finish(); });
    const arts = host.querySelectorAll(':scope > .art');
    arts[arts.length - 1].after(v);
    if (!held) v.play().catch(() => {});
  }, delay); });
  return {
    stop() { stopped = true; clearTimeout(timer); if (v) stopVideo(v); v = null; started = false; if (shell) shell.classList.remove('trailer-playing'); },
    pause() { held = true; if (v) v.pause(); },
    resume() { held = false; if (v && v.paused && !v.ended) v.play().catch(() => {}); },
    running: () => started && !!v && !v.paused,
  };
}
function trailerSoundBtn(ti) {
  if (!ti.trailer) return '';
  return `<button type="button" class="icon-btn trailer-sound" data-act="trailerSound" aria-label="${esc(trailerMuted ? L('Turn sound on', 'ශබ්දය සක්‍රිය කරන්න') : L('Turn sound off', 'ශබ්දය අක්‍රිය කරන්න'))}">${icon(trailerMuted ? 'mute' : 'volume')}</button>`;
}
ACTIONS.trailerSound = () => {
  trailerMuted = !trailerMuted;
  $$('.trailer-video[data-sound]').forEach(v => { v.muted = trailerMuted; });
  $$('.trailer-sound').forEach(b => {
    b.innerHTML = icon(trailerMuted ? 'mute' : 'volume');
    b.setAttribute('aria-label', trailerMuted ? L('Turn sound on', 'ශබ්දය සක්‍රිය කරන්න') : L('Turn sound off', 'ශබ්දය අක්‍රිය කරන්න'));
  });
};

/* Resting the mouse on a card with a trailer plays it silently on the card. */
let cardTrailer = null, cardEl = null;
function stopCardTrailer() { if (cardTrailer) cardTrailer.stop(); cardTrailer = null; cardEl = null; }
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  const card = e.target.closest ? e.target.closest('[data-card]') : null;
  if (card === cardEl) return;
  stopCardTrailer();
  const ti = card && getTitle(card.dataset.card);
  if (ti && ti.trailer) { cardEl = card; cardTrailer = playTrailer(card, ti, { delay: 700, loop: true }); }
});
document.documentElement.addEventListener('mouseleave', stopCardTrailer);
document.addEventListener('click', e => { if (e.target.closest('[data-card]')) stopCardTrailer(); });

/* Episodes. Weekly series hold their last two episodes back as scheduled releases. */
const EP_SYN = [
  ['A visitor from the past changes the plan for everyone.', 'අතීතයෙන් ආ අමුත්තෙක් සැමගේ සැලසුම් වෙනස් කරනවා.'],
  ['A promise is tested when the money runs out.', 'මුදල් අවසන් වන විට පොරොන්දුවක් පරීක්ෂාවට ලක් වෙනවා.'],
  ['Old letters are found, and the family takes sides.', 'පැරණි ලියුම් හමු වී පවුල දෙකට බෙදෙනවා.'],
  ['The truth comes out at the worst possible moment.', 'නරකම මොහොතේ ඇත්ත එළියට එනවා.'],
  ['A long journey home ends somewhere unexpected.', 'දිගු ගමනක් බලාපොරොත්තු නොවූ තැනක අවසන් වෙනවා.'],
];
function nextFriday(offsetWeeks = 0) {
  const d = new Date();
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7) + offsetWeeks * 7);
  d.setHours(20, 0, 0, 0);
  return d.getTime();
}
function episodes(ti, season) {
  const count = (ti.seasons || [])[season - 1] || 0;
  const lastSeason = ti.seasons && season === ti.seasons.length;
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    let releaseAt = null;
    if (ti.weekly && lastSeason && n > count - 2) releaseAt = nextFriday(n - (count - 1));
    return { n, season, syn: EP_SYN[(n + season * 2) % EP_SYN.length], mins: ti.mins + ((n * 3) % 5) - 2, releaseAt };
  });
}
function nextEpisode(ti, s, e) {
  if (!isSeries(ti)) return null;
  const list = episodes(ti, s);
  const cand = list[e];
  if (cand && !cand.releaseAt) return { s, e: e + 1 };
  if (!cand && ti.seasons[s]) return { s: s + 1, e: 1 };
  return null;
}

/* Membership */
function hasAccess() {
  const s = store.sub;
  if (!store.user) return false;
  return ['trial', 'active', 'cancelled'].includes(s.status) && s.periodEnd > Date.now();
}
const locale = () => (store.lang === 'si' ? 'si-LK' : 'en-GB');
function fmtDate(ms, opts) { return new Intl.DateTimeFormat(locale(), opts || { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ms)); }
function money(amount, currency) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount).replace(/ /, ' ');
}
const priceNow = () => { const c = COUNTRIES[store.country]; return money(c.amount, c.currency); };

function playHref(ti) {
  const p = store.progress[ti.id];
  if (p && !p.done) return `#/watch/${ti.id}/${p.s}/${p.e}`;
  return `#/watch/${ti.id}/1/1`;
}
const playLabel = ti => { const p = store.progress[ti.id]; return p && !p.done ? t('resume') : t('play'); };

function continueList() {
  return Object.keys(store.progress).map(id => ({ ti: getTitle(id), p: store.progress[id] }))
    .filter(x => x.ti && x.ti.poster && !x.p.done && isVisible(x.ti)).sort((a, b) => b.p.ts - a.p.ts);
}

/* My List: the titles the member saved, newest first. */
function myListTitles() {
  return Object.keys(store.list).sort((a, b) => store.list[b] - store.list[a]).map(getTitle).filter(x => x && (isVisible(x) || isUpcoming(x)));
}
const listBtnInner = on => `${icon(on ? 'check' : 'plus')}${esc(on ? L('In My List', 'මගේ ලැයිස්තුවේ ඇත') : L('My List', 'මගේ ලැයිස්තුව'))}`;
ACTIONS.toggleList = async el => {
  const id = el.dataset.id, on = !store.list[id];
  const show = v => { if (v) store.list[id] = Date.now(); else delete store.list[id]; if (el.isConnected) { el.innerHTML = listBtnInner(v); el.setAttribute('aria-pressed', v); } };
  show(on);
  try { await api('mylist', { title_id: id, on }); }
  catch (e) { show(!on); toast(L('Could not save. Please try again.', 'සුරැකීමට නොහැකි විය. නැවත උත්සාහ කරන්න.')); return; }
  toast(on ? L('Added to My List', 'මගේ ලැයිස්තුවට එක් කළා') : L('Removed from My List', 'මගේ ලැයිස්තුවෙන් ඉවත් කළා'));
};

/* Likes: a heart on a film's page, empty until tapped, then filled. Remembered with the account. */
const likeLabel = on => (on ? L('Liked. Tap to take the like back', 'කැමති කළා. ඉවත් කිරීමට තට්ටු කරන්න') : L('Like', 'කැමතියි'));
const likeBtn = (id, on) => `<button class="btn btn-ghost btn-lg like-btn" data-act="toggleLike" data-id="${id}" aria-pressed="${!!on}" aria-label="${esc(likeLabel(on))}" title="${esc(likeLabel(on))}">${icon('heart', 'heart')}</button>`;
ACTIONS.toggleLike = async el => {
  const id = el.dataset.id, on = !store.likes[id];
  const show = v => { if (v) store.likes[id] = Date.now(); else delete store.likes[id]; if (el.isConnected) { el.setAttribute('aria-pressed', v); el.setAttribute('aria-label', likeLabel(v)); el.title = likeLabel(v); } };
  show(on);
  try { await api('like', { title_id: id, on }); }
  catch (e) { show(!on); toast(L('Could not save. Please try again.', 'සුරැකීමට නොහැකි විය. නැවත උත්සාහ කරන්න.')); }
};

/* Shared card markup */
/* The age-rating box. "NR" (not rated) says nothing to a viewer, so it is left out until a title has a real rating. */
const ratingBadge = ti => (ti.rating && ti.rating !== 'NR' ? `<span class="rating">${esc(ti.rating)}</span>` : '');

/* A password box with a button that shows what was typed. */
const pwLabel = shown => (shown ? L('Hide password', 'මුරපදය සඟවන්න') : L('Show password', 'මුරපදය පෙන්වන්න'));
const pwInput = (name, attrs) => `<span class="pw-wrap"><input class="input" name="${name}" type="password" ${attrs}><button type="button" class="pw-eye" data-act="togglePw" aria-pressed="false" aria-label="${esc(pwLabel(false))}">${icon('eye')}</button></span>`;
ACTIONS.togglePw = el => {
  const box = $('input', el.parentElement), show = box.type === 'password';
  box.type = show ? 'text' : 'password';
  el.setAttribute('aria-pressed', show); el.setAttribute('aria-label', pwLabel(show)); el.innerHTML = icon(show ? 'eyeOff' : 'eye');
};

/* opts.tall: a row where every card is poster-shaped; a title with only a wide picture is cropped to fit and gets its name written on it.
   opts.drop ('list' or 'progress'): a small cross that takes the card off that row. */
function cardHTML(ti, opts = {}) {
  const p = opts.progress;
  const crop = !!opts.tall && !ti.poster && !!ti.wide;
  /* Posters already carry their name, so they get no overlay. Time left moves to a small tag. */
  const isPoster = !!(ti.poster || ti.wide) && !crop;
  /* The label on a poster is short, so it stays on one line in Sinhala too. It is in two pieces: when the
     phone is set to large text the second piece drops to a new line, instead of the words being cut. */
  const mins = p ? Math.max(1, Math.round((p.dur - p.pos) / 60)) : 0;
  const epPart = p && isSeries(ti) ? `S${p.s}:E${p.e} ·` : '', timePart = p ? L(`${mins} min left`, `තව මිනි. ${mins}`) : '';
  const left = [epPart, timePart].filter(Boolean).join(' ');
  const tagInner = opts.tag ? esc(opts.tag) : isPoster && p ? `${epPart ? `<span>${esc(epPart)}</span>` : ''}<span>${esc(timePart)}</span>` : '';
  const tag = tagInner ? `<span class="card-tag ${opts.tagClass || ''}">${tagInner}</span>` : '';
  const pct = p ? Math.min(100, (p.pos / p.dur) * 100) : 0;
  const overlay = isPoster ? '' : `<span class="card-shade"></span>`;
  const text = isPoster ? '' : `<span class="card-text"><span class="art-title font-${ti.font || 'display'}" style="display:block">${esc(nm(ti))}</span>
    ${p ? `<span class="card-sub">${left}</span>` : ''}</span>`;
  const drop = opts.drop ? `<button class="card-x" data-act="dropCard" data-kind="${opts.drop}" data-id="${ti.id}" aria-label="${esc(opts.drop === 'list' ? L(`Remove ${nm(ti)} from My List`, `${nm(ti)} මගේ ලැයිස්තුවෙන් ඉවත් කරන්න`) : L(`Remove ${nm(ti)} from Continue watching`, `${nm(ti)} දිගටම නරඹන ලැයිස්තුවෙන් ඉවත් කරන්න`))}">${icon('x')}</button>` : '';
  return `<a class="card ${p ? 'has-progress' : ''}${crop ? ' card-crop' : ''}" href="#/title/${ti.id}" data-card="${ti.id}" aria-label="${esc(nm(ti))}">
    ${art(ti, 'sm', 'tall')}${overlay}${tag}
    ${text}
    ${p ? `<span class="progress"><i style="width:${pct}%"></i></span>` : ''}</a>${drop}`;
}

/* Lays a list out as a portrait grid followed by a landscape grid, never mixed. */
function shapeGrids(list, cell, cls = '') {
  const grid = (items, shape) => (items.length ? `<div class="grid ${shape} ${cls}">${items.map(cell).join('')}</div>` : '');
  return grid(list.filter(x => x.poster), 'grid-tall') + grid(list.filter(x => !x.poster), '');
}

/* Toast and modal */
let toastTimer;
/* `act` ({ label, fn }) adds one button to the message, such as Undo. Such a message stays longer. */
let toastAct = null;
function toast(msg, act) {
  const el = $('#toast');
  toastAct = act && act.fn ? act.fn : null;
  if (toastAct) el.innerHTML = `<span>${esc(msg)}</span><button type="button" data-act="toastAct">${esc(act.label)}</button>`;
  else el.textContent = msg;
  el.classList.toggle('has-act', !!toastAct);
  el.hidden = false; el.classList.remove('out');
  clearTimeout(toastTimer);
  /* It sinks away over a moment, then is taken off the page. */
  toastTimer = setTimeout(() => { el.classList.add('out'); toastTimer = setTimeout(() => { el.hidden = true; el.classList.remove('out'); toastAct = null; }, 220); }, toastAct ? 6000 : 2800);
}
ACTIONS.toastAct = () => {
  const fn = toastAct; toastAct = null;
  clearTimeout(toastTimer);
  const el = $('#toast'); el.hidden = true; el.classList.remove('out');
  if (fn) fn();
};
const calmMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
let modalReturnFocus = null, modalOnClose = null;
function openModal(html, { size = '', label = '', onClose = null } = {}) {
  closeModal(true);
  modalReturnFocus = document.activeElement;
  modalOnClose = onClose;
  $('#modal-root').innerHTML = `<div class="modal-back" data-modal-back><div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(label)}">
    <button class="icon-btn modal-x" data-act="closeModal" aria-label="${esc(t('close'))}">${icon('x')}</button>${html}</div></div>`;
  document.body.style.overflow = 'hidden';
  const f = $('.modal-x'); if (f) f.focus();
}
function closeModal(silent) {
  const old = $('#modal-root').firstElementChild, had = !!old;
  $$('#modal-root video').forEach(stopVideo);
  /* The pop-up is closed for the page at once. What the person sees is the same box, moved out of the
     way of everything else, fading for a moment (css: .modal-back.leaving). */
  if (old && !silent && !calmMotion()) {
    const top = old.scrollTop;
    old.classList.add('leaving'); old.inert = true; old.removeAttribute('data-modal-back'); old.setAttribute('aria-hidden', 'true');
    document.body.appendChild(old);
    old.scrollTop = top;
    setTimeout(() => old.remove(), 200);
  }
  $('#modal-root').innerHTML = '';
  document.body.style.overflow = '';
  if (had && !silent) {
    const cb = modalOnClose; modalOnClose = null;
    if (cb) cb();
    if (modalReturnFocus && modalReturnFocus.isConnected) modalReturnFocus.focus();
  }
}
ACTIONS.closeModal = () => closeModal();

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (err) { /* the link stays visible to copy by hand */ }
    ta.remove();
  }
  toast(L('Link copied', 'සබැඳිය පිටපත් විය'));
}
ACTIONS.copy = el => copyText(el.dataset.text);

/* Theme and language */
/* Background brightness (Account, Settings). The page colours of the theme all move together: towards
   black below 50, towards white above it. In the dark theme the words get lighter along with a lighter
   background, and each range stops where words would become hard to read (checked in the app's tests). */
const BG_BASE = {
  dark: { '--bg': '#2C3E3B', '--bg-2': '#334844', '--surface': '#39514D', '--surface-2': '#425D58' },
  light: { '--bg': '#E6EFEC', '--bg-2': '#D7E4E0', '--surface': '#F4F9F7', '--surface-2': '#CFDEDA' },
};
const BG_REACH = { dark: { black: 0.62, white: 0.14 }, light: { black: 0.1, white: 0.8 } };
const BG_INK = { '--text': '#EDD9C1', '--muted': '#DACBB8' }; /* dark theme words, lightened by up to 60% */
function mixHex(hex, towards, amount) {
  return '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (towards - v) * amount).toString(16).padStart(2, '0'); }).join('');
}
/* Sets the page colours for the chosen brightness and answers the page's background colour. */
function applyBackground() {
  const root = document.documentElement, base = BG_BASE[store.theme] || BG_BASE.dark, reach = BG_REACH[store.theme] || BG_REACH.dark;
  const level = Math.max(0, Math.min(100, Number(store.bgLevel)));
  const names = Object.keys(base).concat(Object.keys(BG_INK), '--bg-rgb');
  if (!(level >= 0) || level === 50) { names.forEach(n => root.style.removeProperty(n)); return base['--bg']; }
  const towards = level < 50 ? 0 : 255, amount = (Math.abs(level - 50) / 50) * (level < 50 ? reach.black : reach.white);
  Object.keys(base).forEach(n => root.style.setProperty(n, mixHex(base[n], towards, amount)));
  const bg = mixHex(base['--bg'], towards, amount);
  root.style.setProperty('--bg-rgb', [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16)).join(', '));
  Object.keys(BG_INK).forEach(n => {
    if (store.theme === 'dark' && level > 50) root.style.setProperty(n, mixHex(BG_INK[n], 255, ((level - 50) / 50) * 0.6));
    else root.style.removeProperty(n);
  });
  return bg;
}
function applyPrefs() {
  document.documentElement.dataset.theme = store.theme;
  document.documentElement.lang = store.lang;
  const bg = applyBackground();
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = bg;
  /* The phone app colours the bars around the page to match (MainActivity.Bridge). While the opening
     screen is up the bars keep its colour; they change as it fades (see the nx-opened listener below). */
  if (window.NexflixApp && !document.documentElement.classList.contains('nx-loading')) {
    try { window.NexflixApp.bars(bg, store.theme === 'light'); } catch (e) { /* the page still works */ }
  }
}
/* For a moment every colour on the page eases to its new value instead of snapping (css: .theme-shift). */
let themeShiftTimer = 0;
function easeTheme() {
  if (calmMotion()) return;
  document.documentElement.classList.add('theme-shift');
  clearTimeout(themeShiftTimer);
  themeShiftTimer = setTimeout(() => document.documentElement.classList.remove('theme-shift'), 420);
}
ACTIONS.toggleTheme = () => { easeTheme(); store.theme = store.theme === 'dark' ? 'light' : 'dark'; save(); applyPrefs(); renderChrome(true); };
ACTIONS.toggleLang = () => { store.lang = store.lang === 'si' ? 'en' : 'si'; save(); applyPrefs(); route(true); };
CHANGES.setLang = el => { store.lang = el.value; save(); applyPrefs(); route(true); };
CHANGES.setTheme = el => { easeTheme(); store.theme = el.value; save(); applyPrefs(); renderChrome(true); };
/* The slider changes the page while it is being dragged, so the person sees what they are choosing. */
INPUTS.bgLevel = el => { store.bgLevel = Number(el.value); save(); applyPrefs(); };
ACTIONS.bgReset = () => { store.bgLevel = 50; save(); applyPrefs(); const el = $('[data-input="bgLevel"]'); if (el) el.value = 50; };
CHANGES.setCountry = el => {
  store.country = el.value; save();
  if (store.user) api('profile', { country: el.value }).catch(() => {}); toast(L(`Now viewing as ${COUNTRIES[el.value].name}`, `දැන් ${COUNTRIES[el.value].siName} ලෙස`)); route(true); };

/* Navigation, footer, cookie banner */
const logoHTML = () => `<span class="logo-mark" aria-hidden="true"></span><span class="logo-word">NEXFLIX</span><span class="sr">Nexflix</span>`;
const NAV = () => [
  ['#/', t('home'), 'home'],
  ['#/browse/cinema', catName('cinema'), 'film'],
  ['#/browse/teledrama', catName('teledrama'), 'tv'],
  ...['dubbed', 'programme'].filter(c => allTitles().some(x => x.cat === c && (isVisible(x) || isUpcoming(x)))).map(c => [`#/browse/${c}`, catName(c)]),
  ['#/new', t('newTrending'), 'flame'],
];
let navKey = null;
function renderChrome(force) {
  const hash = location.hash || '#/';
  const bare = /^#\/(watch|admin)/.test(hash);
  document.body.classList.toggle('has-tabs', !!store.user && !bare);
  if (bare) { $('#nav').innerHTML = ''; $('#footer').innerHTML = ''; navKey = null; return; }
  const key = [store.user && store.user.email, store.user && store.user.role, store.lang, store.theme, store.country, /^#\/(login|signup|reset|new-password)/.test(hash)].join('|');
  if (force || key !== navKey) {
    navKey = key;
    $('#nav').innerHTML = navHTML();
    $('#footer').innerHTML = footerHTML();
  }
  const base = hash.split('?')[0];
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.getAttribute('href') === base));
  onScroll();
}
function navHTML() {
  const u = store.user;
  const langBtn = `<button class="lang-btn" data-act="toggleLang" aria-label="${esc(t('language'))}: ${store.lang === 'si' ? 'English' : 'සිංහල'}"><span class="${store.lang === 'si' ? 'on' : ''}">සිං</span><i>|</i><span class="${store.lang === 'en' ? 'on' : ''}">EN</span></button>`;
  const theme = `<button class="nav-icon" data-act="toggleTheme" aria-label="${esc(store.theme === 'dark' ? t('themeLight') : t('themeDark'))}">${icon(store.theme === 'dark' ? 'sun' : 'moon')}</button>`;
  if (!u) {
    const onAuth = /^#\/(login|signup|reset|new-password)/.test(location.hash);
    return `<nav class="nav nav-out" aria-label="Main"><a class="brand" href="#/welcome">${logoHTML()}</a>
      <div class="nav-right">${langBtn}${onAuth ? '' : `<a class="btn btn-quiet btn-sm" href="#/login">${t('signIn')}</a>`}</div></nav>`;
  }
  const q = (location.hash.split('?q=')[1] || '');
  return `<nav class="nav" aria-label="Main"><a class="brand" href="#/">${logoHTML()}</a>
    <div class="nav-links">${NAV().map(n => `<a data-nav href="${n[0]}">${esc(n[1])}</a>`).join('')}</div>
    <div class="nav-right">
      <label class="search-box ${q ? 'open' : ''}" aria-label="${esc(t('search'))}">${icon('search')}<input id="search-input" type="search" value="${esc(decodeURIComponent(q))}" placeholder="${esc(t('searchPh'))}" aria-label="${esc(t('search'))}"></label>
      ${langBtn}${theme}
      <div class="menu"><button class="avatar" data-act="toggleMenu" aria-haspopup="true" aria-label="${esc(t('account'))}">${esc(u.name.charAt(0).toUpperCase())}</button>
        <div class="menu-pop" id="user-menu" hidden>
          <div class="menu-who"><b>${esc(u.name)}</b>${esc(u.email)}</div>
          <a href="#/account">${icon('user')}${t('account')}</a>
          <a href="#/account?tab=language">${icon('sliders')}${esc(L('Settings', 'සැකසුම්'))}</a>
          ${u.role === 'admin' ? `<a href="#/admin/dashboard">${icon('grid')}${t('adminPanel')}</a>` : ''}
          <button data-act="signOut">${icon('back')}${t('signOut')}</button>
        </div></div>
    </div></nav>
    <nav class="mobile-tabs" aria-label="Sections">
      <a data-nav href="#/">${icon('home')}${esc(t('home'))}</a>
      <a data-nav href="#/browse/teledrama">${icon('tv')}${esc(catName('teledrama'))}</a>
      <a data-nav href="#/browse/cinema">${icon('film')}${esc(catName('cinema'))}</a>
      <a data-nav href="#/new">${icon('flame')}${esc(L('New', 'අලුත්'))}</a>
      <a data-nav href="#/account">${icon('user')}${esc(t('account'))}</a>
    </nav>`;
}
function footerHTML() {
  const links = [['about', 'ftAbout'], ['help', 'ftHelp'], ['contact', 'ftContact'], ['terms', 'ftTerms'], ['privacy', 'ftPrivacy'], ['cookies', 'ftCookies'], ['refunds', 'ftRefund'], ['copyright', 'ftCopyright'], ['ratings', 'ftRatings']];
  /* The app has no website footer: the same pages are under Account, Help & policies.
     Before signing in, a short one keeps help and the terms within reach. */
  if (ON_DEVICE) return store.user ? '' : `<div class="site-footer app-footer">
    <div class="footer-links">${['help', 'terms', 'privacy'].map(k => links.find(l => l[0] === k)).map(l => `<a href="#/info/${l[0]}">${esc(t(l[1]))}</a>`).join('')}</div>
    <p class="footer-small">${esc(t('ftDemoApp'))}</p></div>`;
  const methods = COUNTRIES[store.country].methods;
  return `<div class="site-footer">
    <div class="footer-top"><a class="brand" href="#/">${logoHTML()}</a>
      <div class="footer-socials">${['facebook', 'instagram', 'youtube'].map(s => `<a href="#/info/about" aria-label="${s}">${icon(s)}</a>`).join('')}</div></div>
    <div class="footer-prefs">
      <label>${icon('globe')}<span class="sr">${t('language')}</span><select class="input" data-change="setLang"><option value="en" ${store.lang === 'en' ? 'selected' : ''}>English</option><option value="si" ${store.lang === 'si' ? 'selected' : ''}>සිංහල</option></select></label>
      <label>${t('demoCountry')} <select class="input" data-change="setCountry">${Object.keys(COUNTRIES).map(c => `<option value="${c}" ${store.country === c ? 'selected' : ''}>${esc(countryName(c))}</option>`).join('')}</select></label>
    </div>
    <div class="footer-links">${links.map(l => `<a href="#/info/${l[0]}">${esc(t(l[1]))}</a>`).join('')}</div>
    <div class="pay-marks" aria-label="Payment methods">${methods.map(m => `<span>${esc(t({ card: 'payCard', voucher: 'payVoucher', dialog: 'payDialog' }[m]))}</span>`).join('')}</div>
    <p class="footer-small">© ${new Date().getFullYear()} Nexflix. ${esc(t('ftLegal'))}<br>${esc(t('ftSupport'))}<br>${esc(t(ON_DEVICE ? 'ftDemoApp' : 'ftDemo'))}</p>
  </div>`;
}
function renderCookie() {
  const needs = COUNTRIES[store.country].cookies && !store.cookieChoice && !ON_DEVICE; /* the app keeps no cookies */
  $('#cookie-root').innerHTML = needs ? `<div class="cookie" role="dialog" aria-label="Cookies"><span>${esc(t('cookieMsg'))}</span><span class="acts">
    <button class="btn btn-ghost btn-sm" data-act="cookie" data-v="essential">${esc(t('cookieReject'))}</button>
    <button class="btn btn-primary btn-sm" data-act="cookie" data-v="all">${esc(t('cookieAccept'))}</button></span></div>` : '';
}
ACTIONS.cookie = el => { store.cookieChoice = el.dataset.v; save(); renderCookie(); };
ACTIONS.toggleMenu = () => { const m = $('#user-menu'); if (m) m.hidden = !m.hidden; };
/* Sign out asks first: one stray tap should not do it. */
ACTIONS.signOut = () => {
  const menu = $('#user-menu'); if (menu) menu.hidden = true;
  const label = t('signOut');
  openModal(`<div class="modal-pad"><h2>${esc(label)}?</h2>
    <p class="muted">${esc(ON_DEVICE ? L('Your account stays on this phone. To come back, sign in with your email and password.', 'ඔබගේ ගිණුම මෙම දුරකථනයේ පවතී. නැවත පැමිණීමට ඔබගේ ඊමේල් ලිපිනය සහ මුරපදය යොදා පුරනය වන්න.') : L('To come back, sign in with your email and password.', 'නැවත පැමිණීමට ඔබගේ ඊමේල් ලිපිනය සහ මුරපදය යොදා පුරනය වන්න.'))}</p>
    <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="closeModal">${esc(L('Stay signed in', 'පුරනය වී සිටින්න'))}</button><button type="button" class="btn btn-primary" data-act="signOutNow">${esc(label)}</button></div></div>`, { size: 'sm', label });
};
ACTIONS.signOutNow = async () => {
  closeModal();
  await syncProgress();
  try { await api('logout', {}); } catch (e) { /* signed out on this page anyway */ }
  clearAccount();
  go('#/welcome');
};
function onScroll() { const n = $('.nav'); if (n) n.classList.toggle('solid', window.scrollY > 40 || !/^#?\/?$/.test(location.hash.replace('#/', '')) && !/welcome|^#\/(login|signup|reset|new-password)/.test(location.hash) && !/^#\/browse/.test(location.hash)); }

/* Event delegation */
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (a && ACTIONS[a.dataset.act]) { e.preventDefault(); ACTIONS[a.dataset.act](a, e); }
  else {
    /* Pages that take the place of the one before, so Back does not walk through them again:
       the app's bottom menu, and moving from one video to another inside the player. */
    const link = e.target.closest('a[href^="#/"]');
    const to = link && link.getAttribute('href');
    if (link && ((ON_DEVICE && link.closest('.mobile-tabs')) || (/^#\/watch\//.test(to) && /^#\/watch\//.test(location.hash)))) {
      e.preventDefault();
      if (to === (location.hash || '#/')) window.scrollTo({ top: 0, behavior: 'smooth' });
      else swap(to);
    }
  }
  if (e.target.matches('[data-modal-back]')) closeModal();
  const m = $('#user-menu');
  if (m && !m.hidden && !e.target.closest('.menu')) m.hidden = true;
  if (m && !m.hidden && e.target.closest('.menu-pop a')) m.hidden = true;
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]');
  if (f && FORMS[f.dataset.form]) { e.preventDefault(); FORMS[f.dataset.form](f, e); }
});
/* A form with something missing or wrong says so in its own words, in the page's language, above its
   button. The browser's own pop-up note is in English only, and the phone app does not show it at all,
   which left the button looking dead. */
function fieldProblem(el) {
  const v = el.validity, kind = el.type === 'email' ? 'email' : el.type === 'password' ? 'password' : el.type === 'radio' ? 'radio' : el.name;
  if (v.valueMissing) {
    return ({
      email: L('Enter your email address.', 'ඔබගේ විද්‍යුත් තැපැල් ලිපිනය ඇතුළත් කරන්න.'),
      password: L('Enter your password.', 'ඔබගේ මුරපදය ඇතුළත් කරන්න.'),
      name: L('Enter your name.', 'ඔබගේ නම ඇතුළත් කරන්න.'),
      code: L('Enter your voucher code.', 'ඔබගේ වවුචර් කේතය ඇතුළත් කරන්න.'),
      phone: L('Enter your Dialog mobile number.', 'ඔබගේ ඩයලොග් දුරකථන අංකය ඇතුළත් කරන්න.'),
      otp: L('Enter the 6-digit code.', 'ඉලක්කම් 6ක කේතය ඇතුළත් කරන්න.'),
      radio: L('Choose one of the answers.', 'එක් පිළිතුරක් තෝරන්න.'),
    })[kind] || L('Fill in the empty box.', 'හිස් කොටුව පුරවන්න.');
  }
  if (v.typeMismatch && kind === 'email') return L('That email address is not complete. It should look like name@example.com.', 'විද්‍යුත් තැපැල් ලිපිනය සම්පූර්ණ නැත. එය name@example.com වැනි විය යුතුය.');
  if (v.tooShort) return L(`Use at least ${el.minLength} characters.`, `අවම වශයෙන් අකුරු ${el.minLength}ක් භාවිත කරන්න.`);
  if (v.patternMismatch && kind === 'phone') return L('Enter a Dialog number like 0771234567.', '0771234567 වැනි ඩයලොග් අංකයක් ඇතුළත් කරන්න.');
  return el.validationMessage || L('Check this box and try again.', 'මෙම කොටුව පරීක්ෂා කර නැවත උත්සාහ කරන්න.');
}
document.addEventListener('invalid', e => {
  const el = e.target, f = el.form;
  if (!f || !f.matches('[data-form]')) return;
  e.preventDefault();
  if (f.querySelector('input:invalid, select:invalid, textarea:invalid') !== el) return; /* the first problem only */
  let box = $('.form-err', f);
  if (!box) {
    box = document.createElement('div'); box.className = 'form-err'; box.setAttribute('role', 'alert');
    const btn = $('button:not([type=button])', f);
    if (btn) btn.before(box); else f.appendChild(box);
  }
  box.textContent = fieldProblem(el); box.dataset.field = '1';
  el.focus();
}, true);
/* That message goes away as soon as the person starts to put it right. */
document.addEventListener('input', e => {
  const box = e.target.form && e.target.form.matches('[data-form]') ? $('.form-err', e.target.form) : null;
  if (box && box.dataset.field) { box.textContent = ''; delete box.dataset.field; }
});
document.addEventListener('change', e => {
  const c = e.target.closest('[data-change]');
  if (c && CHANGES[c.dataset.change]) CHANGES[c.dataset.change](c, e);
});
window.addEventListener('nx-opened', () => applyPrefs());
document.addEventListener('input', e => {
  const c = e.target.closest('[data-input]');
  if (c && INPUTS[c.dataset.input]) INPUTS[c.dataset.input](c, e);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#modal-root').firstElementChild) closeModal();
});
/* Pictures fade in when they have arrived, instead of popping in. The stylesheet hides them only while
   this is switched on, so a picture can never stay hidden because this code did not run. */
const showArt = e => { if (e.target.tagName === 'IMG' && e.target.classList.contains('art')) e.target.classList.add('in'); };
document.addEventListener('load', showArt, true);
document.addEventListener('error', showArt, true);
document.documentElement.classList.add('fade-art');
/* Pictures that are already in memory show at once (going back to a list must not flicker). */
function showLoadedArt() { $$('img.art:not(.in)').forEach(i => { if (i.complete) i.classList.add('in'); }); }
window.addEventListener('scroll', onScroll, { passive: true });
