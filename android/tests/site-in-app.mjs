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
await page.tap('form[data-form=login] button:not([type=button])');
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
await page.evaluate(() => (ACTIONS.signOutNow || ACTIONS.signOut)());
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
await page.evaluate(() => (ACTIONS.signOutNow || ACTIONS.signOut)());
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
for (const p of ['about', 'help', 'contact', 'terms', 'privacy', 'refunds', 'copyright', 'ratings']) { await open('#/info/' + p); if (!hasSinhala(await text('.page-sub'))) plainPages.push(p); }
check(plainPages.length === 0, 'and the help and policy pages are in Sinhala too', plainPages.join(', '));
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
await page.evaluate(() => ACTIONS.editName());
await sleep(400);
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
await open('#/account?tab=help');
check((await page.$$('.link-list a')).length === 8, 'every help and policy page can be reached from the account page');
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
await page.evaluate(() => ACTIONS.editName());
await sleep(400);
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
await page.evaluate(async () => { await (ACTIONS.signOutNow || ACTIONS.signOut)(); Object.assign(store, { lang: 'en', theme: 'dark', bgLevel: 50, country: 'LK', subLang: 'si' }); save(); applyPrefs(); });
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

console.log('Third customer check: messages, search, rows on the home page, the player');
await open('#/account');
const msg = await page.evaluate(() => { toast('Your new password is saved'); const el = document.querySelector('#toast'), r = el.getBoundingClientRect(); return { taps: getComputedStyle(el).pointerEvents, h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) }; });
check(msg.taps === 'none', 'a message at the bottom lets taps through to the buttons under it', JSON.stringify(msg));
check(msg.h <= 50 && msg.left >= 8 && msg.right <= 352, 'and a short message stays on one line', JSON.stringify(msg));

await open('#/search?q=wes');
await page.waitForFunction(() => { const i = document.querySelector('.top-result .tr-art img'); return i && i.complete && i.naturalWidth > 0; });
const topHit = await page.evaluate(() => { const i = document.querySelector('.top-result .tr-art img'), r = i.getBoundingClientRect(), n = document.querySelector('.top-result h2').getBoundingClientRect(); return { shown: +(r.width / r.height).toFixed(2), real: +(i.naturalWidth / i.naturalHeight).toFixed(2), nameBottom: Math.round(n.bottom) }; });
check(Math.abs(topHit.shown - topHit.real) < 0.06, 'the top search result shows its whole poster, not a slice of it', JSON.stringify(topHit));
check(topHit.nameBottom <= 410, 'and its name is high enough to read while the keyboard is open', JSON.stringify(topHit));
await shot('17-search-top-result');
await open('#/search');
const ideas = await page.$$eval('[data-act=searchIdea]', bs => bs.map(b => b.textContent.trim()));
check(ideas.length >= 4 && ideas.includes('Thriller'), 'the empty search page offers kinds of film to tap', ideas.join(', '));
await shot('18-search-ideas');
if (ideas.length) { await tapMid('[data-act=searchIdea]'); await sleep(500); }
check(await page.evaluate(() => !!document.querySelector('.top-result') && document.querySelector('#search-page').value.length > 2), 'a tap on one shows its films');

await open('#/title/wes');
check(!(await page.$('[data-act=shareTitle]')), 'the app has no Share button while the website is closed to visitors');
const badges = () => page.$$eval('.rating', els => els.filter(el => el.getBoundingClientRect().width > 0).map(el => el.textContent.trim()));
const filmBadges = await badges();
await open('#/');
await page.waitForSelector('.hero');
check(![...filmBadges, ...(await badges())].includes('NR'), 'no film wears an "NR" badge', JSON.stringify(filmBadges));
const strayDots = await page.$$eval('.hero-slide.on .hero-meta > span', spans => spans.filter((el, i) => i > 0 && getComputedStyle(el, '::before').content.includes('·') && el.offsetTop > spans[i - 1].offsetTop + 4).map(el => el.textContent.trim()));
check(strayDots.length === 0, 'and no line of film details starts with a stray dot', strayDots.join(' | '));

