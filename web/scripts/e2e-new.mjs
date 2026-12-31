// New & coming (canvas 07-26) in headless Chrome.
// Needs `npm run dev` running and the database seeded. Usage: npm run test:e2e:new [screenshot folder]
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
const shot = async name => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` }); };

await page.setViewport({ width: 1440, height: 900 });
const buttons = () => page.$$eval('.coming-item button', b => b.map(x => x.textContent));
const press = async (i, want) => {
  await page.evaluate(n => document.querySelectorAll('.coming-item button')[n].click(), i);
  await page.waitForFunction((n, w) => { const b = document.querySelectorAll('.coming-item button')[n]; return b.textContent === w && !b.disabled; }, {}, i, want);
};

console.log('Signed out');
await go('/en/new');
check(url() === '/en/welcome', 'visitors are sent to the welcome page', url());

console.log('Coming soon');
await go('/en/signup');
await page.type('input[name=identifier]', `new-${Date.now()}@example.com`);
await page.type('input[name=password]', 'rain over the hills');
await page.click('input[name=terms]');
await page.$eval('form button.btn-primary', b => b.click());
await page.waitForFunction(() => location.pathname === '/en/plans');
await go('/en');
await page.evaluate(() => [...document.querySelectorAll('.nav-links a')].find(a => a.textContent === 'New & coming').click());
await page.waitForSelector('.coming-list');
check(url() === '/en/new' && (await text('.nav-links .on')) === 'New & coming', 'the nav link opens the page and is marked', url());
check((await page.title()).includes('New & coming'), 'the browser tab names the page', await page.title());
const names = await page.$$eval('.coming-art', a => a.map(x => x.getAttribute('aria-label')));
check(names.join() === 'The Wife,O.I.C Gadafi,Rosa Adare', 'soonest release first', String(names));
const dates = await page.$$eval('.coming-date', d => d.map(x => new Date(x.dateTime).getTime()));
check(dates.every((d, i) => d > Date.now() && (!i || d > dates[i - 1])), 'every date is still to come, in order');
const freshNames = await page.$$eval('.poster-grid img', i => i.map(x => x.alt));
check(freshNames.join() === 'Koombiyo,Sidu', 'new titles leave out what is still to come', String(freshNames));

console.log('Reminders');
check((await buttons()).join() === 'Remind me,Remind me,Remind me', 'none set at first', String(await buttons()));
await press(0, 'Reminder set');
await shot('new-d');
await page.reload({ waitUntil: 'networkidle0' });
check((await buttons()).join() === 'Reminder set,Remind me,Remind me', 'a reminder survives a reload', String(await buttons()));
await go('/en');
await page.evaluate(() => [...document.querySelectorAll('.nav-links a')].find(a => a.textContent === 'New & coming').click());
await page.waitForSelector('.coming-list');
check((await buttons())[0] === 'Reminder set', 'and moving between pages');
await press(0, 'Remind me');
await page.reload({ waitUntil: 'networkidle0' });
check((await buttons())[0] === 'Remind me', 'pressing again removes it');
await press(1, 'Reminder set');

console.log('Sinhala, and phones');
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await go('/si/new');
check((await text('.coming-copy h3')) === 'වයිෆ් The Wife', 'Sinhala first on Sinhala pages', await text('.coming-copy h3'));
check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone without sideways scrolling');
await shot('new-si-m');
await go('/en/new');
await shot('new-m');
await page.click('.coming-art');
await page.waitForFunction(() => location.pathname === '/en/title/the-wife');
check(true, 'the artwork opens the title page');

check(errors.length === 0, 'no console errors', errors.join('\n'));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
