import { expect, test, type Page } from '@playwright/test';

const TITLES = [
  ['filters', 'Choose what to compare'],
  ['plot', 'One curve per record'],
  ['tools', 'See how much papers disagree'],
  ['table', 'The same records as a table'],
  ['record', 'Trace a value to its paper'],
  ['python', 'Use a record in Python'],
  ['change', 'Correct a record'],
  ['heading', 'Download or share a selection'],
  ['database', 'Download the whole database'],
  ['contribute', 'Add a missing paper'],
  ['site', 'Go further']
] as const;

const card = (page: Page) => page.getByRole('dialog');
const start = (page: Page) => page.getByRole('button', { name: 'Take the tour' });
const next = (page: Page) => card(page).getByRole('button', { name: 'Next' });

/** The step is shown, with its target and the whole card on the screen */
async function shows(page: Page, k: number) {
  const [target, title] = TITLES[k]!;
  await expect(card(page).getByRole('heading')).toHaveText(title);
  await expect(card(page)).toContainText(`${k + 1} of ${TITLES.length}`);
  await expect(page.locator(`[data-tour="${target}"]`)).toBeInViewport();
  await expect(card(page)).toBeInViewport({ ratio: 0.99 });
  if (['tools', 'python', 'change', 'heading', 'database', 'contribute', 'site'].includes(target)) {
    // small enough to be seen whole, next to the card
    await expect(async () => {
      const [a, b] = [await page.locator(`[data-tour="${target}"]`).boundingBox(), await card(page).boundingBox()];
      const height = page.viewportSize()!.height;
      expect(a!.y, target).toBeGreaterThanOrEqual(-1);
      expect(a!.y + a!.height, target).toBeLessThanOrEqual(height + 1);
      const apart = a!.y + a!.height <= b!.y || b!.y + b!.height <= a!.y || a!.x + a!.width <= b!.x || b!.x + b!.width <= a!.x;
      expect(apart, `the card hides ${target}`).toBe(true);
    }).toPass({ timeout: 4000 });
  }
}

test('the invitation is shown until it is closed, and not on a link to a view', async ({ page }) => {
  const invitation = page.getByText('New to the explorer?');
  await page.goto('./?property=solubility');
  await expect(start(page)).toBeVisible();
  await expect(invitation).toBeHidden();
  await page.goto('./');
  await expect(invitation).toBeVisible();
  await page.getByRole('button', { name: 'Close the invitation' }).click();
  await expect(invitation).toBeHidden();
  await page.goto('./help/');
  await page.goto('./');
  await expect(start(page)).toBeVisible();
  await expect(invitation).toBeHidden();
});

for (const [screen, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['laptop', { width: 1366, height: 640 }],
  ['short window', { width: 1100, height: 480 }],
  ['tablet', { width: 820, height: 1000 }],
  ['phone', { width: 390, height: 800 }]
] as const) {
  test(`every step shows what it explains (${screen})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./');
    await page.getByRole('button', { name: 'Take a two-minute tour' }).click();
    await expect(page.getByText('New to the explorer?')).toBeHidden();
    for (let k = 0; k < TITLES.length; k++) {
      await shows(page, k);
      if (k === 2) await expect(page.getByText('spread of the records that cover each temperature')).toBeAttached();
      if (k === 4) await expect(page.getByRole('complementary', { name: 'Record' })).toContainText('Frauenfelder 1969');
      if (k < TITLES.length - 1) await next(page).click();
    }
    for (let k = TITLES.length - 2; k >= 0; k--) {
      await card(page).getByRole('button', { name: 'Back' }).click();
      await shows(page, k);
    }
  });
}

for (const how of ['Done', 'Escape', 'Close']) {
  test(`the view of the reader comes back (${how})`, async ({ page }) => {
    // tungsten is removed and added again, so that its colour is not the first
    await page.goto('./?property=diffusivity&material=tungsten,copper,nickel&year=1960-2000');
    await page.getByRole('button', { name: 'Remove Tungsten' }).click();
    await page.getByRole('button', { name: 'Remove Copper' }).click();
    await page.getByRole('button', { name: 'Pure metals' }).click();
    await page.getByRole('menuitemcheckbox', { name: /^Tungsten/ }).click();
    await page.keyboard.press('Escape');
    await page.locator('tbody tr').first().click();
    await expect(page).toHaveURL(/#htm:/);
    const view = async () => ({
      address: page.url(),
      stored: await page.evaluate(() => localStorage.getItem('htm-explorer')),
      rows: await page.locator('tbody tr').allTextContents(),
      colours: await page.locator('tbody .swatch').evaluateAll((all) => all.map((s) => s.getAttribute('style'))),
      record: await page.getByRole('complementary', { name: 'Record' }).getByRole('heading', { level: 2 }).textContent()
    });
    const before = await view();

    await start(page).click();
    for (let k = 0; k < TITLES.length - 1; k++) {
      await shows(page, k);
      expect(page.url()).toBe(before.address);
      await next(page).click();
    }
    if (how === 'Escape') await page.keyboard.press('Escape');
    else await card(page).getByRole('button', { name: how }).click();
    await expect(card(page)).toBeHidden();
    await expect(start(page)).toBeFocused();
    expect(await view()).toEqual(before);
  });
}

test('an address can start the tour', async ({ page }) => {
  await page.goto('./help/#tour');
  await page.getByRole('link', { name: 'take the tour' }).click();
  await shows(page, 0);
  await expect(page).not.toHaveURL(/tour/);
  await expect(page).toHaveURL(/material=tungsten,316l_steel/);
});

test('leaving during the tour comes back to the view of the reader', async ({ page }) => {
  await page.goto('./?property=solubility&material=nickel');
  await start(page).click();
  await next(page).click();
  await next(page).click();
  await card(page).getByRole('link', { name: 'How the spread is computed' }).click();
  await expect(page).toHaveURL(/\/help\/#spread$/);
  await expect(card(page)).toBeHidden();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Solubility' })).toHaveAttribute('aria-pressed', 'true');
  await expect(card(page)).toBeHidden();
});

test('another address ends the tour', async ({ page }) => {
  await page.goto('./?property=solubility&material=nickel');
  await start(page).click();
  await shows(page, 0);
  await page.evaluate(() => (location.hash = '#htm:W-D-H-frauenfelder1969'));
  await expect(card(page)).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Record' })).toContainText('Frauenfelder 1969');
});

test('the tour works with the keyboard, which stays in the card', async ({ page }) => {
  await page.goto('./?property=diffusivity');
  await start(page).press('Enter');
  await expect(next(page)).toBeFocused();
  await page.keyboard.press('/');
  await expect(next(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await shows(page, 1);
  for (let k = 0; k < 5; k++) {
    await page.keyboard.press('Tab');
    await expect(card(page).locator(':focus')).toHaveCount(1);
  }
  await card(page).getByRole('button', { name: 'Back' }).press('Enter');
  await shows(page, 0);
  await expect(next(page)).toBeFocused();
});