for (const id of ['wes', 'maya-3d', 'ayu']) await call('mylist', { title_id: id, on: true });
await call('progress', { rows: [{ title_id: 'koombiyo', season: 1, episode: 1, pos: 300, dur: 1800, done: false, updated_at: Date.now() }] });
await page.evaluate(() => refreshAccount());
await redraw();
const shapes = await page.$$eval('#row-list .card', cs => cs.map(c => { const r = c.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }));
check(shapes.length === 3 && new Set(shapes).size === 1, 'every card in My List has the same shape', shapes.join(' '));
const crosses = await page.$$eval('#row-list [data-act=dropCard]', bs => bs.map(b => { const r = b.getBoundingClientRect(); return [b.dataset.id, Math.round(r.width), Math.round(r.height)]; }));
check(crosses.length === 3 && crosses.every(c => c[1] >= 36 && c[2] >= 36), 'each has a cross big enough to tap', JSON.stringify(crosses));
await page.$eval('#row-list', el => el.scrollIntoView({ block: 'center' }));
await shot('19-my-list-crosses');
if (crosses.length) await tapMid('#row-list [data-act=dropCard][data-id="maya-3d"]');
await sleep(500);
check(await page.evaluate(() => !store.list['maya-3d'] && !!store.list.wes && !document.querySelector('#row-list [data-card="maya-3d"]') && !!document.querySelector('.hero')), 'the cross takes that film off My List, and the home page stays');
const contCross = '#row-continue [data-act=dropCard][data-id=koombiyo]';
const hasContCross = !!(await page.$(contCross));
check(hasContCross, 'Continue watching has the cross too');
if (hasContCross) { await tapMid(contCross); await sleep(500); }
await reopen();
check(await page.evaluate(() => !store.progress.koombiyo && !store.list['maya-3d'] && !!store.list.wes), 'both stay gone after the app is closed and opened', await page.evaluate(() => JSON.stringify([Object.keys(store.progress), Object.keys(store.list)])));

await call('membership/cancel', { reason: 'price' });
await page.evaluate(() => refreshAccount());
await open('#/');
await redraw();
const endNote = await text('.notice-bar span');
const hasRestart = !!(await page.$('.notice-bar [data-act=restart]'));
check(/ends on \d/.test(endNote) && hasRestart, 'after cancelling, the home page says when the membership ends and offers to restart it', endNote);
await shot('20-cancelled-note');
if (hasRestart) { await tapMid('.notice-bar [data-act=restart]'); await sleep(800); }
check(await page.evaluate(() => hasAccess() && store.sub.status !== 'cancelled' && !document.querySelector('.notice-bar') && !!document.querySelector('.hero')), 'Restart there brings it back, and the note goes', await page.evaluate(() => store.sub.status + ' ' + location.hash));

await open('#/watch/wes/1/1');
await page.waitForFunction(() => document.querySelector('#player.playing'));
check((await page.$eval('.p-top', el => getComputedStyle(el).backgroundImage)).includes('gradient'), 'the film name in the player has a dark fade behind it');
await page.waitForFunction(() => document.querySelector('#player.idle'), { timeout: 6000 }).catch(() => {});
const finger = async (x, y) => { await page.touchscreen.tap(x, y); };
const clockSecs = () => page.$eval('#p-clock', c => { const p = c.textContent.split(' / ')[0].split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; });
const wasHidden = await page.$eval('#player', p => p.classList.contains('idle'));
await finger(180, 250); await sleep(600);
const firstTap = await page.$eval('#player', p => p.className);
check(wasHidden && /playing/.test(firstTap) && !/idle/.test(firstTap), 'with the buttons hidden, the first tap on the picture only shows them', `${wasHidden} ${firstTap}`);
await finger(180, 250); await sleep(600);
check(await page.$eval('#player', p => p.classList.contains('paused')), 'the next tap pauses');
await finger(180, 250); await sleep(600);
const t1 = await clockSecs();
await finger(300, 250); await sleep(90); await finger(300, 250); await sleep(700);
const t2 = await clockSecs();
check(t2 - t1 >= 9 && t2 - t1 <= 13 && await page.$eval('#player', p => p.classList.contains('playing')), 'a double tap on the right jumps 10 seconds ahead, and the film keeps playing', `${t1} -> ${t2}`);
await finger(60, 250); await sleep(90); await finger(60, 250); await sleep(700);
const t3 = await clockSecs();
check(t2 - t3 >= 7 && t2 - t3 <= 10, 'and on the left, 10 seconds back', `${t2} -> ${t3}`);
await tapMid('#p-settings');
const speeds = await page.$$eval('#p-panel-slot [data-speed]', bs => bs.map(b => b.dataset.speed));
check(speeds.length >= 4 && speeds.includes('1.5') && speeds.includes('0.75'), 'the player menu has a speed choice', speeds.join(' '));
await shot('21-player-speed');
if (speeds.includes('1.5')) await page.$eval('#p-panel-slot [data-speed="1.5"]', b => b.click());
await page.evaluate(() => closePlayerPanel());
await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 3000 }).catch(() => {});
const s1 = await clockSecs(); await sleep(6000); const s2 = await clockSecs();
check(s2 - s1 >= 8 && s2 - s1 <= 10, 'at 1.5x, six seconds of waiting plays nine seconds of film', `${s1} -> ${s2}`);
await page.evaluate(() => { store.speed = 1; save(); });
await backKey();

