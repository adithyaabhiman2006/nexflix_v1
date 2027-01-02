// Checks the real Android app on a phone or the emulator that is connected with adb.
// It installs the test build (app-debug.apk), which lets this script look inside the app's page.
// Usage (from the project folder):  node android/tests/app-on-phone.mjs [screenshot folder]
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ADB = process.env.ADB || 'C:/Android/sdk/platform-tools/adb.exe';
const APK = path.resolve(HERE, '../app/build/outputs/apk/debug/app-debug.apk');
const ID = 'lk.nexflix.app.debug';
const PORT = 9333;
const OUT = process.argv[2];

let fails = 0;
const check = (c, label, detail = '') => { console.log(`${c ? '  ✓' : '  ✗'} ${label}${c ? '' : '  -> ' + detail}`); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 64e6 }).trim();
const shot = name => { if (OUT) fs.writeFileSync(`${OUT}/${name}.png`, execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 })); };

// A very small Chrome DevTools client: it only runs JavaScript in the app's page.
let ws = null, nextId = 1;
const waiting = new Map();
async function connect() {
  if (ws) ws.close();
  let pid = '';
  for (let i = 0; i < 40 && !pid; i++) { try { pid = adb('shell', 'pidof', ID); } catch (e) { await sleep(250); } }
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  for (let i = 0; i < 240; i++) { // up to a minute: a slow emulator can take half of that to open the app
    const pages = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).catch(() => []);
    const p = pages.find(x => x.url.startsWith('https://appassets.androidplatform.net/'));
    if (p) {
      const sock = ws = new WebSocket(p.webSocketDebuggerUrl);
      await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
      // Android restarts the page after some settings change. Answer whatever was waiting, so the test goes on instead of hanging.
      sock.onclose = () => { if (ws !== sock) return; waiting.forEach(w => w({ error: { message: 'the page of the app closed' } })); waiting.clear(); };
      ws.onmessage = m => { const d = JSON.parse(m.data); const w = waiting.get(d.id); if (w) { waiting.delete(d.id); w(d); } };
      return;
    }
    await sleep(250);
  }
  throw new Error('The app\'s page did not appear.');
}
/** Runs JavaScript in the app's page. `tap` makes it count as a finger tap (needed for full screen). */
function js(expression, tap = false) {
  return new Promise((ok, bad) => {
    const id = nextId++;
    waiting.set(id, d => {
      const r = d.result || {};
      if (d.error || r.exceptionDetails) bad(new Error(JSON.stringify(d.error || r.exceptionDetails.exception || r.exceptionDetails).slice(0, 400)));
      else ok(r.result.value);
    });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: tap } }));
  });
}
/** Sends one command to the page's debugger. */
function cdp(method, params) {
  return new Promise(ok => { const id = nextId++; waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
}
/** A finger tap on the middle of an element. It goes through the page's own touch handling, so it lands on whatever is really on top. */
async function finger(selector) {
  const at = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!at) { check(false, 'find ' + selector, 'not on the page'); return; }
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1] }] });
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(900);
}
/** A finger tap part of the way along an element (0 = left edge, 1 = right edge): this is how a slider is set by touch. */
async function fingerAlong(selector, part) {
  const at = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width * ${part}, r.y + r.height / 2]; })()`);
  if (!at) { check(false, 'find ' + selector, 'not on the page'); return; }
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1] }] });
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(900);
}
/** The colour of the very top of the screen (the bar with the clock), read from a screenshot: "r, g, b". */
function topOfScreen() {
  const png = execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 });
  const width = png.readUInt32BE(16), bytes = png[25] === 6 ? 4 : 3;
  const parts = [];
  for (let at = 8; at < png.length;) { const size = png.readUInt32BE(at), kind = png.toString('latin1', at + 4, at + 8); if (kind === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + size)); at += size + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = Buffer.from(raw.subarray(1, 1 + width * bytes)), filter = raw[0];
  // First row of the picture: there is no row above it, so only the pixel to the left matters.
  for (let i = bytes; i < row.length; i++) { if (filter === 1 || filter === 4) row[i] = (row[i] + row[i - bytes]) & 255; else if (filter === 3) row[i] = (row[i] + (row[i - bytes] >> 1)) & 255; }
  const x = Math.floor(width / 2) * bytes;
  return `${row[x]}, ${row[x + 1]}, ${row[x + 2]}`;
}
const backButton = async () => { adb('shell', 'input', 'keyevent', '4'); await sleep(900); };
async function until(expression, label, ms = 15000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (!ws || ws.readyState !== 1) await connect().catch(() => {}); // the page restarted: find it again
    if (await js(expression).catch(() => false)) return true;
    await sleep(200);
  }
  check(false, label, 'timed out: ' + expression);
  return false;
}
const launch = async () => { adb('shell', 'am', 'start', '-n', `${ID}/lk.nexflix.app.MainActivity`); await connect(); await until(`!document.getElementById('nx-loader') && !!document.querySelector('#app').firstElementChild`, 'the app opens'); };
const email = `phone-${Date.now()}@example.com`;

console.log('Install and open');
adb('install', '-r', APK);
adb('shell', 'pm', 'clear', ID);
adb('logcat', '-c');
// A new phone shows Android's one-time "Viewing full screen" tip, which would catch the Back button below.
adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');
const t0 = Date.now();
await launch();
check(await js(`location.href`) === 'https://appassets.androidplatform.net/index.html#/welcome', 'opens on the welcome page', await js('location.href'));
console.log(`    (ready ${((Date.now() - t0) / 1000).toFixed(1)}s after the tap)`);
check(await js(`ON_DEVICE && document.fonts.check('16px Manrope') && document.fonts.check('700 20px "Space Grotesk"')`), 'runs from inside the app, with its own fonts');
check(await js(`fetch('https://example.com/').then(() => 'reached', () => 'blocked')`) === 'blocked', 'cannot reach the internet');
await sleep(600); shot('1-welcome');
// A customer who taps the button before typing anything: the app says what is missing.
await finger('form[data-form=landingSignup] button');
check((await js(`document.querySelector('form[data-form=landingSignup] .form-err').textContent`)).includes('Enter your email') && await js(`location.hash`) === '#/welcome', '"Start free trial" with no email says what is missing', await js(`document.querySelector('form[data-form=landingSignup] .form-err').textContent`));
shot('1b-welcome-message');

console.log('Sign up, start the trial');
await js(`location.hash = '#/signup'`);
await until(`!!document.querySelector('form[data-form=signup]')`, 'sign-up page');
await js(`(() => { const f = document.querySelector('form[data-form=signup]'); f.name.value = 'Phone Tester'; f.email.value = '${email}'; f.password.value = 'rain over the hills'; f.requestSubmit(); })()`);
await until(`location.hash === '#/plans'`, 'sign-up leads to the plans');
shot('2-plans');
await js(`document.querySelector('form[data-form=cardStart]').requestSubmit()`);
await until(`!!document.querySelector('[data-act=gwResult][data-r=ok]')`, 'the card step');
check(await js(`(() => { const p = document.querySelector('#pay-panel'); return p.querySelectorAll('button').length === 1 && /No money is taken/.test(p.textContent) && !/simulator|Declined/i.test(p.textContent); })()`), 'the card step says no money is taken and has one button', await js(`document.querySelector('#pay-panel').textContent`));
await js(`document.querySelector('[data-act=gwResult][data-r=ok]').click()`);
await until(`location.hash === '#/' && store.sub.status === 'trial'`, 'trial starts');
check(await js(`hasAccess() && store.payments.length === 1`), 'signed up and on the free trial');
await until(`[...document.querySelectorAll('.hero-slide.on img, .row img')].filter(i => i.loading !== 'lazy').every(i => i.complete && i.naturalWidth > 0)`, 'home pictures load');
check(await js(`document.querySelectorAll('.row').length >= 3 && document.documentElement.scrollWidth <= innerWidth`), 'home shows its rows and fits the screen');
check(await js(`(() => { const i = document.querySelector('.hero-slide.on img.art'); return i.naturalWidth; })()`) === 1280, 'the banner is the phone-sized picture', String(await js(`document.querySelector('.hero-slide.on img.art').naturalWidth`)));
await sleep(800); shot('3-home');
await until(`!!document.querySelector('.hero video.on')`, 'the banner trailer starts by itself', 25000);
check(await js(`(() => { const v = document.querySelector('.hero video'); return !!v && !v.paused && v.videoWidth > 0; })()`), 'the banner plays its trailer');
shot('4-home-trailer');

console.log('Bottom menu and Back button');
await finger('.mobile-tabs a[href="#/browse/cinema"]');
check(await js(`location.hash`) === '#/browse/cinema', 'a tap on the bottom menu opens that section', await js(`location.hash`));
await js(`window.scrollTo(0, 300)`);
await sleep(400);
await js(`document.querySelectorAll('#app a.card')[4].setAttribute('data-test', 'pick')`);
await finger('[data-test=pick]');
const film = await js(`location.hash`);
const cameIn = await js(`document.querySelector('#app').dataset.enter`);
await backButton();
check(cameIn === 'forward' && await js(`document.querySelector('#app').dataset.enter`) === 'back', 'a film slides in, and Back slides the list back', cameIn);
const backAt = await js(`location.hash + ' ' + Math.round(scrollY / 10) * 10`);
check(film.startsWith('#/title/') && backAt === '#/browse/cinema 300', 'Back from a film returns to the same place in the list', `${film} then ${backAt}`);
await finger('[data-act=toggleTheme]');
await sleep(900);
check(await js(`getComputedStyle(document.body).backgroundColor`) === 'rgb(230, 239, 236)', 'the light theme is light');
shot('4b-light');
await finger('[data-act=toggleTheme]');
await backButton();
check(await js(`location.hash`) === '#/', 'Back on a section goes to the home page', await js(`location.hash`));
await backButton();
await sleep(1200);
check(!adb('shell', 'dumpsys', 'activity', 'activities').split('\n').filter(l => /topResumedActivity|mResumedActivity/.test(l)).join(' ').includes(ID), 'Back on the home page leaves the app');
await launch();
check(await js(`(location.hash || '#/') === '#/' && !!store.user && !!document.querySelector('.hero')`), 'opening it again shows the home page, still signed in');

console.log('Background brightness');
await finger('.mobile-tabs a[href="#/account"]');
await finger('.acct-nav a[href="#/account?tab=language"]');
const usual = topOfScreen();
await fingerAlong('[data-input=bgLevel]', 0.08);
const darker = await js(`store.bgLevel + ' ' + getComputedStyle(document.body).backgroundColor`);
const darkTop = topOfScreen();
shot('4c-darker-background');
const total = c => c.match(/\d+/g).slice(0, 3).reduce((n, v) => n + Number(v), 0);
check(usual === '44, 62, 59' && Number(darker.split(' ')[0]) < 30 && total(darker.slice(darker.indexOf('rgb'))) < 120, 'sliding left in Settings makes the background darker', `${usual} then ${darker}`);
check(darker.endsWith(`rgb(${darkTop})`), 'the bar at the top of the phone takes the same colour', `${darkTop} and ${darker}`);
await finger('[data-act=bgReset]');
check(topOfScreen() === usual && await js(`store.bgLevel`) === 50, 'Reset brings the usual background back', topOfScreen());
await backButton();

console.log('Turning the phone');
const autoTurn = adb('shell', 'settings', 'get', 'system', 'accelerometer_rotation');
adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
adb('shell', 'settings', 'put', 'system', 'user_rotation', '1');
await sleep(2500);
check(await js(`innerWidth < innerHeight`), 'the app stays upright when the phone is turned sideways', await js(`innerWidth + 'x' + innerHeight`));
adb('shell', 'settings', 'put', 'system', 'user_rotation', '0');
adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', autoTurn === '0' ? '0' : '1');
await sleep(1200);

console.log('Search with the keyboard open');
const fullHeight = await js(`innerHeight`);
await js(`location.hash = '#/search'`);
await until(`!!document.querySelector('#search-page')`, 'search page');
await finger('#search-page');
adb('shell', 'input', 'text', 'wes');
await until(`!!document.querySelector('.top-result h2')`, 'search finds the teledrama');
await sleep(1500);
const seen = JSON.parse(await js(`JSON.stringify({ keyboard: innerHeight < ${fullHeight} - 150, name: Math.round(document.querySelector('.top-result h2').getBoundingClientRect().bottom), room: Math.round(document.querySelector('.mobile-tabs').getBoundingClientRect().top), whole: (() => { const i = document.querySelector('.top-result .tr-art img'), r = i.getBoundingClientRect(); return Math.abs(r.width / r.height - i.naturalWidth / i.naturalHeight) < 0.06; })() })`));
check(seen.keyboard && seen.whole && seen.name <= seen.room, 'with the keyboard open, the found film shows its whole poster and its name', JSON.stringify(seen));
shot('4e-search-keyboard');
if (seen.keyboard) await backButton();

console.log('My List');
await js(`location.hash = '#/title/wes'`);
await until(`!!document.querySelector('[data-act=toggleList]')`, 'a film page has a My List button');
await js(`document.querySelector('[data-act=toggleList]').scrollIntoView({ block: 'center' })`);
await sleep(500);
await finger('[data-act=toggleList]');
check(await js(`!!store.list.wes && document.querySelector('[data-act=toggleList]').getAttribute('aria-pressed') === 'true'`), 'a tap on My List saves the film');
// The Like button is a heart: empty, then filled after a tap.
const heartFill = `getComputedStyle(document.querySelector('[data-act=toggleLike] svg.heart')).fill`;
const emptyHeart = await js(heartFill);
await finger('[data-act=toggleLike]');
await sleep(400);
check(emptyHeart === 'none' && await js(`!!store.likes.wes && document.querySelector('[data-act=toggleLike]').getAttribute('aria-pressed') === 'true'`) && await js(heartFill) !== 'none', 'a tap on the heart likes the film and fills the heart', `${emptyHeart} -> ${await js(heartFill)}`);
shot('4d-my-list-button');

console.log('Player');
await js(`location.hash = '#/watch/maya-3d/trailer'`);
await until(`(() => { const v = document.querySelector('#player video'); return !!v && !v.paused && v.currentTime > 1; })()`, 'trailer plays', 25000);
const clip = await js(`(() => { const v = document.querySelector('#player video'); return { dur: Math.round(v.duration), w: v.videoWidth, reach: Math.round(v.seekable.length ? v.seekable.end(0) : 0), tag: !!document.querySelector('.demo-tag') }; })()`);
check(clip.dur === 50 && clip.w === 1280 && !clip.tag, 'the trailer is the real video', JSON.stringify(clip));
check(clip.reach === clip.dur, 'the whole trailer can be skipped through', JSON.stringify(clip));
// Far ahead, back again, then with the bar: each needs a different piece of the file (see SiteFiles.java).
await js(`document.querySelector('#player video').currentTime = 40`);
let moved = await until(`(() => { const v = document.querySelector('#player video'); return v.currentTime > 40.5 && !v.paused; })()`, 'jumping near the end keeps playing');
await js(`document.querySelector('#player video').currentTime = 12`);
moved = await until(`(() => { const v = document.querySelector('#player video'); return v.currentTime > 12.5 && v.currentTime < 20 && !v.paused; })()`, 'jumping back keeps playing') && moved;
await js(`(() => { const s = document.querySelector('#p-scrub'); s.value = 800; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
moved = await until(`(() => { const v = document.querySelector('#player video'); return v.currentTime > 39.8 && !v.paused; })()`, 'dragging the bar moves the video') && moved;
check(moved, 'skipping far ahead and back keeps playing');
// The quality button, on a trailer: a tap lists the qualities, a second tap chooses one.
await finger('#p-quality');
const qList = await js(`document.querySelectorAll('#p-panel-slot .p-panel [data-q]').length`);
await sleep(300); shot('5b-trailer-quality');
await finger('#p-panel-slot [data-q="480"]');
await sleep(400);
check(qList === 5 && await js(`store.quality === '480' && document.querySelector('#p-quality').textContent.trim() === '480p' && !document.querySelector('#p-panel-slot .p-panel')`), 'the quality button on a trailer lists five choices and keeps the one tapped', `${qList} ${await js('store.quality')}`);
check(await js(`(() => { const v = document.querySelector('#player video'); return !!v && !v.paused; })()`), 'and the trailer keeps playing');
shot('5-trailer');
await js(`document.querySelector('#p-full').click()`, true);
await until(`innerWidth > innerHeight && !!document.fullscreenElement`, 'full screen turns the phone sideways');
await sleep(700); shot('6-trailer-full');
adb('shell', 'input', 'keyevent', '4');
await until(`innerWidth < innerHeight && !document.fullscreenElement && location.hash.startsWith('#/watch')`, 'Back leaves full screen first');
adb('shell', 'input', 'keyevent', '4');
await until(`!location.hash.startsWith('#/watch') && !document.querySelector('video[src*="maya"]#player')`, 'Back again leaves the player');
check(await js(`!document.querySelector('#player')`), 'the Back button works as on other apps');
// An episode has the most buttons (eight): each must be wide enough for a thumb, and Back closes a menu before the video.
await js(`location.hash = '#/watch/wes/1/1'`);
await until(`!!document.querySelector('#player.playing') && !!document.querySelector('#p-eps')`, 'episode player');
const qTop = await js(`(() => { const b = document.querySelector('#p-quality'), l = document.querySelector('#p-lock'), t = document.querySelector('.p-title'); if (!b) return 'no button'; const r = b.getBoundingClientRect(), hit = o => { const q = o.getBoundingClientRect(); return !(r.right <= q.left || r.left >= q.right || r.bottom <= q.top || r.top >= q.bottom); }; return JSON.stringify({ text: b.textContent.trim(), on: r.left >= 0 && r.right <= innerWidth && r.width >= 44, clear: !hit(l) && !hit(t) }); })()`);
check(/"text":"480p"/.test(qTop) && /"on":true/.test(qTop) && /"clear":true/.test(qTop), 'an episode shows the quality button too, clear of the title and the lock', qTop);
const widths = await js(`JSON.stringify([...document.querySelectorAll('.p-ctrls .p-btn')].map(b => Math.round(b.getBoundingClientRect().width)))`);
check(JSON.parse(widths).length === 8 && JSON.parse(widths).every(w => w >= 38), 'the eight player buttons are wide enough for a thumb', widths);
await finger('#p-settings');
const menuWasOpen = await js(`!!document.querySelector('#p-panel-slot .p-panel')`);
// The whole menu must be on the screen, with nothing left to scroll to.
const menuFit = `(() => { const p = document.querySelector('#p-panel-slot .p-panel'); if (!p) return 'no menu'; const r = p.getBoundingClientRect(); return JSON.stringify({ ok: p.scrollHeight <= p.clientHeight + 2 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, needs: p.scrollHeight, has: p.clientHeight, sleep: p.querySelectorAll('[data-sleep]').length }); })()`;
const fitUp = await js(menuFit);
check(/"ok":true/.test(fitUp) && /"sleep":4/.test(fitUp), 'the whole player menu is on the screen, with the sleep timer', fitUp);
shot('6b-player-menu');
await backButton();
check(menuWasOpen && await js(`location.hash.startsWith('#/watch/wes') && !document.querySelector('#p-panel-slot .p-panel')`), 'Back closes the player menu and the video stays', `${menuWasOpen} ${await js('location.hash')}`);
// Taps on the picture with a real finger: the first only shows the hidden buttons, two quick ones jump 10 seconds.
const tapPicture = async (across, times = 1) => {
  const at = JSON.parse(await js(`(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return JSON.stringify([r.x + r.width * ${across}, r.y + r.height * 0.4]); })()`));
  for (let i = 0; i < times; i++) {
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1] }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (i < times - 1) await sleep(90);
  }
  await sleep(700);
};
const clockNow = `(() => { const p = document.querySelector('#p-clock').textContent.split(' / ')[0].split(':').map(Number); return p[0] * 60 + p[1]; })()`;
await until(`!!document.querySelector('#player.playing.idle')`, 'the player buttons hide after a moment', 8000);
await tapPicture(0.5);
const afterFirst = await js(`document.querySelector('#player').className`);
check(/playing/.test(afterFirst) && !/idle/.test(afterFirst), 'with the buttons hidden, the first tap on the picture only shows them', afterFirst);
await tapPicture(0.5);
check(await js(`document.querySelector('#player').classList.contains('paused')`), 'the next tap pauses');
await tapPicture(0.5);
const c1 = await js(clockNow);
await tapPicture(0.82, 2);
const c2 = await js(clockNow);
check(c2 - c1 >= 9 && c2 - c1 <= 13 && await js(`document.querySelector('#player').classList.contains('playing')`), 'a double tap on the right jumps 10 seconds ahead', `${c1} -> ${c2}`);
shot('6c-player-title');
// Lock: touches and the Back button do nothing until Unlock is tapped.
await finger('#p-lock');
check(await js(`document.querySelector('#player').classList.contains('locked')`), 'the lock button locks the player');
await tapPicture(0.5);
await backButton();
check(await js(`location.hash.startsWith('#/watch/wes') && document.querySelector('#player').classList.contains('locked') && document.querySelector('#player').classList.contains('playing')`), 'a touch and the Back button leave a locked player playing', await js(`location.hash + ' ' + document.querySelector('#player').className`));
await sleep(400); shot('6d-player-locked');
await tapPicture(0.5); // Unlock shows for a few seconds after a touch
await finger('#p-unlock');
check(await js(`!document.querySelector('#player').classList.contains('locked')`), 'Unlock gives the buttons back');
// Sideways, the menu has much less height: it must still fit.
const sidewaysMenu = async name => {
  await js(`document.querySelector('#p-full').click()`, true);
  await until(`innerWidth > innerHeight && !!document.fullscreenElement`, 'full screen turns the phone sideways');
  await sleep(700);
  await finger('#p-settings');
  const fit = await js(menuFit);
  check(/"ok":true/.test(fit), name, fit);
  await sleep(300); shot(name.includes('large') ? '9d-large-text-menu-sideways' : '6e-player-menu-sideways');
  await backButton();
  await backButton();
  await until(`innerWidth < innerHeight && !document.fullscreenElement`, 'Back leaves the menu, then full screen');
};
await sidewaysMenu('the whole player menu fits a phone held sideways');
await js(`location.hash = '#/watch/ayu/1/1'`);
await until(`!!document.querySelector('#player.playing') && !document.querySelector('#p-eps')`, 'film player');
await sleep(1500);
check(await js(`!!document.querySelector('.demo-tag') && !document.querySelector('#player video')`), 'a film with no video file uses the simulated player');
adb('shell', 'input', 'keyevent', '3'); // Home button: the app goes to the background
await until(`document.hidden && !!document.querySelector('#player.paused')`, 'playback pauses when the app is put away');
await sleep(2500);

