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
// Links and buttons on screen that a thumb would miss: less than 36 px tall or wide. Boxes to type in are left out.
const small = () => page.evaluate(() => [...document.querySelectorAll('#app a, #app button, #nav a, #nav button, #footer a')].filter(el => {
  const r = el.getBoundingClientRect(), st = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && +st.opacity > 0.05 && !el.closest('[hidden]') && (r.height < 36 || r.width < 36);
}).map(el => `${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`));
// Brings a button to the middle of the screen first, so the tap cannot land on the bottom menu that floats over the page.
const tapMid = async sel => { await page.$eval(sel, el => el.scrollIntoView({ block: 'center' })); await sleep(120); await page.tap(sel); await sleep(280); };
const formSays = form => text(`form[data-form=${form}] .form-err`);
const hasSinhala = s => /[\u0D80-\u0DFF]/.test(s);

console.log('Start');
// A stand-in for the Android side: it notes when the page asks for the bars around it to be coloured,
// and whether the opening screen was still up at that moment.
await page.evaluateOnNewDocument(() => {
  window.barCalls = [];
  window.NexflixApp = { bars: (colour, light) => window.barCalls.push({ colour, light, opening: document.documentElement.classList.contains('nx-loading') }) };
  // The videos that had been asked for by the moment the opening screen went.
  window.addEventListener('nx-opened', () => { window.videosAtOpen = performance.getEntriesByType('resource').filter(e => e.name.endsWith('.mp4')).length + document.querySelectorAll('video').length; });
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

console.log('A new customer on the first page');
check((await small()).length === 0, 'welcome page: every link and button is big enough to tap', (await small()).join(' | '));
await page.tap('form[data-form=landingSignup] button');
await sleep(300);
check((await formSays('landingSignup')).includes('Enter your email') && await page.evaluate(() => location.hash) === '#/welcome', '"Start free trial" with no email says what is missing', await formSays('landingSignup'));
await page.type('#landing-email', 'nimal@');
check((await formSays('landingSignup')) === '', 'the message goes away when the customer starts typing', await formSays('landingSignup'));
await page.tap('form[data-form=landingSignup] button');
await sleep(300);
check((await formSays('landingSignup')).includes('name@example.com') && await page.evaluate(() => location.hash) === '#/welcome', 'a half-typed email is explained', await formSays('landingSignup'));
await shot('1b-welcome-email-message');
await page.$eval('#landing-email', i => { i.value = ''; });
await page.type('#landing-email', email);
await page.tap('form[data-form=landingSignup] button');
await at('#/signup');
check(await page.$eval('form[data-form=signup] input[name=email]', i => i.value) === email, 'a full email goes on to sign-up, already filled in');
check((await small()).length === 0, 'sign-up page: every link and button is big enough to tap', (await small()).join(' | '));
await open('#/login');
await page.tap('form[data-form=login] button');
await sleep(300);
check((await formSays('login')).includes('Enter your email'), 'sign-in with empty boxes says what is missing', await formSays('login'));
check((await small()).length === 0, 'sign-in page: every link and button is big enough to tap', (await small()).join(' | '));

console.log('Sign up and start the free trial');
await open('#/signup');
await page.type('form[data-form=signup] input[name=name]', 'Test Viewer');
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
check((await small()).length === 0, 'plans page: every link and button is big enough to tap', (await small()).join(' | '));
// Voucher: the app's test code is not shown to customers, and an empty box is explained.
await tapMid('.pay-opt[data-m=voucher]');
check(!/NXF-DEMO|Test code/i.test(await text('#pay-panel')), 'the voucher screen does not show the test code', await text('#pay-panel .field-hint'));
await tapMid('form[data-form=voucher] button');
check((await formSays('voucher')).includes('voucher code'), 'an empty voucher box says what is missing', await formSays('voucher'));
// Dialog: a wrong number is explained, and the code screen has a way back.
await tapMid('.pay-opt[data-m=dialog]');
await page.type('form[data-form=dialogStart] input[name=phone]', '12345');
await tapMid('form[data-form=dialogStart] button');
check((await formSays('dialogStart')).includes('0771234567') && !(await page.$('form[data-form=dialogOtp]')), 'a wrong Dialog number is explained', await formSays('dialogStart'));
await page.$eval('form[data-form=dialogStart] input[name=phone]', i => { i.value = ''; });
await page.type('form[data-form=dialogStart] input[name=phone]', '0771234567');
await tapMid('form[data-form=dialogStart] button');
await page.waitForSelector('form[data-form=dialogOtp]');
const wayBack = await page.$('#pay-panel [data-act=payRestart]');
check(!!wayBack, 'the Dialog code screen has a way back to the other ways to pay');
if (wayBack) await tapMid('#pay-panel [data-act=payRestart]');
else await page.evaluate(() => { checkout = { method: 'dialog', stage: 'choose' }; repaintPay(); });
check((await page.$$('.pay-opt')).length === 3, 'and it brings the three ways to pay back');
// Card: the app takes no card. It says so in plain words and has one button to go on. The tester's
// choices (approved, pending, declined) stay on the website only.
await tapMid('.pay-opt[data-m=card]');
await submit('cardStart');
await page.waitForSelector('[data-act=gwResult][data-r=ok]');
const cardStep = await page.$eval('#pay-panel', p => ({ words: p.textContent.trim().replace(/\s+/g, ' '), buttons: p.querySelectorAll('button').length }));
check(cardStep.buttons === 1 && /no money is taken/i.test(cardStep.words) && !/simulator|demo|Declined|pending/i.test(cardStep.words), 'the card step says no money is taken and has one button', JSON.stringify(cardStep));
await page.click('[data-act=gwResult][data-r=ok]');
await at('#/');
check(await page.evaluate(() => store.sub.status === 'trial' && hasAccess() && store.payments.length === 1 && store.payments[0].status === 'trial' && store.payments[0].amount === 0), 'the 7-day trial starts and nothing is charged', await page.evaluate(() => JSON.stringify(store.payments)));
check((await call('membership/start', { method: 'card' })).error === 'already', 'a second start is refused');
await page.waitForSelector('.hero');
await shot('3-home');

console.log('Closing and opening the app');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.videosAtOpen !== undefined);
check(await page.evaluate(() => window.videosAtOpen) === 0, 'no video is loaded while the app is opening');
await page.waitForSelector('.hero-slide');
check(await page.evaluate(() => [...document.querySelectorAll('.hero-slide')].every((s, i) => [...s.querySelectorAll('img.art')].every(img => (img.loading === 'lazy') === (i > 0)))), 'the opening screen waits for the first banner picture only');
await page.waitForFunction(() => [...document.querySelectorAll('.hero-slide img.art')].every(img => img.complete && img.naturalWidth > 0), { timeout: 8000 }).then(() => check(true, 'the other banner pictures still arrive'), () => check(false, 'the other banner pictures still arrive', 'a banner picture never arrived'));
// This computer may be set to show fewer animations, which also switches trailers off: ask for the usual setting.
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
// A trailer asked for while the opening screen is still up waits until it has gone.
const held = await page.evaluate(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const slide = [...document.querySelectorAll('.hero-slide')].find(s => getTitle(s.dataset.id).trailer), host = slide.querySelector('.hero-art');
  if (heroTrailer) heroTrailer.stop();
  document.documentElement.classList.add('nx-loading');
  const tr = playTrailer(host, getTitle(slide.dataset.id), { delay: 50 });
  await wait(400);
  const during = !!host.querySelector('video');
  document.documentElement.classList.remove('nx-loading');
  window.dispatchEvent(new Event('nx-opened'));
  await wait(400);
  const after = !!host.querySelector('video');
  tr.stop();
  return { during, after };
});
check(!held.during && held.after, 'the banner trailer starts only after the opening screen has gone', JSON.stringify(held));
await page.emulateMediaFeatures([]);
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
check(/couldn.t reset/.test(await formSays('reset')) && !/no account/i.test(await formSays('reset')), 'reset: an unknown email gets a message that does not say whether an account exists', await formSays('reset'));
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
const noSinhala = await page.evaluate(() => allTitles().filter(ti => !/[\u0D80-\u0DFF]/.test(synOf(ti))).map(ti => ti.id));
check(noSinhala.length === 0, 'in Sinhala, every film and teledrama has a Sinhala description', noSinhala.join(', '));
await open('#/');
await page.waitForSelector('.hero-slide.on .hero-syn');
check(hasSinhala(await text('.hero-slide.on .hero-syn')), 'the home page banner shows it', await text('.hero-slide.on .hero-syn'));
await shot('6b-home-si');
const plainPages = [];
for (const p of ['about', 'help', 'contact', 'terms', 'privacy', 'refunds', 'cookies', 'copyright', 'ratings']) { await open('#/info/' + p); if (!hasSinhala(await text('.page-sub'))) plainPages.push(p); }
check(plainPages.length === 0, 'and the help and policy pages are in Sinhala too', plainPages.join(', '));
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
// Player menus, opened with taps.
await touch('#p-settings');
check((await page.$$('#p-panel-slot [data-sub]')).length === 3 && (await page.$$('#p-panel-slot [data-q]')).length === 5, 'the subtitles and quality menu opens');
await touch('#p-panel-slot [data-q="720"]');
check(await page.evaluate(() => store.quality === '720' && !document.querySelector('#p-panel-slot .p-panel')), 'choosing a quality saves it and closes the menu');
check(await page.evaluate(() => { const tt = document.querySelector('#toast'); return !tt.hidden && tt.getBoundingClientRect().bottom <= document.querySelector('.p-ctrls').getBoundingClientRect().top; }), 'the message about it does not cover the player buttons');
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
const tooSmall = [];
for (const h of ['#/account?tab=language', '#/account?tab=payments', '#/account?tab=voucher', '#/account']) { await open(h); tooSmall.push(...(await small()).map(x => `${h}: ${x}`)); }
check(tooSmall.length === 0, 'account pages: every link and button is big enough to tap', tooSmall.join(' | '));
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
console.log('Second customer check: a new account on a small phone');
const phone = (width, height) => page.setViewport({ width, height, isMobile: true, hasTouch: true });
const tapIf = async sel => { if (!(await page.$(sel))) return false; await tapMid(sel); return true; };
const redraw = async () => { await page.evaluate(() => route(true)); await sleep(350); };
const reopen = async () => { await page.reload({ waitUntil: 'networkidle0' }); await page.waitForFunction(() => !document.getElementById('nx-loader') && document.querySelector('#app').firstElementChild); await sleep(300); };
await page.evaluate(async () => { await ACTIONS.signOut(); Object.assign(store, { lang: 'en', theme: 'dark', bgLevel: 50, country: 'LK', subLang: 'si' }); save(); applyPrefs(); });
await sleep(500);
const email2 = `second-${Date.now()}@example.com`;
await call('signup', { name: 'Second Viewer', email: email2, password: 'rain over the hills', country: 'LK' });
await call('membership/start', { method: 'card' });
await page.evaluate(async () => { await refreshAccount(); renderChrome(true); });
await phone(360, 640);
await open('#/account?tab=screens');
check(!(await page.$('[data-act=simStream]')), 'the app does not show the test-only "start a stream" button');
await open('#/account?tab=payments');
const payFit = await page.evaluate(() => {
  const leaves = [...document.querySelectorAll('.acct-main > .panel *')].filter(e => !e.children.length && e.textContent.trim() && e.getBoundingClientRect().width > 0);
  return { off: leaves.filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.textContent.trim()), reference: leaves.some(e => e.textContent.trim() === store.payments[0].ref), sideways: !!document.querySelector('.acct-main .table-wrap') && document.querySelector('.acct-main .table-wrap').scrollWidth > document.querySelector('.acct-main .table-wrap').clientWidth + 1 };
});
check(payFit.reference && payFit.off.length === 0 && !payFit.sideways, 'on a phone every part of a payment is on the screen, with its reference', JSON.stringify(payFit));
await shot('10-payments-phone');

