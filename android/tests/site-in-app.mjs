// Checks the website the way the phone app runs it: every file served from the project folder at the
// app's own address, no server and no internet. Runs in Chrome on this computer, so it is quick; the
// real app is still checked on a phone or the emulator afterwards.
// Usage (from the project folder):  node android/tests/site-in-app.mjs [screenshot folder]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const puppeteer = createRequire(path.join(ROOT, 'web/package.json'))('puppeteer-core');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.argv[2];
const APP = 'https://appassets.androidplatform.net';
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', mp4: 'video/mp4', woff2: 'font/woff2', txt: 'text/plain' };

let fails = 0;
const check = (c, label, detail = '') => { console.log(`${c ? '  ✓' : '  ✗'} ${label}${c ? '' : '  -> ' + detail}`); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
page.setDefaultTimeout(15000);
await page.setViewport({ width: 412, height: 915, isMobile: true, hasTouch: true });
const errors = [], outside = [];
page.on('console', m => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', e => errors.push(e.message));

// Stands in for android/.../SiteFiles.java: the same folders, the same rules for the page, videos in pieces.
await page.setRequestInterception(true);
page.on('request', req => {
  const u = new URL(req.url());
  if (u.protocol === 'data:' || u.protocol === 'blob:') return req.continue();
  if (u.origin !== APP) { outside.push(req.url()); return req.abort(); }
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(ROOT, rel);
  if (!['index.html', 'css', 'js', 'assets'].includes(rel.split('/')[0]) || rel.includes('..') || !fs.existsSync(file)) return req.respond({ status: 404, body: 'Not found' });
  const type = TYPES[path.extname(rel).slice(1).toLowerCase()] || 'application/octet-stream';
  const headers = { 'X-Content-Type-Options': 'nosniff' };
  if (rel === 'index.html') headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
  let body = fs.readFileSync(file), status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers().range || '');
  if (type.startsWith('video/')) {
    headers['Accept-Ranges'] = 'bytes';
    if (m && (m[1] || m[2])) {
      const size = body.length, start = m[1] ? Number(m[1]) : size - Number(m[2]), end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
      body = body.subarray(start, end + 1); status = 206;
    }
  }
  req.respond({ status, contentType: type, headers, body });
});

const at = hash => page.waitForFunction(h => location.hash.split('?')[0] === h, {}, hash);
const text = sel => page.$eval(sel, el => el.textContent.trim()).catch(() => '');
const shot = async name => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` }); };
const open = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await sleep(350); };
const call = (p, body) => page.evaluate(async (p, body) => { try { return await api(p, body); } catch (e) { return { failed: e.code, status: e.status }; } }, p, body);
const submit = form => page.$eval(`form[data-form=${form}] button:not([type=button])`, b => b.click());
const email = `test-${Date.now()}@example.com`;

console.log('Start');
// A stand-in for the Android side: it notes when the page asks for the bars around it to be coloured,
// and whether the opening screen was still up at that moment.
await page.evaluateOnNewDocument(() => {
  window.barCalls = [];
  window.NexflixApp = { bars: (colour, light) => window.barCalls.push({ colour, light, opening: document.documentElement.classList.contains('nx-loading') }) };
});
const began = Date.now();
await page.goto(`${APP}/index.html`, { waitUntil: 'domcontentloaded' });
const openingLook = await page.evaluate(() => getComputedStyle(document.getElementById('nx-loader')).backgroundImage);
await at('#/welcome');
check(true, 'opens on the welcome page with no server');
check(await page.evaluate(() => ON_DEVICE), 'knows it is running inside the app');
await page.waitForFunction(() => !document.documentElement.classList.contains('nx-loading'));
const openingFor = Date.now() - began;
check(openingFor >= 1400 && openingFor < 4000, 'the opening screen stays long enough to be seen, and no longer', `${openingFor} ms`);
check(openingLook.includes('rgb(44, 62, 59)') && !openingLook.includes('rgb(27, 39, 37)'), 'the opening screen ends in the same colour as the bars around it', openingLook);
const bars = await page.evaluate(() => window.barCalls);
check(bars.length > 0 && bars.every(c => !c.opening) && bars[0].colour.toLowerCase() === '#2c3e3b' && bars[0].light === false, 'the bars keep the opening colour until the opening screen has gone', JSON.stringify(bars));
await page.waitForFunction(() => !document.getElementById('nx-loader'));
check(await page.evaluate(() => document.fonts.check('700 20px "Space Grotesk"') && document.fonts.check('16px Manrope') && document.fonts.check('16px "Noto Sans Sinhala"', 'සිංහල')), 'its own fonts are loaded');
await shot('1-welcome');

console.log('Sign up and start the free trial');
await open('#/signup');
await page.type('form[data-form=signup] input[name=name]', 'Test Viewer');
await page.type('form[data-form=signup] input[name=email]', email);
await page.type('form[data-form=signup] input[name=password]', 'short');
await page.$eval('form[data-form=signup]', f => f.noValidate = true);
await submit('signup');
await page.waitForFunction(() => document.querySelector('form[data-form=signup] .form-err').textContent);
check((await text('form[data-form=signup] .form-err')).includes('8 characters'), 'a short password is refused', await text('form[data-form=signup] .form-err'));
await page.type('form[data-form=signup] input[name=password]', ' but long enough');
await submit('signup');
await at('#/plans');
check(await page.evaluate(() => store.user && store.user.role === 'viewer' && store.sub.status === 'none'), 'the account is made, as a viewer with no membership');
await shot('2-plans');
await submit('cardStart');
await page.waitForSelector('[data-act=gwResult][data-r=ok]');
await page.click('[data-act=gwResult][data-r=ok]');
await at('#/');
check(await page.evaluate(() => store.sub.status === 'trial' && hasAccess() && store.payments.length === 1 && store.payments[0].status === 'trial' && store.payments[0].amount === 0), 'the 7-day trial starts and nothing is charged');
check((await call('membership/start', { method: 'card' })).error === 'already', 'a second start is refused');
await page.waitForSelector('.hero');
await shot('3-home');

console.log('Closing and opening the app');
await page.reload({ waitUntil: 'networkidle0' });
await at('#/');
check(await page.evaluate(e => store.user && store.user.email === e && hasAccess(), email), 'still signed in, membership kept');
check(!(await page.evaluate(() => localStorage.getItem('nexflix.device.v1'))).includes('short but long enough'), 'the password is not stored as typed');

console.log('Watching');
await open('#/watch/ayu/1/1');
await page.waitForFunction(() => document.querySelector('#player.playing'));
check(!!(await page.$('.demo-tag')) && !(await page.$('#player video')), 'a film with no video file uses the simulated player');
await sleep(1600);
await open('#/');
await sleep(2600);
await page.reload({ waitUntil: 'networkidle0' });
check(await page.evaluate(() => continueList().some(x => x.ti.id === 'ayu' && x.p.pos > 0)), 'where you stopped is remembered after a restart');
await open('#/watch/maya-3d/trailer');
await page.waitForFunction(() => { const v = document.querySelector('#player video'); return v && !v.paused && v.currentTime > 0.6; });
const clip = await page.$eval('#player video', v => ({ dur: v.duration, w: v.videoWidth }));
check(clip.dur > 40 && clip.w > 0 && !(await page.$('.demo-tag')), 'a trailer plays its real video', JSON.stringify(clip));
check((await text('#p-clock')).endsWith(' / 0:49'), 'the clock shows the real length', await text('#p-clock'));
const before = await page.$eval('#player video', v => v.currentTime);
await page.click('#p-fwd');
await page.waitForFunction(b => document.querySelector('#player video').currentTime > b + 8, {}, before);
check(true, 'skipping ahead moves the video');
await shot('4-trailer');
await page.click('#p-play');
check(await page.$eval('#player video', v => v.paused), 'pause stops it');
await open('#/');
check(!(await page.$('#player')), 'leaving the player closes the video');

console.log('Membership');
check((await call('membership/voucher', { code: 'NXF-AAAA-BBBB-CCCC' })).left === 4, 'a wrong voucher code is refused, 4 tries left');
const end = await page.evaluate(() => store.sub.periodEnd);
const v = await call('membership/voucher', { code: ' nxf-demo-free-2026 ' });
await page.evaluate(() => refreshAccount());
check(v.ok && await page.evaluate(e => store.sub.periodEnd - e === 30 * DAY && store.sub.status === 'trial', end), 'the test voucher adds one month');
check((await call('membership/voucher', { code: 'NXF-DEMO-FREE-2026' })).error === 'used', 'and works only once');
await call('membership/cancel', { reason: 'constructor' });
await page.evaluate(() => refreshAccount());
check(await page.evaluate(() => store.sub.status === 'cancelled' && store.sub.cancelReason === 'other' && hasAccess()), 'cancelling keeps access until the paid time ends');
check((await call('membership/restart', {})).ok, 'a cancelled membership can be restarted');
await call('membership/failed', { method: 'card' });
await call('profile', { country: 'GB' });
check((await call('profile', { country: 'constructor' })).failed === 'bad_country', 'an unknown country is refused');
await page.evaluate(() => refreshAccount());
await open('#/account');
await page.waitForSelector('.panel');
check(await page.evaluate(() => store.payments.length === 3 && store.payments[0].status === 'failed' && store.country === 'GB'), 'payments and the country are kept', await page.evaluate(() => JSON.stringify(store.payments)));
await shot('5-account');
check((await call('admin/users')).status === 403 && (await call('settings', {})).status === 403, 'the admin panel is closed in the app');

console.log('Sign out, sign in, forgotten password');
await page.evaluate(() => ACTIONS.signOut());
await at('#/welcome');
check((await call('progress', { rows: [] })).status === 401, 'signed out means signed out');
await open('#/login');
await page.type('form[data-form=login] input[name=email]', email.toUpperCase());
await page.type('form[data-form=login] input[name=password]', 'wrong password');
await submit('login');
await page.waitForFunction(() => document.querySelector('form[data-form=login] .form-err').textContent);
check((await text('form[data-form=login] .form-err')).includes('wrong'), 'a wrong password is refused', await text('form[data-form=login] .form-err'));
await open('#/reset');
await page.type('form[data-form=reset] input[name=email]', 'nobody@example.com');
await submit('reset');
await page.waitForFunction(() => document.querySelector('form[data-form=reset] .form-err').textContent);
check((await text('form[data-form=reset] .form-err')).includes('No account on this phone'), 'reset: an unknown email is told so');
await page.$eval('form[data-form=reset] input[name=email]', i => { i.value = ''; });
await page.type('form[data-form=reset] input[name=email]', email);
await submit('reset');
await at('#/new-password');
await page.type('form[data-form=newPassword] input[name=password]', 'a brand new password');
await submit('newPassword');
await at('#/');
check(await page.evaluate(() => !!store.user), 'reset: choosing a new password signs in');
await page.evaluate(() => ACTIONS.signOut());
await at('#/welcome');
check((await call('login', { email, password: 'short but long enough' })).failed === 'bad_login', 'the old password no longer works');
const inAgain = await call('login', { email, password: 'a brand new password', remember: false });
check(inAgain.user && await page.evaluate(() => !localStorage.getItem('nexflix.device.session') && !!sessionStorage.getItem('nexflix.device.session')), 'without "keep me signed in", closing the app signs out');
check((await call('signup', { name: 'Twin', email, password: 'another password' })).failed === 'exists', 'one account per email');

console.log('Sinhala, sharing, and staying inside the app');
await page.reload({ waitUntil: 'networkidle0' });
await page.evaluate(() => ACTIONS.toggleLang());
await open('#/browse/cinema');
check((await text('.mobile-tabs')).includes('ගිණුම') && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Sinhala pages fit the phone');
await shot('6-cinema-si');
check(await page.evaluate(() => titleUrl('ayu')) === 'https://nexflix-yla9.onrender.com/#/title/ayu', 'shared links point at the website');
console.log('Behaving like an app');
// The phone's Back button: the app asks the page what to do (see deviceBack in js/router.js).
const backKey = async () => { const r = await page.evaluate(() => (typeof deviceBack === 'function' ? deviceBack() : 'missing')); await sleep(450); return r; };
const hashNow = () => page.evaluate(() => location.hash);
const touch = async sel => { await page.tap(sel); await sleep(400); };
await page.evaluate(() => ACTIONS.toggleLang());
await open('#/');
await page.waitForSelector('.hero');
await page.evaluate(() => ACTIONS.toggleTheme());
await sleep(700); // the colours fade over
const light = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color, getComputedStyle(document.documentElement).backgroundColor].join(' '));
check(light === 'rgb(230, 239, 236) rgb(44, 62, 59) rgb(230, 239, 236)', 'the light theme puts its dark words on a light page', light);
await shot('7-home-light');
await page.evaluate(() => ACTIONS.toggleTheme());
await sleep(700);
check(await page.evaluate(() => store.country === 'GB' && !document.querySelector('.cookie') && !document.querySelector('#footer').textContent.trim()), 'no cookie notice and no website footer inside the app');
check(await backKey() === 'exit', 'Back on the home page leaves the app');
// Real taps on the bottom menu: once they fell through it onto the posters behind.
for (const tab of ['#/browse/cinema', '#/browse/teledrama', '#/new']) await touch(`.mobile-tabs a[href="${tab}"]`);
const onNew = await hashNow(), r1 = await backKey(), afterOne = await hashNow(), r2 = await backKey();
check(onNew === '#/new' && r1 === 'stay' && afterOne === '#/' && r2 === 'exit', 'Back on a tab goes home, and from home leaves the app', [onNew, r1, afterOne, r2].join(' '));
await touch('.mobile-tabs a[href="#/browse/cinema"]');
await page.evaluate(() => window.scrollTo(0, 400));
await sleep(300);
const poster = await page.evaluateHandle(() => [...document.querySelectorAll('#app a.card')].find(a => { const r = a.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 90; }));
const posterId = await poster.evaluate(a => a.dataset.card);
await poster.tap();
await sleep(450);
const opened = await hashNow();
await backKey();
const place = await page.evaluate(() => `${location.hash} ${Math.round(scrollY)}`);
check(opened === '#/title/' + posterId && place === '#/browse/cinema 400', 'Back from a film returns to the same place in the list', `${opened} then ${place}`);
await open('#/title/ayu');
check(await page.evaluate(() => location.hash === '#/title/ayu' && !document.querySelector('.title-page a[href$="/trailer"]')), 'a film with no trailer file shows no Trailer button');
await open('#/watch/ayu/trailer');
check(!!(await page.$('.p-block')) && !(await page.$('#player.playing')), 'and its trailer link does not pretend to play');
await backKey();
await open('#/title/maya-3d');
check(!!(await page.$('.title-page a[href="#/watch/maya-3d/trailer"]')), 'a film with a trailer file keeps its Trailer button');
await touch('[data-act=shareTitle]');
const hadPopup = !!(await page.$('.modal')), r3 = await backKey();
check(hadPopup && r3 === 'stay' && !(await page.$('.modal')) && await hashNow() === '#/title/maya-3d', 'Back closes a pop-up and stays on the page');
await touch('.title-page .btn-primary');
await page.waitForFunction(() => document.querySelector('#player.playing'));
const note = await page.$eval('.demo-tag', el => { const r = el.getBoundingClientRect(); return { text: el.textContent, w: r.width, right: r.right, top: r.top }; }).catch(() => null);
check(note && note.w > 100 && note.right <= 412 && note.top >= 0 && /Sample/.test(note.text), 'the film player says it is only a sample', JSON.stringify(note));
await shot('8-sample-player');
await touch('.p-top .p-btn');
const left = await hashNow();
await backKey();
check(left === '#/title/maya-3d' && await hashNow() === '#/title/ayu', 'after leaving the player, Back goes to the page before, not into the player again', `${left} then ${await hashNow()}`);
await open('#/signup');
await sleep(300);
check(await hashNow() === '#/', 'someone signed in is not shown the sign-up form again', await hashNow());
await page.evaluate(() => toast('Saved'));
check(await page.evaluate(() => document.querySelector('#toast').getBoundingClientRect().bottom <= document.querySelector('.mobile-tabs').getBoundingClientRect().top), 'messages appear above the bottom menu');
await open('#/account?tab=screens');
check((await text('.device')).includes('This phone'), 'the account page calls this device a phone', await text('.device'));
await open('#/account?tab=help');
check((await page.$$('.link-list a')).length === 9, 'every help and policy page can be reached from the account page');
console.log('Movement between pages');
// Which way the new page came in: the page sets this, and the stylesheet animates from it.
const entered = () => page.evaluate(() => { const first = document.querySelector('#app').firstElementChild; return `${document.querySelector('#app').dataset.enter} ${getComputedStyle(first).animationName}`; });
// This computer may itself be set to show fewer animations, which the page respects: ask for the usual setting.
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
await open('#/');
await touch('.mobile-tabs a[href="#/browse/cinema"]');
check(await entered() === 'fade page-fade', 'a section from the bottom menu fades in', await entered());
await page.waitForFunction(() => [...document.querySelectorAll('#app img.art')].filter(i => i.getBoundingClientRect().top < innerHeight).every(i => i.complete && getComputedStyle(i).opacity === '1'), { timeout: 8000 }).then(() => check(true, 'posters fade in once they have loaded, and none stays hidden'), () => check(false, 'posters fade in once they have loaded, and none stays hidden', 'some poster on screen is still invisible'));
await touch('#app a.card');
check(await entered() === 'forward page-forward', 'opening a film slides it in from the right', await entered());
await backKey();
check(await entered() === 'back page-back', 'going back slides the list in from the left', await entered());
await touch('#app a.card');
await touch('.title-page .btn-primary');
check((await entered()).startsWith('fade '), 'the player fades in', await entered());
await backKey(); await backKey();
await open('#/title/maya-3d');
await touch('[data-act=shareTitle]');
// A closed pop-up is gone for the page at once (Back and typing must not reach it), while a copy of it fades away.
const closing = await page.evaluate(() => { closeModal(); return { open: !!document.querySelector('#modal-root').firstElementChild, fading: !!document.querySelector('.modal-back.leaving'), scroll: document.body.style.overflow }; });
await sleep(450);
check(!closing.open && closing.fading && closing.scroll === '' && !(await page.$('.modal-back')), 'a pop-up fades away when it is closed, and leaves nothing behind', JSON.stringify(closing));
const easing = await page.evaluate(() => { ACTIONS.toggleTheme(); return document.documentElement.classList.contains('theme-shift'); });
await sleep(700);
check(easing && await page.evaluate(() => !document.documentElement.classList.contains('theme-shift') && getComputedStyle(document.body).backgroundColor === 'rgb(230, 239, 236)'), 'the colours ease over when the theme changes');
await page.evaluate(() => ACTIONS.toggleTheme());
await sleep(700);
await backKey();
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await touch('#app a.card');
check((await entered()).endsWith(' none'), 'with "remove animations" switched on in the phone, pages simply appear', await entered());
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
await backKey();

console.log('Background brightness');
// How easy words are to read on a background: 4.5 or more is the usual standard for body text.
const readable = () => page.evaluate(() => {
  const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const css = name => { const d = document.createElement('i'); d.style.color = `var(${name})`; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
  const ratio = (a, b) => { const x = lum(css(a)), y = lum(css(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  return { bg: getComputedStyle(document.body).backgroundColor, worst: Math.min(ratio('--text', '--bg'), ratio('--text', '--surface'), ratio('--muted', '--bg'), ratio('--muted', '--surface')).toFixed(2) };
});
const slide = async v => { await page.$eval('[data-input=bgLevel]', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, v); await sleep(500); return readable(); };
await open('#/');
await touch('.avatar');
await touch('#user-menu a[href="#/account?tab=language"]');
check(await hashNow() === '#/account?tab=language' && !!(await page.$('[data-input=bgLevel]')), 'the profile menu has a Settings link', await hashNow());
await open('#/account');
check(await page.$eval('.acct-nav a[href="#/account?tab=language"]', el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }).catch(() => false), 'the Settings tab is on screen without swiping the tab strip sideways');
await touch('.acct-nav a[href="#/account?tab=language"]');
check(!!(await page.$('[data-input=bgLevel]')) && (await text('.acct-nav a.on')) === 'Settings', 'Account has a Settings page with a background brightness slider', await text('.acct-nav a.on'));
const normal = await readable(), darkest = await slide(0);
await shot('9-settings-darkest');
const lightest = await slide(100);
await shot('10-settings-lightest');
const sum = c => c.match(/\d+/g).slice(0, 3).reduce((n, v) => n + Number(v), 0);
check(normal.bg === 'rgb(44, 62, 59)' && sum(darkest.bg) < sum(normal.bg) - 60 && sum(lightest.bg) > sum(normal.bg) + 40, 'the slider makes the background darker and lighter', JSON.stringify([darkest.bg, normal.bg, lightest.bg]));
check(darkest.worst >= 4.5 && lightest.worst >= 4.5, 'words stay easy to read at both ends', JSON.stringify([darkest, lightest]));
await slide(20);
await page.reload({ waitUntil: 'networkidle0' });
check((await readable()).bg !== normal.bg && await page.evaluate(() => store.bgLevel) === 20, 'the choice is kept after closing the app');
await page.evaluate(() => ACTIONS.toggleTheme());
await sleep(700);
const lightDark = await slide(0), lightBright = await slide(100);
check(sum(lightDark.bg) < sum(lightBright.bg) && lightDark.worst >= 4.5 && lightBright.worst >= 4.5, 'it also works in the light theme', JSON.stringify([lightDark, lightBright]));
await page.evaluate(() => ACTIONS.toggleTheme());
await sleep(700);
await touch('[data-act=bgReset]');
check((await readable()).bg === normal.bg && await page.evaluate(() => store.bgLevel) === 50, 'Reset brings the usual background back', (await readable()).bg);
check(outside.length === 0, 'nothing was asked from the internet', outside.join(', '));
check(errors.length === 0, 'no errors on the page', errors.join('\n'));

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