console.log('Close the app fully, turn the internet off, open it again');
adb('shell', 'am', 'force-stop', ID);
adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
try {
  await sleep(800);
  await launch();
  check(await js(`!!store.user && store.user.email === '${email}' && hasAccess()`), 'still signed in, with no internet');
  check(await js(`continueList().some(x => x.ti.id === 'ayu')`), 'where you stopped watching is remembered');
  check(await js(`!!document.querySelector('#row-list [data-card=wes]')`), 'My List is still on the home page');
  await js(`(document.querySelector('#row-list') || document.body).scrollIntoView({ block: 'center' })`);
  await sleep(600); shot('7a-my-list-cross');
  await finger('#row-list [data-act=dropCard][data-id=wes]');
  check(await js(`!store.list.wes && !document.querySelector('#row-list')`), 'the cross on a My List card takes the film off');
  await js(`ACTIONS.toggleLang(); location.hash = '#/account'`);
  await until(`!!document.querySelector('.panel')`, 'account page');
  check(await js(`document.documentElement.lang === 'si' && document.documentElement.scrollWidth <= innerWidth`), 'the account page opens in Sinhala and fits');
  await sleep(600); shot('7-account-si');
  await js(`location.hash = '#/'`);
  await until(`!!document.querySelector('.hero-slide.on .hero-syn')`, 'home page in Sinhala');
  check(/[\u0D80-\u0DFF]/.test(await js(`document.querySelector('.hero-slide.on .hero-syn').textContent`)), 'film descriptions are in Sinhala', await js(`document.querySelector('.hero-slide.on .hero-syn').textContent`));
  await sleep(600); shot('8-home-si');
  await js(`ACTIONS.toggleLang()`);
} finally {
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
}