await open('#/account');
await tapMid('[data-act=editPassword]');
const eyes = await page.$$('form[data-form=changePassword] [data-act=togglePw]');
check(eyes.length === 2, 'each password box has a button to show what was typed', String(eyes.length));
await page.type('form[data-form=changePassword] [name=current]', 'seen');
if (eyes.length) { await eyes[0].tap(); await sleep(250); }
const shownAs = await page.$eval('form[data-form=changePassword] [name=current]', i => `${i.type}:${i.value}`);
if (eyes.length) { await eyes[0].tap(); await sleep(250); }
check(shownAs === 'text:seen' && await page.$eval('form[data-form=changePassword] [name=current]', i => i.type) === 'password', 'a tap shows the password, another hides it, and the box stays open', shownAs);
await shot('22-show-password');
await page.evaluate(() => closeModal());
await sleep(350);

console.log('Fourth customer check: labels, Sinhala banner, help pages, player menu, passwords, undo, likes');
// If an older build let one of these checks change who is signed in, the second viewer signs back in so the later checks still run.
const backIn = async () => { if (await page.evaluate(email => !store.user || store.user.email !== email, email2)) await page.evaluate(async email => { try { await api('logout', {}); } catch (e) { /* was signed out */ } applyAccount(await api('login', { email, password: 'a second long password', remember: true })); renderChrome(true); }, email2); };
await page.evaluate(async () => {
  for (const id of ['wes', 'ayu']) await api('mylist', { title_id: id, on: true });
  await api('progress', { rows: [{ title_id: 'wes', season: 1, episode: 1, pos: 400, dur: 1860, done: false, updated_at: Date.now() }] });
  await refreshAccount();
});
await open('#/account'); await open('#/'); await sleep(300);
const labels = await page.evaluate(() => [...document.querySelectorAll('#row-continue .card')].map(c => {
  const t = c.querySelector('.card-tag'), x = c.nextElementSibling; if (!t || !x || !x.matches('.card-x')) return 'no label or cross';
  const a = t.getBoundingClientRect(), b = x.getBoundingClientRect(), k = c.getBoundingClientRect();
  const under = a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom, inside = a.left >= k.left && a.right <= k.right + 1 && a.top >= k.top && a.bottom <= k.bottom + 1;
  return under ? 'under the cross' : inside ? 'ok' : 'outside the card';
}));
check(labels.length > 0 && labels.every(l => l === 'ok'), 'the "minutes left" label is not hidden under the cross', labels.join(', '));
await page.$eval('#row-continue', el => el.scrollIntoView({ block: 'center' })); await sleep(200);
await shot('25-label-and-cross');

await page.evaluate(() => { window.scrollTo(0, 0); ACTIONS.toggleLang(); }); await sleep(500);
const banner = await page.evaluate(() => [...document.querySelectorAll('.hero-slide')].map(s => {
  const pic = s.querySelector('.hero-art').getBoundingClientRect(), body = s.querySelector('.hero-body').getBoundingClientRect(), play = s.querySelector('.hero-cta a').getBoundingClientRect();
  return { name: s.querySelector('.hero-name').textContent.trim(), over: Math.round(pic.bottom - body.top), playBottom: Math.round(play.bottom), slideBottom: Math.round(s.getBoundingClientRect().bottom) };
}));
check(banner.length > 1 && banner.every(b => b.over <= 2), 'in Sinhala, the banner words sit under the picture, not on it', JSON.stringify(banner));
check(banner.every(b => b.playBottom <= b.slideBottom), 'and the Play button stays inside the banner', JSON.stringify(banner));
await shot('26-banner-sinhala');
await page.evaluate(() => ACTIONS.toggleLang()); await sleep(400);
const bannerEn = await page.evaluate(() => [...document.querySelectorAll('.hero-slide')].map(s => Math.round(s.querySelector('.hero-art').getBoundingClientRect().bottom - s.querySelector('.hero-body').getBoundingClientRect().top)));
check(bannerEn.every(o => o <= 2), 'the same in English', bannerEn.join(' '));

