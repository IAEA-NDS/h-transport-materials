import { expect, test, type Page } from '@playwright/test';

interface Stored {
  id: string;
  curation: { deprecated?: { reason: string; replaced_by?: string | null } | null };
}

/** A deprecated record of the database shown: the made-up release of CI has one */
async function find(page: Page) {
  const db = (await (await page.request.get('htm-data.json')).json()) as { records: Stored[] };
  const record = db.records.find((r) => r.curation.deprecated && r.id.includes('-D-'));
  test.skip(!process.env.CI && !record, 'no record is deprecated');
  return { id: record!.id, ...record!.curation.deprecated! };
}
const rows = (page: Page) => page.locator('tbody tr');
const toggle = (page: Page) => page.getByRole('checkbox', { name: /^Show deprecated/ });

test('a deprecated record is shown on demand', async ({ page }) => {
  await find(page);
  await page.goto('./?property=diffusivity');
  await expect(rows(page).first()).toBeVisible();
  const before = await rows(page).count();
  await expect(rows(page).getByText('deprecated')).toHaveCount(0);
  await toggle(page).check();
  await expect(rows(page).getByText('deprecated').first()).toBeVisible();
  expect(await rows(page).count()).toBeGreaterThan(before);
  await expect.poll(() => page.evaluate(() => location.search)).toContain('deprecated=yes');
});

test('a link to a deprecated record opens it, says why and leads to the other one', async ({ page }) => {
  const { id, reason, replaced_by } = await find(page);
  await page.goto(`./#${id}`);
  const drawer = page.getByRole('complementary', { name: 'Record' });
  await expect(drawer).toContainText('should not be used');
  await expect(drawer).toContainText(reason);
  await expect(toggle(page)).toBeChecked();
  if (replaced_by) {
    await drawer.getByRole('link', { name: replaced_by }).click();
    await expect(drawer).not.toContainText('should not be used');
  }
});

test('unticking closes the deprecated record that was open', async ({ page }) => {
  const { id } = await find(page);
  await page.goto(`./#${id}`);
  await toggle(page).uncheck();
  await expect(page.getByRole('complementary', { name: 'Record' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});

test('its page stays, with the reason', async ({ page }) => {
  const { id, reason } = await find(page);
  await page.goto(`./records/${id.replace('htm:', '')}`);
  await expect(page.getByText('should not be used')).toBeVisible();
  await expect(page.getByText(reason).first()).toBeVisible();
});

test('the search finds it and says that it is deprecated', async ({ page }) => {
  const { id } = await find(page);
  await page.goto('./');
  await page.getByRole('combobox', { name: 'Search the records' }).fill(id);
  await expect(page.getByRole('option').filter({ hasText: 'deprecated' }).first()).toBeVisible();
});
