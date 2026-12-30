// Plans, checkout and the payment simulator (canvas 01-03, 09-36) in headless Chrome.
// Needs `npm run dev` running and the database seeded. Usage: npm run test:e2e:plans [screenshot folder]
// Each run creates three accounts; sign-ups are limited to 20 an hour per address.
import 'dotenv/config';
import pg from 'pg';
import puppeteer from 'puppeteer-core';

const BASE = process.env.E2E_URL || 'http://localhost:3000';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.argv[2]; // optional folder for screenshots
let fails = 0;
const check = (c, label, detail = '') => { console.log(`${c ? '  ✓' : '  ✗'} ${label}${c ? '' : '  -> ' + detail}`); if (!c) fails++; };

const db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const errors = [];
async function newUser() {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(40000);
  page.on('console', m => m.type() === 'error' && errors.push(`${page.url()}: ${m.text()}`));
  page.on('pageerror', e => errors.push(`${page.url()}: ${e.message}`));
  await page.setViewport({ width: 1440, height: 900 });
  const email = `plans-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.com`;
  await page.goto(BASE + '/en/signup', { waitUntil: 'networkidle0' });
  await page.type('input[name=identifier]', email);
  await page.type('input[name=password]', 'rain over the hills');
  await page.click('input[name=terms]');
  await page.$eval('form button.btn-primary', b => b.click());
  await page.waitForFunction(() => location.pathname === '/en/plans', { timeout: 40000 }).catch(() => {});
  return { page, email };
}
const text = (page, sel) => page.$eval(sel, el => el.textContent.trim()).catch(() => '');
const path = page => new URL(page.url()).pathname;
const hydrate = page => page.waitForFunction(() => { const f = document.querySelector('#co-form'); return f && Object.keys(f).some(k => k.startsWith('__react')); }, { timeout: 20000 }).catch(() => {});
const shot = async (page, name, full = false) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); };
const go = (page, p) => page.goto(BASE + p, { waitUntil: 'networkidle0' });
const clickNav = (page, fn) => Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), fn()]);

console.log('Trial with card, approved');
const a = await newUser();
check(path(a.page) === '/en/plans', 'sign-up lands on plans', path(a.page));
await hydrate(a.page);
check(await text(a.page, 'h1') === 'Choose your plan', 'heading');
const cardsText = await text(a.page, '.co-cards');
check(cardsText.includes('LKR 299') && cardsText.includes('LKR 179'), 'Sri Lanka prices for both plans', cardsText);
check((await a.page.$$('.co-method')).length === 3, 'three ways to pay in Sri Lanka');
await shot(a.page, 'plans-d');
await a.page.setViewport({ width: 390, height: 844 }); await new Promise(r => setTimeout(r, 300));
const ov = await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
check(ov <= 0, 'no sideways scroll on a phone', ov);
await shot(a.page, 'plans-m', true);
await a.page.setViewport({ width: 1440, height: 900 });