const infoBad = [];
for (const p of ['help', 'contact', 'terms', 'privacy', 'refunds', 'copyright', 'ratings', 'about']) {
  await open('#/info/' + p);
  const words = await text('#app');
  if (/placeholder|lawyer/i.test(words) || words.length < 60) infoBad.push(`${p}: ${words.slice(0, 70)}`);
}
check(infoBad.length === 0, 'no help or policy page shows "Placeholder" to a customer', infoBad.join(' | '));
await open('#/info/help');
const helpPage = await page.evaluate(() => ({ questions: document.querySelectorAll('.help-q').length, words: document.querySelector('#app').textContent }));
check(helpPage.questions >= 6 && /double tap/i.test(helpPage.words) && /my list/i.test(helpPage.words), 'the Help page answers real questions about the app', `${helpPage.questions} questions`);
await shot('27-help');
await open('#/account?tab=help');
check(!(await page.$('#app a[href="#/info/cookies"]')) && !!(await page.$('#app a[href="#/info/help"]')), 'the app, which keeps no cookies, lists no Cookies page');
check(!(await page.$('.acct-nav a[href*="tab=screens"]')), 'Account in the app has no "Screens in use" tab');
await open('#/account?tab=screens');
check(!/screens at once/i.test(await text('#app')), 'and its old address shows the membership page instead');
await open('#/account?tab=language');
check(!!(await page.$('select[data-change=setAutoNext]')), 'Settings has a switch for playing the next episode by itself');

await open('#/search');
const hint = await page.$eval('#search-page', i => i.placeholder);
check(/actor/i.test(hint), 'the search box says it also finds actors and kinds of film', hint);

check((await call('signup', { name: 'Easy', email: `easy-${Date.now()}@example.com`, password: '12345678' })).failed === 'easy_password', '"12345678" is refused as a password');
await backIn();
const easy = [];
for (const pw of ['        ', 'password', 'aaaaaaaa', 'Password1', 'qwertyui']) easy.push(`${pw}=${(await call('password', { current: 'x', password: pw })).failed}`);
check(easy.every(e => e.endsWith('=easy_password')), 'so are eight spaces, "password" and one letter repeated', easy.join(' '));
check((await call('password', { current: 'x', password: 'short' })).failed === 'weak_password' && (await call('password', { current: 'x', password: 'rain over the hills' })).failed === 'bad_current', 'a short one still gets its own message, and a good one is let through');
await open('#/account');
await tapMid('[data-act=editPassword]');
await page.type('form[data-form=changePassword] [name=current]', 'anything'); await page.type('form[data-form=changePassword] [name=password]', '12345678');
await submit('changePassword'); await sleep(700);
check(/easy/i.test(await formSays('changePassword')), 'the message says the password is too easy', await formSays('changePassword'));
await page.evaluate(() => closeModal()); await sleep(300);

await page.evaluate(() => ACTIONS.toggleMenu()); await sleep(200);
await page.tap('#user-menu [data-act=signOut]'); await sleep(500);
const asked = await page.evaluate(() => ({ box: !!document.querySelector('.modal [data-act=signOutNow]'), signedIn: !!store.user }));
check(asked.box && asked.signedIn, 'Sign out asks first', JSON.stringify(asked));
await shot('28-sign-out-asks');
await backKey();
check(await page.evaluate(() => !document.querySelector('.modal') && !!store.user), 'Back closes the question and the person stays signed in');
await backIn();

await open('#/account'); await open('#/'); await sleep(300);
await tapMid('#row-list [data-act=dropCard][data-id=ayu]');
const undo = await page.evaluate(() => { const b = document.querySelector('#toast [data-act=toastAct]'); return { button: !!b, words: b ? b.textContent.trim() : '', taps: b ? getComputedStyle(b).pointerEvents : '', gone: !store.list.ayu }; });
check(undo.button && /undo/i.test(undo.words) && undo.taps !== 'none' && undo.gone, 'after a cross, the message offers Undo', JSON.stringify(undo));
await shot('29-undo');
if (undo.button) { await page.tap('#toast [data-act=toastAct]'); await sleep(700); }
check(await page.evaluate(() => !!store.list.ayu && !!document.querySelector('#row-list [data-card=ayu]')), 'Undo puts the film back in My List');
await tapMid('#row-continue [data-act=dropCard][data-id=wes]');
if (await page.$('#toast [data-act=toastAct]')) { await page.tap('#toast [data-act=toastAct]'); await sleep(700); }
await page.evaluate(() => refreshAccount());
check(await page.evaluate(() => !!store.progress.wes && store.progress.wes.pos === 400 && !!document.querySelector('#row-continue [data-card=wes]')), 'and back in Continue watching, at the same minute', await page.evaluate(() => JSON.stringify(store.progress.wes || null)));

