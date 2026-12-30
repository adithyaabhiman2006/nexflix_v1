// Category pages (canvas 09-35) in headless Chrome.
// Needs `npm run dev` running and the database seeded. Usage: npm run test:e2e:browse [screenshot folder]
// Each run creates one account; sign-ups are limited to 20 an hour per address.
import puppeteer from 'puppeteer-core';

const BASE = process.env.E2E_URL || 'http://localhost:3000';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.argv[2]; // optional folder for screenshots
let fails = 0;
const check = (c, label, detail = '') => { console.log(`${c ? '  ✓' : '  ✗'} ${label}${c ? '' : '  -> ' + detail}`); if (!c) fails++; };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(12000);
const errors = [];
page.on('console', m => m.type() === 'error' && !page.url().endsWith('/nope') && errors.push(`${page.url()}: ${m.text()}`));
page.on('pageerror', e => errors.push(`${page.url()}: ${e.message}`));
const go = p => page.goto(BASE + p, { waitUntil: 'networkidle0' });
const text = sel => page.$eval(sel, el => el.textContent.trim()).catch(() => '');
const url = () => page.url().replace(BASE, '');
const names = () => page.$$eval('.poster-grid img', i => i.map(x => x.alt));
const at = search => page.waitForFunction(s => location.search === s, {}, search).then(() => new Promise(r => setTimeout(r, 400)));
const chip = label => page.evaluate(l => [...document.querySelectorAll('.chips a')].find(a => a.textContent === l).click(), label);
const shot = async name => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` }); };

await page.setViewport({ width: 1440, height: 900 });
console.log('Signed out');
await go('/en/browse/cinema');
check(url() === '/en/welcome', 'visitors are sent to the welcome page', url());

console.log('Teledramas');
await go('/en/signup');
await page.type('input[name=identifier]', `browse-${Date.now()}@example.com`);
await page.type('input[name=password]', 'rain over the hills');
await page.click('input[name=terms]');
await page.$eval('form button.btn-primary', b => b.click());
await page.waitForFunction(() => location.pathname === '/en/plans');
await go('/en');
await page.evaluate(() => [...document.querySelectorAll('.nav-links a')].find(a => a.textContent === 'Teledramas').click());
await page.waitForSelector('.cat-page .poster-grid');
check(url() === '/en/browse/teledrama', 'the nav link opens the page', url());
check((await text('h1')) === 'Teledramas ටෙලි නාට්‍ය', 'the title is in both languages', await text('h1'));
check((await text('.nav-links .on')) === 'Teledramas', 'the nav link is marked');
check((await page.title()).includes('Teledramas'), 'the browser tab names the category', await page.title());
check((await names()).join() === 'Koombiyo,Sidu,Wes,Siri Sirimal', 'running series come first, then newest', String(await names()));
check((await page.$$eval('.tag-new', t => t.map(x => x.textContent))).join() === 'New E4,New E12', 'labels show the latest episode out');
await shot('tv-d');

console.log('Filters and sorting');
await chip('Completed series'); await at('?show=completed');
check((await names()).join() === 'Wes,Siri Sirimal', 'Completed series', String(await names()));
await page.select('.sort-box select', 'az'); await at('?show=completed&sort=az');
check((await names()).join() === 'Siri Sirimal,Wes', 'sorting keeps the filter', String(await names()));
await chip('All'); await at('?sort=az');
check((await names()).join() === 'Koombiyo,Sidu,Siri Sirimal,Wes', 'and filtering keeps the sort', String(await names()));
await page.reload({ waitUntil: 'networkidle0' });
check((await page.$eval('.sort-box select', s => s.value)) === 'az', 'a reload keeps the sort');
await go('/en/browse/teledrama?show=nope&sort=constructor&sort=az');
check((await names()).length === 4 && (await text('.chip.on')) === 'All', 'unknown address parts are ignored');

console.log('Cinema, other categories');
await go('/en/browse/cinema');
const films = await names();
check(films.length === 24 && films[0] === 'The Wife', 'all films, the new one first', `${films.length}, ${films[0]}`);
check(!(await page.$$eval('.chips a', c => c.map(x => x.textContent))).includes('Completed series'), 'no series filters for films');
await shot('cinema-d');
await go('/en/browse/dubbed');
check((await text('.empty')).includes('Sri Lanka'), 'an empty category says so', await text('.empty'));
const res = await go('/en/browse/nope');
check(!!(await page.$('#app')) && !(await page.$('.cat-page')), 'an unknown category shows page not found', String(res.status()));

console.log('Sinhala, and phones');
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await go('/si/browse/cinema');
check((await text('h1')) === 'සිනමා Cinema', 'Sinhala first on Sinhala pages', await text('h1'));
check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone without sideways scrolling');
await shot('cinema-si-m');
await go('/en/browse/teledrama');
await shot('tv-m');
await page.click('.poster-grid a');
await page.waitForFunction(() => location.pathname === '/en/title/koombiyo');
check(true, 'a poster opens its title page');

check(errors.length === 0, 'no console errors', errors.join('\n'));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
