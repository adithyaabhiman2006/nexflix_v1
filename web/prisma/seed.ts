/* Starting data, carried over from the HTML demo (js/data.js). Prices are [PLACEHOLDERS] until management sets them. */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const countries = [
  { code: 'LK', nameEn: 'Sri Lanka', nameSi: 'ශ්‍රී ලංකාව', currency: 'LKR', monthlyMinor: 29900, methods: ['card', 'voucher', 'dialog'] },
  { code: 'GB', nameEn: 'United Kingdom', nameSi: 'එක්සත් රාජධානිය', currency: 'GBP', monthlyMinor: 99, methods: ['card'], needsConsent: true },
  { code: 'AU', nameEn: 'Australia', nameSi: 'ඕස්ට්‍රේලියාව', currency: 'AUD', monthlyMinor: 149, methods: ['card'] },
  { code: 'AE', nameEn: 'United Arab Emirates', nameSi: 'එක්සත් අරාබි එමීර් රාජ්‍යය', currency: 'USD', monthlyMinor: 149, methods: ['card'] },
  { code: 'CA', nameEn: 'Canada', nameSi: 'කැනඩාව', currency: 'USD', monthlyMinor: 100, methods: ['card'] },
  { code: 'US', nameEn: 'United States', nameSi: 'ඇමරිකා එක්සත් ජනපදය', currency: 'USD', monthlyMinor: 100, methods: ['card'] },
];

const categories = [
  { key: 'cinema', nameEn: 'Cinema', nameSi: 'සිනමා', sortOrder: 1 },
  { key: 'teledrama', nameEn: 'Teledramas', nameSi: 'ටෙලි නාට්‍ය', sortOrder: 2 },
  { key: 'dubbed', nameEn: 'Sinhala Dubbed', nameSi: 'සිංහල හඬකැවූ', sortOrder: 3 },
  { key: 'programme', nameEn: 'Programmes', nameSi: 'වැඩසටහන්', sortOrder: 4 },
];

/* Plans from canvas 01-03. Screens are [N] on the canvas: 2 is a placeholder until management decides. */
const plans = [
  { key: 'standard', nameEn: 'Standard', nameSi: 'සම්මත', screens: 2, dataSaver: false, featured: true, sortOrder: 1 },
  { key: 'data_saver', nameEn: 'Data saver', nameSi: 'දත්ත ඉතිරි', screens: 1, dataSaver: true, featured: false, sortOrder: 2 },
];

/* Standard costs the country's monthly price. Data saver is a placeholder at about 60% of it. */
const dataSaverMinor: Record<string, number> = { LK: 17900, GB: 59, AU: 89, AE: 89, CA: 59, US: 59 };

async function main() {
  for (const c of countries) {
    await prisma.country.upsert({ where: { code: c.code }, update: c, create: c });
  }
  for (const p of plans) {
    await prisma.plan.upsert({ where: { key: p.key }, update: p, create: p });
  }
  for (const c of countries) {
    const prices = [['standard', c.monthlyMinor], ['data_saver', dataSaverMinor[c.code]]] as const;
    for (const [planKey, monthlyMinor] of prices) {
      const id = { planKey_countryCode: { planKey, countryCode: c.code } };
      await prisma.planPrice.upsert({ where: id, update: { monthlyMinor }, create: { planKey, countryCode: c.code, monthlyMinor } });
    }
  }
  for (const c of categories) {
    await prisma.category.upsert({ where: { key: c.key }, update: c, create: c });
  }
  console.log(`Seeded ${countries.length} countries, ${plans.length} plans and ${categories.length} categories.`);
}

main()
  .catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