await open('#/title/wes');
const like = await page.$('[data-act=toggleLike]');
check(!!like && await page.$eval('[data-act=toggleLike]', b => b.getAttribute('aria-pressed')).catch(() => '') === 'false', 'a film page has a Like button');
// The Like button is a heart and nothing else: empty until the film is liked, filled after.
const heart = () => page.evaluate(() => { const b = document.querySelector('[data-act=toggleLike]'); const h = b && b.querySelector('svg.heart'); return JSON.stringify({ heart: !!h, words: b ? b.textContent.trim() : '?', label: b ? b.getAttribute('aria-label') || '' : '', filled: !!h && getComputedStyle(h).fill !== 'none', size: b ? Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height)) : 0 }); });
const heartBefore = JSON.parse(await heart());
check(heartBefore.heart && heartBefore.words === '' && /like/i.test(heartBefore.label) && !heartBefore.filled && heartBefore.size >= 44, 'the Like button is an empty heart, with no words', JSON.stringify(heartBefore));
if (like) { await tapMid('[data-act=toggleLike]'); await sleep(300); }
await page.evaluate(() => refreshAccount()); await redraw();
check(await page.evaluate(() => !!(store.likes && store.likes.wes)) && await page.$eval('[data-act=toggleLike]', b => b.getAttribute('aria-pressed')).catch(() => '') === 'true', 'a like is remembered with the account');
check(JSON.parse(await heart()).filled, 'a liked film has a filled heart', await heart());
await page.$eval('[data-act=toggleLike]', el => el.scrollIntoView({ block: 'center' })); await sleep(200);
await shot('30-like');
check(!(await call('like', { title_id: 'wes', on: false })).failed && await page.evaluate(async () => { await refreshAccount(); return !store.likes.wes; }), 'and can be taken back');

await open('#/search');
await page.type('#search-page', 'koombiyo'); await sleep(600);
await open('#/'); await open('#/search');
const recent = await page.$$eval('[data-recent]', bs => bs.map(b => b.textContent.trim()));
check(recent.includes('koombiyo'), 'the empty search page shows what was searched before', recent.join(', '));
await shot('31-recent-searches');
if (recent.length) { await page.tap('[data-recent]'); await sleep(500); }
check(!!(await page.$('.top-result')) && await page.$eval('#search-page', i => i.value) === 'koombiyo', 'a tap on one searches again');
await open('#/'); await open('#/search');
if (await page.$('[data-act=clearSearches]')) { await page.tap('[data-act=clearSearches]'); await sleep(300); }
check((await page.$$('[data-recent]')).length === 0 && await page.evaluate(() => Array.isArray(store.searches) && store.searches.length === 0), 'Clear forgets them');
await page.type('#search-page', 'maya'); await sleep(600); await open('#/');

// The player: menu, speed sign, sleep timer, lock, and what comes after a film.
const scrubToEnd = () => page.evaluate(() => { const s = document.querySelector('#p-scrub'); s.value = 999; s.dispatchEvent(new Event('input', { bubbles: true })); });
const menuFit = async () => page.evaluate(() => { const p = document.querySelector('#p-panel-slot .p-panel'); if (!p) return 'no menu'; const r = p.getBoundingClientRect(), low = Math.max(...[...p.querySelectorAll('button')].map(b => b.getBoundingClientRect().bottom)); return p.scrollHeight <= p.clientHeight + 2 && low <= r.bottom + 1 && r.top >= 0 && r.left >= 0 && r.right <= innerWidth ? 'fits' : `cut: needs ${p.scrollHeight}, has ${p.clientHeight}, top ${Math.round(r.top)}`; });
for (const [w, h] of [[360, 640], [320, 568], [800, 360]]) {
  await phone(w, h);
  await open('#/'); await open('#/watch/wes/1/1');
  await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 5000 }).catch(() => {});
  await page.$eval('#p-settings', b => b.click()); await sleep(300);
  check(await menuFit() === 'fits', `the whole player menu is on screen at ${w}x${h}`, await menuFit());
  await shot(`32-player-menu-${w}`);
}
await phone(360, 640);
await open('#/'); await open('#/watch/wes/1/1');
await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 5000 }).catch(() => {});
await page.$eval('#p-settings', b => b.click()); await sleep(300);
const naps = await page.$$eval('#p-panel-slot [data-sleep]', bs => bs.map(b => b.dataset.sleep));
check(naps.length === 4 && naps.includes('0') && naps.includes('30'), 'the player menu has a sleep timer', naps.join(' '));
if (naps.includes('15')) await page.$eval('#p-panel-slot [data-sleep="15"]', b => b.click());
await sleep(300);
const napSaid = await text('#toast');
await page.$eval('#p-settings', b => b.click()); await sleep(300);
check(/sleep/i.test(napSaid) && await page.$eval('#p-panel-slot [data-sleep="15"]', b => b.classList.contains('sel')).catch(() => false), 'choosing 15 minutes is confirmed and stays ticked', napSaid);
await page.evaluate(() => { closePlayerPanel(); if (typeof sleepAt !== 'undefined') sleepAt = Date.now() + 400; });
await sleep(1500);
check(await page.$eval('#player', p => p.classList.contains('paused')) && /sleep/i.test(await text('#toast')), 'when the time is up the film pauses and says why', await text('#toast'));
await page.$eval('#p-play', b => b.click()); await sleep(300);

