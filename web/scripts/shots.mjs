// Screenshots each page at desktop and phone width. Usage: node scripts/shots.mjs <outDir> [path ...]
import puppeteer from 'puppeteer-core';

const BASE = process.env.E2E_URL || 'http://localhost:3000';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [out, ...args] = process.argv.slice(2);
const paths = args.length ? args : ['/en/welcome', '/en/login', '/en/login/code', '/en/signup', '/en/reset', '/en/nope', '/en/dev/ui', '/si/welcome'];
const sizes = [['d', 1440, 900], ['m', 390, 844]];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`${page.url()}: ${m.text()}`));
page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
for (const p of paths) {
  for (const [tag, w, h] of sizes) {
    await page.setViewport({ width: w, height: h });
    await page.goto(BASE + p, { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 400));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) errors.push(`${p} @${w}: horizontal overflow ${overflow}px`);
    const name = `${p.replace(/\//g, '_').replace(/^_/, '')}-${tag}.png`;
    await page.screenshot({ path: `${out}/${name}`, fullPage: true });
  }
}
console.log(errors.length ? errors.join('\n') : 'no console errors / overflow');
await browser.close();