console.log('The phone set to large text');
adb('shell', 'am', 'force-stop', ID);
adb('shell', 'settings', 'put', 'system', 'font_scale', '1.3');
await sleep(1500); // let Android take the new size in before the app opens
try {
  await launch();
  const tabs = await js(`JSON.stringify({ size: parseFloat(getComputedStyle(document.querySelector('.mobile-tabs a')).fontSize), cut: [...document.querySelectorAll('.mobile-tabs a')].filter(a => a.scrollWidth > a.clientWidth + 1).map(a => a.textContent.trim()), wide: document.documentElement.scrollWidth > innerWidth })`);
  check(JSON.parse(tabs).size > 13 && JSON.parse(tabs).cut.length === 0 && !JSON.parse(tabs).wide, 'the bottom menu shows every word in large text', tabs);
  await sleep(500); shot('9-large-text-home');
  await js(`location.hash = '#/account?tab=payments'`);
  await until(`!!document.querySelector('.pay-table')`, 'payment history');
  const pay = await js(`JSON.stringify({ off: [...document.querySelectorAll('.pay-table td')].filter(c => c.getBoundingClientRect().right > innerWidth + 1).length, reference: document.querySelector('.pay-table').textContent.includes(store.payments[0].ref), wide: document.documentElement.scrollWidth > innerWidth })`);
  check(JSON.parse(pay).off === 0 && JSON.parse(pay).reference && !JSON.parse(pay).wide, 'every part of a payment is on the screen, with its reference', pay);
  await js(`document.querySelector('.pay-table').scrollIntoView({ block: 'center' })`);
  await sleep(500); shot('9b-large-text-payments');
  // Sinhala words are longer: on the home banner they must start under the picture, and a card's label must stay clear of its cross.
  await js(`(() => { store.lang = 'si'; save(); applyPrefs(); location.hash = '#/'; route(true); })()`);
  await until(`!!document.querySelector('.hero-slide') && !!document.querySelector('#row-continue .card-x')`, 'home in Sinhala');
  await sleep(600);
  const banner = await js(`JSON.stringify([...document.querySelectorAll('.hero-slide')].map(sl => Math.round(sl.querySelector('.hero-art').getBoundingClientRect().bottom - sl.querySelector('.hero-body').getBoundingClientRect().top)))`);
  check(JSON.parse(banner).length > 0 && JSON.parse(banner).every(v => v <= 2), 'in Sinhala and large text, the banner words start under the picture', banner);
  shot('9c-large-text-sinhala-home');
  const tag = await js(`(() => { const c = document.querySelector('#row-continue .card'); const t = c.querySelector('.card-tag'), x = c.nextElementSibling; if (!t || !x) return 'missing'; const a = t.getBoundingClientRect(), b = x.getBoundingClientRect(); return JSON.stringify({ clear: a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom, inside: a.right <= c.getBoundingClientRect().right + 1 }); })()`);
  check(/"clear":true/.test(tag) && /"inside":true/.test(tag), 'the time-left label is clear of the cross', tag);
  await js(`(() => { store.lang = 'en'; save(); applyPrefs(); route(true); })()`);
  await js(`location.hash = '#/watch/wes/1/1'`);
  await until(`!!document.querySelector('#player.playing') && !!document.querySelector('#p-eps')`, 'episode player in large text');
  await sidewaysMenu('the whole player menu fits sideways in large text');
} finally {
  adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0');
}

