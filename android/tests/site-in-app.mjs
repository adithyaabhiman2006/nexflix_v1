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
await page.goto(`${APP}/index.html`, { waitUntil: 'networkidle0' });
await at('#/welcome');
check(true, 'opens on the welcome page with no server');
check(await page.evaluate(() => ON_DEVICE), 'knows it is running inside the app');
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
check(outside.length === 0, 'nothing was asked from the internet', outside.join(', '));
check(errors.length === 0, 'no errors on the page', errors.join('\n'));

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
