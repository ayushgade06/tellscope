import { expect, test } from '@playwright/test';

// Runs on desktop and mobile. Synthetic fixtures: Alpha (47351), Beta (54198), Gamma (90001).
test('matchup screen loads and opens the dossier', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Every draft/ })).toBeVisible();
  await expect(page.getByText('Synthetic test data', { exact: true })).toBeAttached();
  await expect(page.getByRole('img', { name: /jungle paths|jungler/i })).toBeVisible();
  await page.getByRole('button', { name: 'Open the dossier' }).click();
  await expect(page).toHaveURL(/\/dossier\/47351\/54198/);
  await expect(page.getByRole('heading', { level: 1, name: 'Beta (synthetic)' })).toBeVisible();
  expect(errors).toEqual([]);
});