await page.$eval('#p-settings', b => b.click()); await sleep(300);
await page.$eval('#p-panel-slot [data-speed="1.5"]', b => b.click()); await sleep(300);
const sign = await page.evaluate(() => { const b = document.querySelector('#p-speed-badge'); return b && b.getBoundingClientRect().width > 0 ? b.textContent.trim() : ''; });
check(sign === '1.5×', 'the player shows the speed when it is not normal', sign);
await shot('33-speed-sign');
await page.$eval('#p-settings', b => b.click()); await sleep(300);
await page.$eval('#p-panel-slot [data-speed="1"]', b => b.click()); await sleep(300);
check(await page.evaluate(() => { const b = document.querySelector('#p-speed-badge'); return !b || b.getBoundingClientRect().width === 0; }), 'and no sign at normal speed');

// The quality button: in the player's top bar, for films and for trailers.
const qBtn = () => page.evaluate(() => { const b = document.querySelector('#p-quality'); if (!b) return JSON.stringify({ there: false }); const r = b.getBoundingClientRect(), hit = (x, y) => { const q = y.getBoundingClientRect(), a = x.getBoundingClientRect(); return !(a.right <= q.left || a.left >= q.right || a.bottom <= q.top || a.top >= q.bottom); };
  return JSON.stringify({ there: true, text: b.textContent.trim(), on: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.width >= 44 && r.height >= 38, clear: ['#p-lock', '.p-title', '.demo-tag', '.p-top .p-btn[data-act=back]'].every(s => !document.querySelector(s) || !hit(b, document.querySelector(s))) }); });
await page.evaluate(() => { store.quality = '720'; save(); route(true); }); await sleep(500);
await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 5000 }).catch(() => {});
for (const [w, h] of [[360, 640], [320, 568]]) {
  await phone(w, h); await sleep(250);
  const q = JSON.parse(await qBtn());
  check(q.there && q.text === '720p' && q.on && q.clear, `the player has a quality button that shows the quality, at ${w}x${h}`, JSON.stringify(q));
}
await phone(360, 640); await sleep(250);
if (await page.$('#p-quality')) { await page.tap('#p-quality'); await sleep(300); }
const qMenu = await page.evaluate(() => { const p = document.querySelector('#p-panel-slot .p-panel'); if (!p) return 'no menu'; const r = p.getBoundingClientRect(); return JSON.stringify({ choices: p.querySelectorAll('[data-q]').length, other: p.querySelectorAll('[data-speed], [data-sub], [data-sleep]').length, chosen: (p.querySelector('[data-q].sel') || {}).dataset ? p.querySelector('[data-q].sel').dataset.q : '', fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && p.scrollHeight <= p.clientHeight + 2 }); });
check(/"choices":5/.test(qMenu) && /"other":0/.test(qMenu) && /"chosen":"720"/.test(qMenu) && /"fits":true/.test(qMenu), 'a tap on it lists the five qualities and nothing else', qMenu);
await shot('33b-quality-button');
if (await page.$('#p-panel-slot [data-q="480"]')) { await page.tap('#p-panel-slot [data-q="480"]'); await sleep(300); }
check(await page.evaluate(() => store.quality === '480' && !document.querySelector('#p-panel-slot .p-panel') && (document.querySelector('#p-quality') || {}).textContent.trim() === '480p') && /480p/.test(await text('#toast')), 'choosing one saves it, says so, and the button shows it', await text('#toast'));
if (await page.$('#p-quality')) { await page.tap('#p-quality'); await sleep(300); }
const qOpen = !!(await page.$('#p-panel-slot .p-panel [data-q]'));
await page.evaluate(() => deviceBack()); await sleep(400);
check(qOpen && await page.evaluate(() => !document.querySelector('#p-panel-slot .p-panel') && location.hash.startsWith('#/watch/wes')), 'the Back button closes the quality list and the film stays', `${qOpen} ${await hashNow()}`);
await open('#/'); await open('#/watch/maya-3d/trailer');
await page.waitForFunction(() => document.querySelector('#player video'), { timeout: 5000 }).catch(() => {});
await sleep(400);
const qTrailer = JSON.parse(await qBtn());
check(qTrailer.there && qTrailer.text === '480p' && qTrailer.on && qTrailer.clear, 'a trailer has the quality button too', JSON.stringify(qTrailer));
await shot('33c-quality-trailer');
await page.evaluate(() => { store.quality = 'auto'; save(); });
await open('#/'); await open('#/watch/wes/1/1');
await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 5000 }).catch(() => {});