// The player on a small phone, upright and sideways.
const subsGap = async () => {
  await page.waitForFunction(() => document.querySelector('#p-subs span'), { timeout: 9000 }).catch(() => {});
  if (!(await page.$('#player'))) return null;
  await page.evaluate(() => document.querySelector('#player').dispatchEvent(new Event('touchstart')));
  await sleep(350);
  return page.evaluate(() => { const s = document.querySelector('#p-subs span'); return s ? Math.round(document.querySelector('.p-scrub').getBoundingClientRect().top - s.getBoundingClientRect().bottom) : null; });
};
await open('#/watch/wes/1/1');
await page.waitForSelector('#p-settings');
const buttons = await page.$$eval('.p-ctrls .p-btn', bs => bs.map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), r.left >= 0 && r.right <= innerWidth]; }));
check(buttons.length === 8 && buttons.every(b => b[0] >= 38 && b[1] >= 40 && b[2]), 'on a small phone every player button is wide enough for a thumb', JSON.stringify(buttons));
check(await page.$eval('#p-clock', c => { const r = c.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; }), 'and the clock is still on the screen');
const upright = await subsGap();
check(upright !== null && upright >= 0, 'subtitles stay above the seek bar', String(upright));
await shot('11-player-phone');
await touch('#p-settings');
const menuOpen = !!(await page.$('#p-panel-slot .p-panel')), backAnswer = await backKey();
check(menuOpen && backAnswer === 'stay' && /^#\/watch\//.test(await hashNow()) && !(await page.$('#p-panel-slot .p-panel')), 'Back closes the player menu and the video stays', `${menuOpen} ${backAnswer} ${await hashNow()}`);
if (!(await page.$('#player'))) await open('#/watch/wes/1/1');
await phone(800, 360);
await sleep(300);
const sideways = await subsGap();
check(sideways !== null && sideways >= 0, 'with the phone held sideways too', String(sideways));
await shot('12-player-sideways');
await phone(360, 640);

// Top 10: each big number shows beside its poster.
await open('#/new');
const ranks = await page.$$eval('.rank-card', cs => cs.slice(0, 3).map(c => { const n = c.querySelector('.rank-num').getBoundingClientRect(), p = c.querySelector('.rank-poster').getBoundingClientRect(); return Math.round(((n.right - p.left) / n.width) * 100); }));
check(ranks.length === 3 && ranks[0] <= 5 && ranks.every(h => h <= 25), 'the Top 10 numbers are not hidden behind their posters (number 1 least of all)', `hidden % of each: ${ranks.join(', ')}`);
check((await text('.page-title')) === 'New & popular', 'the page is called New & popular, as it lists nothing that is coming', await text('.page-title'));
await shot('13-top10');

// Large text on the phone (Android makes the app's words bigger too): the bottom menu still fits its words.
const cutTabs = () => page.evaluate(() => {
  const tabs = [...document.querySelectorAll('.mobile-tabs a')];
  const size = parseFloat(getComputedStyle(tabs[0]).fontSize);
  tabs.forEach(a => { a.style.fontSize = size * 1.3 + 'px'; });
  const cut = tabs.filter(a => a.scrollWidth > a.clientWidth + 1).map(a => a.textContent.trim());
  const wide = document.querySelector('.mobile-tabs').scrollWidth > innerWidth + 1;
  tabs.forEach(a => { a.style.fontSize = ''; });
  return cut.concat(wide ? ['the menu is wider than the screen'] : []);
});
const cutEn = await cutTabs();
await page.evaluate(() => { store.progress.wes = { s: 1, e: 1, pos: 100, dur: 1860, ts: Date.now(), done: false }; ACTIONS.toggleLang(); });
await open('#/');
await sleep(300);
const cutSi = await cutTabs();
check(cutEn.length === 0 && cutSi.length === 0, 'with large text the bottom menu still shows every word', JSON.stringify([cutEn, cutSi]));
const leftTag = await page.$eval('.card.has-progress .card-tag', el => { const r = el.getBoundingClientRect(), c = el.closest('.card').getBoundingClientRect(); return { h: Math.round(r.height), inside: r.right <= c.right - 2, words: el.textContent }; }).catch(() => null);
check(leftTag && leftTag.h <= 24 && leftTag.inside, 'in Sinhala the "time left" label is one short line on the poster', JSON.stringify(leftTag));
const bigTag = await page.$eval('.card.has-progress .card-tag', el => {
  el.style.fontSize = parseFloat(getComputedStyle(el).fontSize) * 1.3 + 'px';
  const r = el.getBoundingClientRect(), c = el.closest('.card').getBoundingClientRect();
  const out = { cut: [el, ...el.querySelectorAll('*')].some(x => x.scrollWidth > x.clientWidth + 1), inside: r.right <= c.right - 2 && r.left >= c.left, words: el.textContent };
  el.style.fontSize = '';
  return out;
}).catch(() => null);
check(bigTag && !bigTag.cut && bigTag.inside && /29|30|31/.test(bigTag.words), 'with large text that label keeps all its words (it may take two lines)', JSON.stringify(bigTag));
await shot('14-home-si-phone');
await page.evaluate(() => { delete store.progress.wes; ACTIONS.toggleLang(); });

console.log('Search, My List, name and password');
const found = q => page.evaluate(q => searchTitles(q).map(x => x.id), q);
check((await found('thriller')).includes('maya-3d') && (await found('ත්‍රාසජනක')).includes('maya-3d'), 'search finds films by type, in English or Sinhala', JSON.stringify(await found('thriller')));
check((await found('hemal')).includes('the-wife') && (await found('Donald Jayantha')).includes('pravegaya'), 'by an actor or a director', JSON.stringify(await found('hemal')));
check((await found('gangster')).includes('the-wife') && (await found('2016')).includes('maya-3d'), 'by a word in the description, or the year', JSON.stringify([await found('gangster'), await found('2016')]));
check((await found('maya'))[0] === 'maya-3d' && (await found('wes'))[0] === 'wes' && (await found('zzzz')).length === 0, 'a name still comes first, and nonsense finds nothing', JSON.stringify([await found('maya'), await found('wes'), await found('zzzz')]));
await open('#/search?q=thriller');
check(!!(await page.$('.top-result')), 'the search page shows them');

await open('#/title/maya-3d');
const hasListBtn = await tapIf('[data-act=toggleList]');
await sleep(300);
check(hasListBtn && await page.evaluate(() => !!store.list['maya-3d'] && document.querySelector('[data-act=toggleList]').getAttribute('aria-pressed') === 'true'), 'a film page has a My List button, and a tap saves the film');
await open('#/');
check(!!(await page.$('#row-list [data-card="maya-3d"]')), 'the home page then has a My List row with it');
await shot('15-my-list');
await reopen();
check(await page.evaluate(() => !!(store.list && store.list['maya-3d'])) && !!(await page.$('#row-list [data-card="maya-3d"]')), 'My List is kept when the app is closed and opened');
await open('#/title/maya-3d');
await tapIf('[data-act=toggleList]');
await sleep(300);
await open('#/');
check(await page.evaluate(() => store.list && !store.list['maya-3d']) && !(await page.$('#row-list')), 'a second tap takes the film off the list');
check((await call('mylist', { title_id: 'No Such Film!', on: true })).failed === 'bad_title', 'a made-up film name is refused');

await open('#/account');
const hasNameBtn = await tapIf('[data-act=editName]');
check(hasNameBtn && await page.$eval('form[data-form=profileName] input[name=name]', i => i.value).catch(() => '') === 'Second Viewer', 'the account page can change the name, starting from the name now');
if (hasNameBtn) {
  await page.$eval('form[data-form=profileName] input[name=name]', i => { i.value = ''; });
  await submit('profileName');
  check(/name/i.test(await formSays('profileName')), 'an empty name is explained', await formSays('profileName'));
  await page.type('form[data-form=profileName] input[name=name]', 'Nimal Perera');
  await submit('profileName');
  await sleep(500);
}
check(await page.evaluate(() => store.user.name === 'Nimal Perera' && !document.querySelector('.modal') && document.querySelector('.kv').textContent.includes('Nimal Perera') && document.querySelector('.avatar').textContent === 'N'), 'the new name is saved and shown');
const hasPassBtn = await tapIf('[data-act=editPassword]');
check(hasPassBtn && !!(await page.$('form[data-form=changePassword] input[name=current]')), 'the account page can change the password');
if (hasPassBtn) {
  await page.type('form[data-form=changePassword] input[name=current]', 'not my password');
  await page.type('form[data-form=changePassword] input[name=password]', 'a second long password');
  await submit('changePassword');
  await page.waitForFunction(() => document.querySelector('form[data-form=changePassword] .form-err').textContent, { timeout: 5000 }).catch(() => {});
  check(/current password/i.test(await formSays('changePassword')), 'a wrong current password is refused, in plain words', await formSays('changePassword'));
  await page.$eval('form[data-form=changePassword] input[name=current]', i => { i.value = ''; });
  await page.type('form[data-form=changePassword] input[name=current]', 'rain over the hills');
  await submit('changePassword');
  await page.waitForFunction(() => !document.querySelector('.modal'), { timeout: 5000 }).catch(() => {});
}
check(await page.evaluate(() => !document.querySelector('.modal') && !!store.user), 'the right one is accepted, and the person stays signed in');
await reopen();
check(await page.evaluate(() => store.user && store.user.name === 'Nimal Perera'), 'the name is kept when the app is closed and opened');
await call('logout', {});
check((await call('login', { email: email2, password: 'rain over the hills' })).failed === 'bad_login', 'the old password no longer works');
check(!!(await call('login', { email: email2, password: 'a second long password' })).user, 'and the new one does');
await page.evaluate(async () => { await refreshAccount(); renderChrome(true); });

console.log('A week later: the free trial has ended');
await page.evaluate(async () => {
  const d = JSON.parse(localStorage.getItem('nexflix.device.v1'));
  d.subs[store.user.id].period_end = Date.now() - 3600000;
  localStorage.setItem('nexflix.device.v1', JSON.stringify(d));
  await refreshAccount();
});
await open('#/account');
await redraw();
const endedLine = await text('.acct-summary p');
check(/^Ended on \d/.test(endedLine) && !/on on/.test(endedLine), 'the account page says when it ended, in good English', endedLine);
await open('#/');
await redraw();
const endedBar = await text('.notice-bar span');
check(/ended/i.test(endedBar) && !/free trial/i.test(endedBar), 'the home page does not offer the free trial a second time', endedBar);
await shot('16-trial-ended');
await page.evaluate(() => ACTIONS.signOut());
await sleep(600);
check((await call('mylist', { title_id: 'maya-3d', on: true })).failed === 'signed_out', 'nobody signed out can change a list');
await open('#/welcome');
const faqWords = await text('.faq');
check(faqWords.length > 100 && !/footer/i.test(faqWords), 'the welcome page does not point to a country switch the app does not have', faqWords.slice(-160));
await phone(412, 915);

check(outside.length === 0, 'nothing was asked from the internet', outside.join(', '));
check(errors.length === 0, 'no errors on the page', errors.join('\n'));

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
