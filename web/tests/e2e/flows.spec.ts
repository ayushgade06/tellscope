import { expect, test } from '@playwright/test';

test('a tell opens its evidence and a replay', async ({ page }) => {
  await page.goto('/dossier/47351/54198?w=24m');
  const tell = page.getByRole('listitem').filter({ hasText: 'Jungler starts bot-side' });
  await expect(tell).toBeVisible();
  await tell.getByRole('button', { name: /games\. Show games/ }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('heading', { name: /Jungler starts bot-side/ })).toBeVisible();
  await expect(drawer.getByText(/games counted/)).toBeVisible();
  await drawer.getByRole('button', { name: /^Replay / }).first().click();
  await expect(drawer.getByRole('img', { name: /Replay of/ })).toBeVisible();
  await drawer.getByRole('button', { name: 'Play replay' }).click();
  await expect(drawer.getByRole('button', { name: 'Pause replay' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

test('filters live in the URL and narrow the sample', async ({ page }) => {
  await page.goto('/dossier/47351/54198?w=24m');
  const count = async () => Number((await page.locator('header p .font-mono').first().textContent()) ?? 0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const all = await count();
  await page.getByRole('radio', { name: 'Blue' }).click();
  await expect(page).toHaveURL(/side=blue/);
  await expect.poll(count).toBeLessThan(all);
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page).not.toHaveURL(/side=/);
});

test('dossier tabs render', async ({ page }) => {
  await page.goto('/dossier/47351/54198?w=24m');
  for (const tab of ['Draft', 'Fearless', 'Players', 'Early game']) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('tabpanel')).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Jungle start' })).toBeVisible();
});

test('series board: draft, burn, undo and share by URL', async ({ page }) => {
  await page.goto('/series/47351/54198');
  await page.getByRole('radio', { name: 'Best of 3' }).click();
  await page.getByRole('button', { name: 'Start Game 1' }).click();
  await expect(page.getByText('Action 1 of 20')).toBeVisible();
  const search = page.getByRole('textbox', { name: 'Search champions' });
  await expect(page.getByRole('heading', { name: /usual bans|likely bans/ })).toBeVisible();
  // 6 bans, then 14 more actions: type a name, Enter locks the first available match.
  const order = ['Ashe', 'Bard', 'Braum', 'Corki', 'Gnar', 'Jax', 'Aatrox', 'Ahri', 'Akali', 'Alistar', 'Azir', 'Caitlyn', 'Ezreal', 'Gragas', 'Jayce', 'Kalista', 'Karma', 'LeeSin', 'Leona', 'Lulu'];
  for (const [i, c] of order.entries()) {
    await search.fill(c.replace(/([a-z])([A-Z])/g, '$1 $2'));
    await search.press('Enter');
    if (i < 19) await expect(page.getByText(`Action ${i + 2} of 20`), c).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: /Draft complete/ })).toBeVisible();
  await page.getByRole('button', { name: 'Alpha (synthetic)' }).click();
  await page.getByRole('button', { name: 'Start Game 2' }).click();
  await expect(page.getByRole('heading', { name: /Game 2/ })).toBeVisible();
  // Game 1 picks are burned under hard Fearless.
  await expect(page.getByRole('button', { name: 'Aatrox, burned in Game 1' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Burned this series' })).toBeVisible();
  // URL state survives a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: /Game 2/ })).toBeVisible();
  // Undo steps back into Game 1.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: /Draft complete/ })).toBeVisible();
});

test('a tampered series link is rejected', async ({ page }) => {
  await page.goto('/series/47351/54198?s=not-a-valid-state');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start Game 1' })).toBeVisible();
});

test('prep sheet, self-scout and methodology', async ({ page }) => {
  await page.goto('/prep/47351/54198?w=24m');
  await expect(page.getByRole('heading', { name: 'Their tells' })).toBeVisible();
  await page.goto('/self/47351?w=24m');
  await expect(page.getByRole('heading', { name: 'Your tells' })).toBeVisible();
  await page.goto('/method');
  await expect(page.getByRole('heading', { name: 'How Tellscope knows' })).toBeVisible();
  await page.goto('/nowhere');
  await expect(page.getByRole('heading', { name: 'No page here' })).toBeVisible();
});

test('keyboard: skip link and tab focus', async ({ page }) => {
  await page.goto('/dossier/47351/54198');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
});
