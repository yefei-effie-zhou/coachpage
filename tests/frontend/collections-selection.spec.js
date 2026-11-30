import { expect, test } from '@playwright/test';
import { seedPaperWorkspace } from './paper-fixture.js';

async function openStack(page) {
  await seedPaperWorkspace(page);
  await page.getByRole('button', { name: /^Field notes on language/ }).click();
  await expect(page.locator('#resourceActiveList [data-resource-id]')).toHaveCount(12);
}

test('paper cards select in place with a mouse lift and persistent outline', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openStack(page);
  const stage = page.locator('#collectionStackStage');
  const first = stage.locator('[data-resource-id="example-0"]');
  const second = stage.locator('[data-resource-id="example-1"]');
  const paper = first.locator('.desk-resource-card');
  const title = first.locator('.desk-card-title');
  const toolbar = page.getByRole('group', { name: 'Resource selection' });
  const toggle = page.locator('#toggleResourceSelection');
  const done = page.locator('#doneOrganizing');
  await title.click();
  await expect(page.locator('#resourceDetailName')).toHaveText('Twin Peaks');
  await page.locator('#closeResourceDetail').click();

  await toggle.click();
  await expect(done).toBeFocused();
  await expect(page.locator('#organizeStacks')).toBeHidden();
  await expect(stage.locator('[data-drag-stack]')).toHaveCount(0);
  await expect(stage.locator('.resource-card input[type="checkbox"]')).toHaveCount(0);
  await expect(title).toHaveAttribute('aria-pressed', 'false');
  const original = await first.boundingBox();
  const mountedCard = await paper.elementHandle();
  await paper.hover();
  await expect(paper).toHaveCSS('translate', '0px -10px');
  await expect(paper).toHaveCSS('box-shadow', 'rgba(28, 35, 51, 0.22) 0px 12px 22px 0px');
  await expect(second.locator('.desk-resource-card')).toHaveCSS('translate', 'none');
  expect(await first.boundingBox()).toEqual(original);
  await first.locator('.desk-card-emoji').click();
  await expect(title).toHaveAttribute('aria-pressed', 'true');
  await done.hover();
  await expect(paper).toHaveCSS('translate', 'none');
  // Native outline widths are rounded differently under Raven's site zoom.
  await expect.poll(() => paper.evaluate(element => {
    const style = getComputedStyle(element);
    return style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) > 0 &&
      parseFloat(style.outlineOffset) > 2 && style.outlineColor !== 'rgba(0, 0, 0, 0)';
  })).toBe(true);
  expect(await mountedCard.evaluate(element => element.isConnected)).toBe(true);

  await second.locator('.desk-card-title').press('Enter');
  await expect(toolbar.getByRole('status')).toHaveText('2 selected');
  await expect(stage.locator('[data-selected]')).toHaveCount(2);
  await expect(page.locator('#resourceDetailDialog')).toBeHidden();
  await first.locator('.desk-resource-menu summary').click();
  await expect(first.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(toolbar.getByRole('status')).toHaveText('2 selected');
  await first.locator('.desk-resource-menu summary').click();
  await title.press('Space');
  await expect(toolbar.getByRole('status')).toHaveText('1 selected');
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(toolbar.getByRole('status')).toHaveText('13 selected');
  await toolbar.getByRole('button', { name: 'Deselect all' }).click();
  await expect(stage.locator('[data-selected]')).toHaveCount(0);
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click();
  await done.click();
  await expect(toolbar).toBeHidden();
  await expect(stage.locator('[data-selected], .desk-card-title[aria-pressed]')).toHaveCount(0);
});

test.describe('touch layout', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('tap selects and deselects without hover or opening the resource', async ({ page }) => {
    await openStack(page);
    await page.locator('#toggleResourceSelection').tap();
    const card = page.locator('#resourceActiveList [data-resource-id="example-0"]');
    await card.locator('.desk-card-emoji').tap();
    await expect(card.locator('.desk-card-title')).toHaveAttribute('aria-pressed', 'true');
    await expect(card.locator('.desk-resource-card')).toHaveCSS('translate', 'none');
    await expect(page.locator('#resourceDetailDialog')).toBeHidden();
    await card.locator('.desk-card-emoji').tap();
    await expect(card.locator('.desk-card-title')).toHaveAttribute('aria-pressed', 'false');
  });
});