const hasLock = !!(await page.$('#p-lock'));
if (hasLock) { await page.tap('#p-lock'); await sleep(400); }
await finger(180, 250); await sleep(700);
const locked = await page.evaluate(() => ({ locked: document.querySelector('#player').classList.contains('locked'), playing: document.querySelector('#player').classList.contains('playing'), bar: getComputedStyle(document.querySelector('.p-bottom')).pointerEvents, unlock: (() => { const u = document.querySelector('#p-unlock'); return !!u && u.getBoundingClientRect().width > 0 && +getComputedStyle(u).opacity > 0.5; })() }));
check(hasLock && locked.locked && locked.playing && locked.bar === 'none' && locked.unlock, 'with the lock on, a touch does not pause; it only shows the Unlock button', JSON.stringify(locked));
await shot('34-locked');
const lockBack = await backKey();
check(lockBack === 'stay' && /^#\/watch\/wes/.test(await hashNow()) && await page.$eval('#player', p => p.classList.contains('locked')), 'Back does not leave a locked player', lockBack);
await finger(180, 250); await sleep(400);
if (await page.$('#p-unlock')) { await page.tap('#p-unlock'); await sleep(400); }
await finger(180, 250); await sleep(700);
check(await page.$eval('#player', p => !p.classList.contains('locked') && p.classList.contains('paused')), 'after Unlock, a touch pauses again');
await backKey();
// A menu left open for a while, then closed with Back: the buttons must still hide by themselves afterwards.
await open('#/'); await open('#/watch/wes/1/1');
await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 5000 }).catch(() => {});
await page.tap('#p-settings');
await sleep(3600);
await page.evaluate(() => deviceBack());
await page.waitForFunction(() => document.querySelector('#player.playing.idle'), { timeout: 4500 }).catch(() => {});
check(await page.$eval('#player', p => p.classList.contains('idle') && !document.querySelector('#p-panel-slot .p-panel')), 'after Back closes a menu, the player buttons hide again by themselves', await page.$eval('#player', p => p.className));

await page.evaluate(() => { store.autoNext = false; save(); });
await open('#/'); await open('#/watch/wes/1/1');
await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 5000 }).catch(() => {});
await scrubToEnd();
await page.waitForFunction(() => document.querySelector('.p-block') || location.hash !== '#/watch/wes/1/1', { timeout: 9000 }).catch(() => {});
await sleep(500);
check(await hashNow() === '#/watch/wes/1/1' && !!(await page.$('#p-next-ep')), 'with the switch off, the next episode waits for a tap', await hashNow());
if (await page.$('#p-next-ep')) { await page.tap('#p-next-ep'); await sleep(700); }
check(await hashNow() === '#/watch/wes/1/2', 'and that tap plays it', await hashNow());
await page.evaluate(() => { store.autoNext = true; save(); });