console.log('Deleting the account');
// Putting the text size back restarts the app, so open it again first.
adb('shell', 'am', 'force-stop', ID);
await sleep(1500);
await launch();
await js(`location.hash = '#/account'`);
await until(`!!document.querySelector('[data-act=askDelete]')`, 'Account has a Delete account button');
await js(`document.querySelector('[data-act=askDelete]').scrollIntoView({ block: 'center' })`);
await sleep(600);
await finger('[data-act=askDelete]');
shot('9c-delete-account');
await js(`(() => { const f = document.querySelector('form[data-form=deleteAccount]'); f.password.value = 'rain over the hills'; f.requestSubmit(); })()`);
await until(`!store.user && location.hash === '#/welcome'`, 'deleting the account returns to the first page');
check(await js(`JSON.parse(localStorage.getItem('nexflix.device.v1')).users.length === 0`), 'the account is gone from the phone');

// Android writes "FATAL EXCEPTION" with the app's name when an app crashes.
const bad = adb('logcat', '-d', '-s', 'AndroidRuntime:E').split('\n').filter(l => /FATAL|lk\.nexflix/.test(l));
check(bad.length === 0, 'the app never crashed', bad.slice(0, 5).join('\n'));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
if (ws) ws.close();
process.exit(fails ? 1 : 0);
