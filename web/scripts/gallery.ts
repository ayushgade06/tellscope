// Gallery screenshots of a deployed site, for Devpost and the video.
// WEB_URL=https://tellscope.vercel.app OUT=../../tellscope-media npx tsx scripts/gallery.ts
// Images show real-data aggregates: keep them out of this repo.
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const base = (process.env.WEB_URL ?? 'https://tellscope.vercel.app').replace(/\/$/, '');
const out = process.env.OUT ?? '../../tellscope-media';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const shot = async (name: string, p: Page = page) => {
  await p.waitForLoadState('networkidle');
  await p.waitForTimeout(1200); // portraits and the ghost-map animation settle
  await p.screenshot({ path: `${out}/${name}.png` });
  console.log(`${out}/${name}.png`);
};
const dossier = `${base}/dossier/47351/54198`;

await page.goto(`${base}/`);
await page.getByRole('heading', { level: 1 }).waitFor();
await page.waitForTimeout(3000);
await shot('01-matchup');

await page.goto(dossier);
await page.getByRole('heading', { level: 1 }).waitFor();
await shot('02-dossier-tells');

await page.getByRole('tab', { name: 'Fearless' }).click();
await shot('03-dossier-fearless');

await page.getByRole('tab', { name: 'Tells' }).click();
await page.getByRole('button', { name: /games\. Show games/ }).first().click();
const drawer = page.getByRole('dialog');
await drawer.getByText(/games counted/).waitFor();
await shot('04-evidence');
await drawer.getByRole('button', { name: /^Replay / }).first().click();
await drawer.getByRole('radio', { name: '×8' }).click();
await drawer.getByRole('button', { name: 'Play replay' }).click();
await page.waitForTimeout(24000); // about 3:15 of game time
await drawer.getByRole('button', { name: 'Pause replay' }).click();
await shot('05-replay');
await page.keyboard.press('Escape');

// Series Board: Bo5, LYON locks Nocturne as jungler, Plan Read updates.
await page.goto(`${base}/series/47351/54198`);
await page.getByRole('button', { name: 'Start Game 1' }).click();
const search = page.getByRole('textbox', { name: 'Search champions' });
const draft = ['Azir', 'Seraphine', 'Rumble', 'Lee Sin', 'Ziggs', 'Ambessa', 'Vi', 'Nocturne'];
for (const [i, c] of draft.entries()) {
  await search.fill(c);
  await search.press('Enter');
  await page.getByText(`Action ${i + 2} of 20`).waitFor();
}
await page.evaluate(() => window.scrollTo(0, 0));
await shot('06-series-board');
await page.getByRole('heading', { name: /Plan Read/ }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(2500);
await shot('07-plan-read');

await page.goto(`${base}/prep/47351/54198`);
await page.getByRole('heading', { name: 'Their tells' }).waitFor();
await shot('08-prep-sheet');

await page.goto(`${base}/method`);
await page.getByRole('heading', { name: 'How Tellscope knows' }).waitFor();
await page.getByRole('heading', { name: /backtest/i }).first().scrollIntoViewIfNeeded();
await shot('09-method-backtest');

await page.goto(`${base}/self/47351`);
await page.getByRole('heading', { name: 'Your tells' }).waitFor();
await shot('10-self-scout');

await browser.close();