await a.page.click('label.co-card:nth-child(2)');
check((await text(a.page, '.co-summary')).includes('LKR 179'), 'summary follows the chosen plan', await text(a.page, '.co-summary'));
await a.page.click('.co-method:has(input[value=voucher])');
await a.page.$eval('#co-form button.btn-primary', b => b.click());
await a.page.waitForFunction(() => document.querySelector('.form-err')?.textContent, { timeout: 20000 }).catch(() => {});
check((await text(a.page, '.form-err')).includes('Voucher codes arrive'), 'voucher explains it comes later', await text(a.page, '.form-err'));
await a.page.click('.co-method:has(input[value=card])');
await clickNav(a.page, () => a.page.$eval('#co-form button.btn-primary', b => b.click()));
check(/\/en\/dev\/gateway\//.test(path(a.page)), 'card goes to the payment simulator', path(a.page));
await shot(a.page, 'simulator-d');
const checkoutId = path(a.page).split('/').pop();
const co = (await db.query('SELECT amount_minor, monthly_minor, trial, plan_key FROM checkouts WHERE id=$1', [checkoutId])).rows[0];
check(co && co.amount_minor === 0 && co.monthly_minor === 17900 && co.trial && co.plan_key === 'data_saver', 'checkout: trial, nothing today, LKR 179 a month', JSON.stringify(co));
await clickNav(a.page, async () => { await a.page.waitForSelector('button[value=approved]'); await a.page.click('button[value=approved]'); }); await a.page.waitForFunction(() => location.pathname.includes('/checkout/') && document.querySelector('.co-res-icon'));
check(path(a.page) === `/en/checkout/${checkoutId}`, 'back on the result page', path(a.page));
check((await text(a.page, 'h1')).startsWith("You're in. Enjoy your free week."), 'success card', await text(a.page, 'h1'));
check(/NX-[2-9A-HJ-NP-Z]{8}/.test(await text(a.page, '.co-rows')), 'shows a payment reference', await text(a.page, '.co-rows'));
await shot(a.page, 'result-ok-d');
const sub = (await db.query('SELECT s.status, s.trial_ends_at - s.created_at AS len, u.trial_used_at IS NOT NULL AS used FROM subscriptions s JOIN users u ON u.id=s.user_id WHERE u.email=$1', [a.email])).rows;
check(sub.length === 1 && sub[0].status === 'trial' && sub[0].used && (sub[0].len.days === 7 || (sub[0].len.days === 6 && sub[0].len.hours === 23 && sub[0].len.minutes === 59)), 'one 7-day trial subscription; trial marked used', JSON.stringify(sub));
const mail = (await db.query(`SELECT subject FROM outbox_messages WHERE "to"=$1 AND template='trial_started'`, [a.email])).rows;
check(mail.length === 1, 'receipt email queued', JSON.stringify(mail));

console.log('Replaying the same answer changes nothing');
await go(a.page, `/en/dev/gateway/${checkoutId}`);
check(path(a.page) === `/en/checkout/${checkoutId}`, 'simulator refuses a settled checkout', path(a.page));
const subs2 = (await db.query('SELECT count(*)::int n FROM subscriptions s JOIN users u ON u.id=s.user_id WHERE u.email=$1', [a.email])).rows[0].n;
check(subs2 === 1, 'still one subscription');

console.log('Members see their membership on plans; Play is no longer a plans link');
await go(a.page, '/en/plans');
check(await text(a.page, 'h1') === 'You already have a membership', 'plans shows the membership', await text(a.page, 'h1'));
await go(a.page, '/en/title/koombiyo');
check(!(await a.page.$('.tp-cta a.btn-primary')), 'member: Play is not a plans link');

console.log('Declined, then pending, then approved');
const b = await newUser();
await go(b.page, '/en/title/koombiyo');
check((await b.page.$eval('.tp-cta a.btn-primary', x => x.getAttribute('href')).catch(() => '')) === '/en/plans', 'non-member: Play leads to plans');
await go(b.page, '/en/plans'); await hydrate(b.page);
await clickNav(b.page, () => b.page.$eval('#co-form button.btn-primary', x => x.click()));
await b.page.waitForSelector('select[name=reason]'); await b.page.select('select[name=reason]', 'Insufficient funds');
await clickNav(b.page, async () => { await b.page.waitForSelector('button[value=declined]'); await b.page.click('button[value=declined]'); }); await b.page.waitForFunction(() => location.pathname.includes('/checkout/') && document.querySelector('.co-res-icon'));
check(await text(b.page, 'h1') === "The payment didn't go through", 'failed card', await text(b.page, 'h1'));
check((await text(b.page, '.co-res')).includes('Insufficient funds'), "shows the bank's reason");
check(!!(await b.page.$('a.co-link')), 'Sri Lanka: offers Dialog instead');
await shot(b.page, 'result-failed-d');
const used = (await db.query('SELECT trial_used_at FROM users WHERE email=$1', [b.email])).rows[0].trial_used_at;
check(used === null, 'a declined payment does not use up the trial');
await go(b.page, '/en/plans'); await hydrate(b.page);
await clickNav(b.page, () => b.page.$eval('#co-form button.btn-primary', x => x.click()));
const id2 = path(b.page).split('/').pop();
await clickNav(b.page, async () => { await b.page.waitForSelector('button[value=pending]'); await b.page.click('button[value=pending]'); }); await b.page.waitForFunction(() => location.pathname.includes('/checkout/') && document.querySelector('.co-res-icon'));
check(await text(b.page, 'h1') === "We're confirming your payment", 'pending card', await text(b.page, 'h1'));
await shot(b.page, 'result-pending-d');
await go(b.page, '/en/title/koombiyo');
check(!!(await b.page.$('.tp-cta a.btn-primary')), 'pending gives no access yet');
await go(b.page, `/en/dev/gateway/${id2}`);
await clickNav(b.page, async () => { await b.page.waitForSelector('button[value=approved]'); await b.page.click('button[value=approved]'); }); await b.page.waitForFunction(() => location.pathname.includes('/checkout/') && document.querySelector('.co-res-icon'));
check((await text(b.page, 'h1')).startsWith("You're in"), 'pending then approved starts the membership', await text(b.page, 'h1'));
const pays = (await db.query('SELECT p.status FROM payments p JOIN users u ON u.id=p.user_id WHERE u.email=$1 ORDER BY p.created_at', [b.email])).rows.map(r => r.status);
check(JSON.stringify(pays) === '["failed","trial"]', 'payment history: failed, then trial', JSON.stringify(pays));

console.log("Another country's prices are display only");
const c = await newUser();
await go(c.page, '/en/plans?country=GB');
check((await text(c.page, '.co-cards')).includes('GBP 0.99'), 'shows UK prices', await text(c.page, '.co-cards'));
check(!(await c.page.$('#co-form')) && (await text(c.page, '.co-pay')).includes('Your account pays the prices for Sri Lanka'), 'no checkout form for another country', await text(c.page, '.co-pay'));
await shot(c.page, 'plans-gb-d');
await go(c.page, '/si/plans');
await shot(c.page, 'plans-si-d');

console.log("Someone else's checkout is not visible");
await go(c.page, `/en/checkout/${checkoutId}`);
check((await text(c.page, 'h1')).includes("can't find"), "other member's result page is not found", await text(c.page, 'h1'));

console.log(errors.length ? 'Console errors:\n' + [...new Set(errors)].join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
if (fails) process.exitCode = 1;
await browser.close(); await db.end();