await open('#/'); await open('#/watch/ayu/1/1');
await page.waitForFunction(() => document.querySelector('#player.playing'), { timeout: 5000 }).catch(() => {});
await scrubToEnd();
await page.waitForFunction(() => document.querySelector('.p-block'), { timeout: 9000 }).catch(() => {});
await sleep(400);
const ending = await page.evaluate(() => ({ again: !!document.querySelector('#p-again'), next: [...document.querySelectorAll('.p-block .p-more a')].map(a => a.getAttribute('href')), fits: (() => { const b = document.querySelector('.p-block .acts'); return !!b && b.getBoundingClientRect().bottom <= innerHeight; })() }));
check(ending.again && ending.next.length === 3 && ending.next.every(h => /^#\/title\//.test(h) && h !== '#/title/ayu') && ending.fits, 'a finished film offers "Watch again" and three other films', JSON.stringify(ending));
check(await page.evaluate(() => { const x = document.querySelector('#player .subs'); return !x || getComputedStyle(x).display === 'none' || getComputedStyle(x).visibility === 'hidden'; }), 'the subtitle line does not show through the end screen');
await sleep(900);
await shot('35-watch-next');
if (ending.again) { await page.tap('#p-again'); await sleep(1800); }
check(await page.evaluate(() => !document.querySelector('.p-block') && !!document.querySelector('#player.playing')) && await clockSecs() < 6, '"Watch again" starts the film from the beginning');
await backKey();
await open('#/');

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
await page.evaluate(() => (ACTIONS.signOutNow || ACTIONS.signOut)());
await sleep(600);
check((await call('mylist', { title_id: 'maya-3d', on: true })).failed === 'signed_out', 'nobody signed out can change a list');
check(await page.evaluate(() => Array.isArray(store.searches) && store.searches.length === 0), 'signing out forgets the recent searches');
await open('#/welcome');
const faqWords = await text('.faq');
check(faqWords.length > 100 && !/footer/i.test(faqWords), 'the welcome page does not point to a country switch the app does not have', faqWords.slice(-160));

console.log('Forgotten password and deleting the account');
await open('#/reset');
const resetWords = await text('.auth-card');
check(!/email me/i.test(resetWords) && /no email/i.test(resetWords), 'the forgotten-password page does not promise an email the app cannot send', resetWords.slice(0, 220));
await shot('23-forgot-password');
await open('#/login');
check((await page.$$('form[data-form=login] [data-act=togglePw]')).length === 1, 'the sign-in page has the show-password button too');
const email3 = `third-${Date.now()}@example.com`;
await call('signup', { name: 'Third Viewer', email: email3, password: 'rain over the hills', country: 'LK' });
await call('membership/start', { method: 'card' });
await call('mylist', { title_id: 'wes', on: true });
await call('progress', { rows: [{ title_id: 'ayu', season: 1, episode: 1, pos: 60, dur: 7200, done: false, updated_at: Date.now() }] });
await page.evaluate(async () => { await refreshAccount(); renderChrome(true); });
await call('like', { title_id: 'wes', on: true });
const uid3 = await page.evaluate(() => store.user.id);
await open('#/account');
const hasDelete = await tapIf('[data-act=askDelete]');
check(hasDelete && !!(await page.$('form[data-form=deleteAccount] [name=password]')), 'Account has "Delete account", and it asks for the password');
await shot('24-delete-account');
if (hasDelete) {
  await page.type('form[data-form=deleteAccount] [name=password]', 'not my password');
  await submit('deleteAccount');
  await page.waitForFunction(() => document.querySelector('form[data-form=deleteAccount] .form-err').textContent, { timeout: 5000 }).catch(() => {});
}
check(/wrong/i.test(await formSays('deleteAccount')) && await page.evaluate(() => !!store.user), 'a wrong password deletes nothing', await formSays('deleteAccount'));
if (hasDelete) {
  await page.$eval('form[data-form=deleteAccount] [name=password]', i => { i.value = ''; });
  await page.type('form[data-form=deleteAccount] [name=password]', 'rain over the hills');
  await submit('deleteAccount');
  await page.waitForFunction(() => !store.user, { timeout: 5000 }).catch(() => {});
  await sleep(600);
}
const after = await page.evaluate((uid, email) => { const d = JSON.parse(localStorage.getItem('nexflix.device.v1')); return { signedIn: !!store.user, at: location.hash, user: d.users.some(u => u.id === uid || u.email === email), left: [!!d.subs[uid], !!d.lists[uid], !!d.progress[uid], d.payments.some(p => p.user_id === uid)] }; }, uid3, email3);
check(!after.signedIn && after.at === '#/welcome' && !(await page.$('.modal')), 'the right password deletes the account and returns to the first page', JSON.stringify(after));
check(!after.user && after.left.every(x => !x), 'its membership, payments, list and watch history are gone from the phone', JSON.stringify(after));
check(await page.evaluate(uid => { const d = JSON.parse(localStorage.getItem('nexflix.device.v1')); return !!d.likes && !d.likes[uid]; }, uid3), 'its likes are gone too');
check((await call('login', { email: email3, password: 'rain over the hills' })).failed === 'bad_login', 'and nobody can sign in to it again');
check((await call('account/delete', { password: 'rain over the hills' })).failed === 'signed_out', 'nobody signed out can delete an account');
await phone(412, 915);

check(outside.length === 0, 'nothing was asked from the internet', outside.join(', '));
check(errors.length === 0, 'no errors on the page', errors.join('\n'));

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
