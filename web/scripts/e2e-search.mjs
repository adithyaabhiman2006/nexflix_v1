// Search (canvas 09-34, phones 02-06) in headless Chrome.
// Needs `npm run dev` running and the database seeded. Usage: npm run test:e2e:search [screenshot folder]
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
page.on('console', m => m.type() === 'error' && errors.push(`${page.url()}: ${m.text()}`));
page.on('pageerror', e => errors.push(`${page.url()}: ${e.message}`));
const go = p => page.goto(BASE + p, { waitUntil: 'networkidle0' });
const text = sel => page.$eval(sel, el => el.textContent.trim()).catch(() => '');
const url = () => decodeURIComponent(page.url().replace(BASE, ''));
const shot = async name => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }); };
const waitTop = name => page.waitForFunction(n => document.querySelector('#top-name a')?.textContent === n, { timeout: 15000 }, name).then(() => true, () => false);
const type = async v => { await page.$eval('#search-page', i => { i.focus(); i.select(); }); await page.type('#search-page', v, { delay: 30 }); };

await page.setViewport({ width: 1440, height: 900 });
console.log('Signed out');
await go('/en/search?q=koombiyo');
check(new URL(page.url()).pathname === '/en/welcome', 'visitors are sent to the welcome page', url());

console.log('From the nav');
await go('/en/signup');
await page.type('input[name=identifier]', `search-${Date.now()}@example.com`);
await page.type('input[name=password]', 'rain over the hills');
await page.click('input[name=terms]');
await page.$eval('form button.btn-primary', b => b.click());
await page.waitForFunction(() => location.pathname === '/en/plans');
await go('/en');
await page.focus('#search-input');
await page.keyboard.type('kumbiyo');
await page.keyboard.press('Enter');
check(await waitTop('Koombiyo'), 'an English spelling finds Koombiyo', await text('#top-name'));
check(url() === '/en/search?q=kumbiyo', 'the address holds the search', url());
check(!(await page.$('#search-input')), 'the small nav box gives way to the big one');
check(await page.$eval('#search-page', i => i.value) === 'kumbiyo', 'the big box keeps what was typed');
check((await page.$eval('.top-result .btn-primary', a => a.getAttribute('href'))) === '/en/plans', 'without a membership, Continue leads to plans');

console.log('Typing');
await go('/en/search?q=koombiyo');
check((await text('.search-note')).includes('කූඹියෝ'), 'the other script is named too', await text('.search-note'));
await shot('results-d');
await type('තාල');
check(await waitTop('Thaala'), 'Sinhala script updates the results without Enter', await text('#top-name'));
check(url() === '/en/search?q=තාල', 'and the address', url());
check(await page.evaluate(() => document.activeElement?.id) === 'search-page', 'the box keeps focus while results change');

console.log('Filters');
await type('ma');
await page.waitForFunction(() => location.search === '?q=ma' && document.querySelector('.search-note b')?.textContent === 'ma');
const total = Number((await text('.chips .chip')).match(/\d+/)?.[0]);
const parts = await page.$$eval('.chips .chip', c => c.slice(1).map(x => Number(x.textContent.match(/\d+/)[0])));
check(total > 1 && parts.reduce((a, b) => a + b, 0) === total, 'the chips add up', `${total} vs ${parts}`);
await page.evaluate(() => [...document.querySelectorAll('.chips a')].find(a => a.textContent.startsWith('Cinema')).click());
await page.waitForFunction(() => location.search.includes('type=cinema') && document.querySelector('.chip.on')?.textContent.startsWith('Cinema'));
const kinds = await page.$$eval('.pcell > span:last-child', s => [...new Set(s.map(x => x.textContent))]);
check(kinds.length === 1 && kinds[0] === 'Film', 'Cinema shows films only', String(kinds));

console.log('Nothing found, clearing, odd addresses');
await type('zzzxqj');
await page.waitForSelector('.empty h2');
check((await text('.empty h2')).includes('zzzxqj') && (await text('.empty h2')).includes('Sri Lanka'), 'says nothing matches, and where', await text('.empty h2'));
await page.click('.search-x');
await page.waitForFunction(() => location.search === '');
check((await page.$eval('#search-page', i => i.value)) === '' && !(await page.$('.empty')), 'clearing empties the box and the page');
await go(`/en/search?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}&type=nope`);
check(!(await page.$('#app img[src="x"]')), 'a search is shown as text, never as page code');
await go('/en/search?q=wes&q=goal&type=nope');
check(await waitTop('Wes'), 'repeated and unknown address parts are ignored', await text('#top-name'));

console.log('Sinhala, and phones');
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await go('/si/search?q=koombiyo');
check(await waitTop('කූඹියෝ'), 'Sinhala pages show Sinhala names first', await text('#top-name'));
await shot('results-si-m');
await page.click('#nav a.lang-pill');
check(await waitTop('Koombiyo') && url() === '/en/search?q=koombiyo', 'switching language keeps the search', url());
await go('/en/search?q=nelum');
check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone without sideways scrolling');
await shot('results-m');
await page.click('#top-name a');
await page.waitForFunction(() => location.pathname === '/en/title/sihina-nelum-mal');
check(true, 'the top result opens its title page');

check(errors.length === 0, 'no console errors', errors.join('\n'));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
