/* Hash router, so every page has a shareable link and the site runs from a plain folder. */

let baseHash = null;      /* the page to return to after a title modal or the player */
let renderedHash = null;  /* the page currently drawn in #app */

/* Each page in the Back history carries a number (kept in its history entry), counting up from 1.
   It tells a step back from a newly opened page, and whether there is a page to go back to. */
let histIdx = (history.state && history.state.nx) || 0;
let swapping = false;     /* the next page takes the place of this one, instead of going on top of it */
let arrival = 'none';     /* how the page being opened should come in: forward, back, fade or none (see css, "Movement") */
const MAIN_PAGES = [undefined, 'welcome', 'browse', 'new', 'search', 'account'];
const scrolls = {};       /* how far down each page in the history was scrolled */
try { history.scrollRestoration = 'manual'; } catch (e) { /* older browsers: the page just opens at the top */ }

/* Opens a page in place of the current one, so Back does not return here. */
function swap(hash) {
  if (hash === (location.hash || '#/')) return;
  swapping = true;
  location.replace(hash);
}

/* Numbers the page being opened. Answers true when it was reached by going back or forward. */
function placeInHistory() {
  const st = history.state;
  if (st && typeof st.nx === 'number') {
    const was = histIdx; histIdx = st.nx; swapping = false;
    arrival = st.nx < was ? 'back' : st.nx > was ? 'forward' : 'none';
    return st.nx !== was;
  }
  arrival = swapping ? 'fade' : 'forward';
  if (!swapping) histIdx += 1;
  swapping = false;
  try { history.replaceState({ nx: histIdx }, ''); } catch (e) { /* the page still works, Back just opens pages at the top */ }
  return false;
}

function parseHash() {
  const raw = location.hash || '#/';
  const [path, query] = raw.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  return { raw, parts, params: new URLSearchParams(query || '') };
}

function requireUser(raw) {
  if (store.user) return true;
  try { sessionStorage.setItem('nx-return', raw); } catch (e) { /* ignored */ }
  swap('#/login');
  return false;
}

function renderPage(parts, params, raw) {
  const [name, a, b, c] = parts;
  switch (name) {
    case undefined: if (!store.user) { swap('#/welcome'); return false; } viewHome(); return true;
    case 'welcome': if (store.user) { swap('#/'); return false; } viewWelcome(); return true;
    /* Someone already signed in has no use for these two, e.g. when stepping back after joining. */
    case 'login': if (store.user) { swap('#/'); return false; } viewLogin(); return true;
    case 'signup': if (store.user) { swap('#/'); return false; } viewSignup(); return true;
    case 'reset': viewReset(); return true;
    case 'new-password': viewNewPassword(); return true;
    case 'browse': if (!requireUser(raw)) return false; viewBrowse(a); return true;
    case 'new': if (!requireUser(raw)) return false; viewNew(); return true;
    case 'search': if (!requireUser(raw)) return false; viewSearch(params.get('q') || ''); return true;
    case 'plans': if (!store.user) { swap('#/signup'); return false; } viewPlans(); return true;
    case 'account': if (!requireUser(raw)) return false; viewAccount(); return true;
    case 'info': viewInfo(a); return true;
    case 'title': viewTitle(a); return true;
    case 'admin': if (!requireUser(raw)) return false; viewAdmin(a); return true;
    case 'watch':
      if (b !== 'trailer' && !requireUser(raw)) return false;
      viewWatch(a, b, c); return true;
    default: viewNotFound(); return true;
  }
}

function route(force) {
  const { raw, parts, params } = parseHash();
  const returning = placeInHistory();
  const scrollTo = returning ? scrolls[histIdx] || 0 : 0;

  closeModal(true);

  /* Coming back from a title modal keeps the page and its scroll position. */
  if (!force && raw === renderedHash) {
    renderChrome();
    return;
  }

  runCleanups();
  const isSearchUpdate = parts[0] === 'search' && /^#\/search/.test(baseHash || '');
  const prevBase = baseHash;
  /* A page drawn again in place (new language, typing in search, another account tab) does not move.
     The player fades in from black, and so does one main page opened from another. */
  const from = renderedHash === null ? null : parseFrom(renderedHash).parts[0];
  const samePage = from === parts[0] && MAIN_PAGES.includes(from) && (from !== 'browse' || parseFrom(renderedHash).parts[1] === parts[1]);
  if (force || renderedHash === null || isSearchUpdate || samePage) arrival = 'none';
  else if (parts[0] === 'watch' || from === 'watch' || (arrival === 'forward' && MAIN_PAGES.includes(from) && MAIN_PAGES.includes(parts[0]))) arrival = 'fade';
  app().dataset.enter = arrival;
  const ok = renderPage(parts, params, raw);
  if (ok === false) return;
  showLoadedArt();
  renderedHash = raw;
  if (parts[0] !== 'watch') baseHash = raw;
  else if (!prevBase) baseHash = store.user ? '#/' : '#/welcome';
  renderChrome(force);
  renderCookie();
  /* Going back to a list returns to where the person was in it. */
  if (returning || !isSearchUpdate) window.scrollTo(0, scrollTo);
}

/* The phone's Back button. The app calls this (MainActivity.onBackPressed) and closes when the answer is
   'exit'. First it closes whatever is open on top (a pop-up, the profile menu, a menu in the player); a main tab goes to the first page; any other page goes
   back one step. */
function deviceBack() {
  if ($('#modal-root').firstElementChild) { closeModal(); return 'stay'; }
  const menu = $('#user-menu');
  if (menu && !menu.hidden) { menu.hidden = true; return 'stay'; }
  if (playerLockedBack()) return 'stay'; /* a locked player only shows its Unlock button */
  if (closePlayerPanel()) return 'stay';
  const name = parseHash().parts[0];
  const first = store.user ? '#/' : '#/welcome';
  if (!name || name === 'welcome') return 'exit';
  if (['browse', 'new', 'search', 'account'].includes(name)) swap(first);
  else stepBack(first);
  return 'stay';
}
/* One page back, or to `fallback` when this is the first page that was opened. */
function stepBack(fallback) {
  if (histIdx > 1) history.back();
  else swap(fallback);
}
ACTIONS.back = el => stepBack(el.getAttribute('href'));

function parseFrom(hash) {
  const [path, query] = hash.slice(1).split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(query || '') };
}
function runCleanups() { CLEAN.forEach(fn => { try { fn(); } catch (e) { /* one failed cleanup shouldn't stop navigation */ } }); CLEAN = []; }

applyPrefs();
boot().then(ok => {
  if (!ok) { viewSetupNeeded(); return; }
  window.addEventListener('hashchange', () => route());
  window.addEventListener('scroll', () => { scrolls[histIdx] = window.scrollY; }, { passive: true });
  route();
  showBootNotice();
});
