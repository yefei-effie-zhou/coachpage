import { expect, test } from '@playwright/test';
import { seedPaperWorkspace } from './paper-fixture.js';

test('paper pieces measure their content, keep stable ink, and fit desktop and mobile', async ({ page, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await seedPaperWorkspace(page);
  const deck = page.getByRole('button', { name: /^Field notes on language and cinema/ });
  const cover = deck.locator('raven-paper');
  await expect(cover.locator('.paper-underleaf')).toHaveCount(3);
  const outline = cover.locator('.paper-edge path');
  await expect(outline).toHaveAttribute('d', /^M/);
  const path = await outline.getAttribute('d');
  await page.reload();
  await expect(deck.locator('.paper-edge path')).toHaveAttribute('d', path);
  await deck.click();

  const collection = page.locator('#resourceActiveList');
  const short = collection.getByText('Twin Peaks', { exact: true }).locator('xpath=ancestor::article[1]');
  const long = collection.getByRole('button', { name: /^The Museum of Unfinished Languages/ }).locator('xpath=ancestor::article[1]');
  await expect(short).toHaveAttribute('data-stock', 'ticket');
  await expect(long).toHaveAttribute('data-stock', 'book');
  await expect(long).toContainText('2 murmurs');
  await expect(long).toContainText('9/10');
  await expect(collection.locator('.desk-resource-card')).toHaveCount(12);
  await expect(page.locator('#resourceArchiveList')).not.toContainText('Completed');
  await expect(collection.locator('input[type=checkbox]').first()).toBeHidden();
  await expect.poll(async () => {
    const [a, b] = await Promise.all([short.boundingBox(), long.boundingBox()]);
    return Boolean(a && b && b.width > a.width * 1.9 && b.height > a.height);
  }).toBe(true);

  async function expectOrderedAndInside(container) {
    await expect.poll(() => container.evaluate(grid => {
      const bounds = grid.getBoundingClientRect();
      const rects = [...grid.querySelectorAll(':scope > [data-paper-size]')].map(card => card.getBoundingClientRect());
      return rects.every((rect, index) => {
        const previous = rects[index - 1];
        return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 &&
          (!previous || rect.top >= previous.top - 1) &&
          rects.slice(0, index).every(other => Math.min(rect.right, other.right) <= Math.max(rect.left, other.left) ||
            Math.min(rect.bottom, other.bottom) <= Math.max(rect.top, other.top));
      });
    })).toBe(true);
  }

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await expectOrderedAndInside(collection);
  }
  await page.locator('#backToDesk').click();
  await page.getByRole('button', { name: /^Reference 30 resources/ }).click();
  await expect(collection.locator('.desk-resource-card')).toHaveCount(30);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expectOrderedAndInside(collection);

  await page.goto('/?view=history');
  await page.getByRole('button', { name: 'Grid view' }).click();
  const documents = page.locator('#archiveDates');
  await expect(documents.locator('.archive-file-row')).toHaveCount(10);
  await expect(documents.locator('.archive-file-row input[type=checkbox]').first()).toBeHidden();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const visible = await documents.locator('.archive-file-row').evaluateAll(cards => cards.every(card => {
      const rect = card.getBoundingClientRect();
      const bounds = card.parentElement.getBoundingClientRect();
      return rect.left >= bounds.left && rect.right <= bounds.right + 1;
    }));
    expect(visible).toBe(true);
  }
  const heights = await documents.locator('.archive-file-row').evaluateAll(cards => new Set(cards.map(card => card.offsetHeight)).size);
  expect(heights).toBe(1);
});

test('pick and reload a paper recipe and compare all official stocks', async ({ page, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto('/?view=resources');
  await page.locator('#deskAddMenu > summary').click();
  await page.locator('#addDeskResource').click();
  const dialog = page.locator('#resourceComposer');
  const bounds = await dialog.boundingBox();
  expect(Math.abs(bounds.x + bounds.width / 2 - 600)).toBeLessThan(12);
  await page.locator('#resourceName').fill('Paper fixture');
  await page.screenshot({ path: test.info().outputPath('resource-dialog.png') });
  const picker = page.locator('#resourcePaperStyle paper-style-picker');
  await expect(picker.locator('select').first()).toBeHidden();
  await picker.getByRole('button', { name: /Edit appearance/ }).click();
  await expect(picker.locator('[data-paper-preview]')).toContainText('Paper fixture');
  await expect(page.locator('#resourceName')).toBeHidden();
  await expect(picker.locator('select').first()).toBeHidden();
  await picker.getByRole('button', { name: 'Browse All' }).click();
  await expect(picker.locator('[data-choice="stock"]')).toHaveCount(19);
  await picker.getByRole('button', { name: 'Sticky pink', exact: true }).click();
  await picker.getByRole('button', { name: 'Reset to default' }).click();
  await expect(picker.locator('[data-paper-preview] raven-paper')).toHaveAttribute('data-style', '');
  await picker.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(picker.locator('[data-appearance-summary]')).not.toContainText('Sticky pink');
  await picker.getByRole('button', { name: /Edit appearance/ }).click();
  await picker.getByRole('button', { name: 'Browse All' }).click();
  await picker.getByRole('button', { name: 'Sticky pink', exact: true }).click();
  await picker.getByRole('tab', { name: 'Tape' }).click();
  await picker.getByRole('button', { name: 'Washi gingham' }).click();
  await expect(picker.locator('[data-paper-preview] .paper-accessory-tape')).toHaveCount(1);
  await picker.getByText('Advanced Options', { exact: true }).click();
  await picker.locator('[data-part="edge"]').selectOption('mixed');
  await picker.locator('[data-part="rules"]').selectOption('ruled-hand');
  await picker.getByText('Advanced Options', { exact: true }).click();
  await picker.getByRole('tab', { name: 'Paper', exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('appearance-picker.png') });
  await picker.getByRole('button', { name: 'Done', exact: true }).click();
  await page.locator('#resourceForm button[type="submit"]').click();
  await expect(page.locator('#resourceComposer')).toBeHidden();
  await page.reload();
  await page.getByRole('button', { name: /^Unsorted 1 resource/ }).click();
  await expect(page.locator('#collectionStackStage .desk-resource-card raven-paper')).toHaveAttribute('data-style', 'sticky-pink/mixed/ruled-hand/stock/washi-gingham/none');
  const editCard = async () => {
    await page.locator('.desk-resource-card summary').click();
    await page.locator('.desk-resource-card').getByRole('button', { name: 'Edit', exact: true }).click();
    await picker.getByRole('button', { name: /Edit appearance/ }).click();
  };
  await editCard();
  await picker.getByRole('button', { name: 'Kraft', exact: true }).click();
  await picker.getByRole('button', { name: 'Done', exact: true }).click();
  await page.locator('#resourceForm button[type="submit"]').click();
  await expect(page.locator('#collectionStackStage .desk-resource-card raven-paper')).toHaveAttribute('data-style', /^kraft\//);
  await page.reload();
  await expect(page.locator('#collectionStackStage .desk-resource-card raven-paper')).toHaveAttribute('data-style', /^kraft\//);
  await editCard();
  await picker.getByRole('button', { name: 'Reset to default' }).click();
  await picker.getByRole('button', { name: 'Done', exact: true }).click();
  await page.locator('#resourceForm button[type="submit"]').click();
  await expect(page.locator('#collectionStackStage .desk-resource-card raven-paper')).toHaveAttribute('data-style', '');
  await page.reload();
  await expect(page.locator('#collectionStackStage .desk-resource-card raven-paper')).toHaveAttribute('data-style', '');
  await page.locator('#backToDesk').click();
  await page.locator('#deskAddMenu > summary').click();
  await page.locator('#newDeskDeck').click();
  await page.locator('#newResourceDeck').fill('Paper deck');
  const deckPicker = page.locator('#addResourceDeckForm paper-style-picker');
  await deckPicker.getByRole('button', { name: /Edit appearance/ }).click();
  await deckPicker.getByRole('button', { name: 'Parchment', exact: true }).click();
  await deckPicker.getByRole('tab', { name: 'Details' }).click();
  await deckPicker.getByRole('button', { name: 'Bookmark', exact: true }).click();
  await deckPicker.getByRole('button', { name: 'Done', exact: true }).click();
  await page.locator('#addResourceDeckForm button[type="submit"]').click();
  await page.locator('#closeResourceDecks').click();
  await page.reload();
  const deck = page.getByRole('button', { name: /^Paper deck 0 resources/ });
  await expect(deck.locator('raven-paper')).toHaveAttribute('data-style', 'parchment/sold/sold/stock/none/none/stock/stock/corner/bookmark');
  await expect(deck.locator('.paper-accessory-bookmark')).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 740 });
  await page.locator('#deskAddMenu > summary').click();
  await page.locator('#addDeskResource').click();
  await page.locator('#resourcePaperStyle').getByRole('button', { name: /Edit appearance/ }).click();
  const mobile = await dialog.boundingBox();
  expect(mobile.x).toBeGreaterThanOrEqual(0);
  expect(mobile.x + mobile.width).toBeLessThanOrEqual(391);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#resourceName')).toBeVisible();
});

test('compact white document rows fit desktop and mobile', async ({ page, baseURL }, testInfo) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedPaperWorkspace(page);
  await page.goto('/?view=history');
  const list = page.locator('#archiveDates');
  await expect(list).toHaveAttribute('data-layout', 'list');
  const rows = list.locator('.archive-file-row');
  await expect(rows).toHaveCount(10);
  const row = rows.filter({ hasText: 'Twin Peaks' });
  await expect(row.locator('.archive-name')).toHaveCSS('font-weight', '600');
  await expect(row.locator('.archive-name')).toHaveCSS('font-size', '14.5px');
  await expect(row.locator('.archive-name')).toHaveCSS('letter-spacing', 'normal');
  await expect(row.locator('.archive-file-summary')).toHaveCSS('font-weight', '400');
  await expect(rows.locator('.archive-annotation-count')).toHaveText(['1 annotation']);
  await expect(rows.filter({ hasText: 'Luisteroefeningen' }).locator('.archive-file-meta')).toContainText('Dutch');
  await expect(row).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(row).toHaveCSS('border-radius', '5px');
  await expect(row).toHaveCSS('border-bottom-width', '0px');
  await expect(row).toHaveCSS('box-shadow', 'none');
  await expect(list).toHaveCSS('row-gap', '5px');
  await expect(row.locator('.archive-file-summary')).toHaveCSS('-webkit-line-clamp', '1');
  expect((await row.boundingBox()).height).toBeLessThanOrEqual(68);
  const meta = row.locator('.archive-file-meta');
  await expect(meta).toHaveCSS('grid-row-start', '1');
  await row.hover();
  await expect(row).toHaveCSS('background-color', 'rgb(238, 246, 239)');
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => [...document.fonts]
    .filter(face => face.status === 'loaded')
    .map(face => face.family.replace(/^["']|["']$/g, '')));
  expect(fonts).toEqual(expect.arrayContaining(['Source Sans 3 Variable', 'Noto Sans SC Variable', 'Noto Sans JP Variable']));
  await page.screenshot({ path: testInfo.outputPath('documents-typography-desktop.png') });

  await page.getByRole('button', { name: 'Grid view' }).click();
  await expect(row.locator('.archive-name')).toHaveCSS('font-family', /Source Sans 3 Variable/);
  await page.getByRole('button', { name: 'List view' }).click();

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(meta).toHaveCSS('grid-row-start', '2');
    await expect(list).toHaveCSS('row-gap', '5px');
    await expect(row.locator('.archive-name')).toHaveCSS('font-size', '14px');
    await expect(row.locator('.archive-name')).toHaveCSS('-webkit-line-clamp', '2');
    const inputSize = await page.locator('#archiveSearch').evaluate(input =>
      parseFloat(getComputedStyle(input).fontSize) * Number(document.body.style.zoom || 1));
    expect(inputSize).toBeGreaterThanOrEqual(16);
    const settings = await page.getByRole('button', { name: 'Settings', exact: true }).boundingBox();
    expect(settings.x + settings.width).toBeLessThanOrEqual(width);
    expect(await page.locator('html').evaluate(html => html.scrollWidth)).toBeLessThanOrEqual(width);
    expect((await row.locator('summary').boundingBox()).height).toBeGreaterThanOrEqual(44);
    if (width === 390) await page.screenshot({ path: testInfo.outputPath('documents-typography-mobile.png') });
  }
  await row.press('Enter');
  await expect(page.locator('#archiveReader')).toBeVisible();
  await expect(page.locator('#archiveReader h2')).toHaveText('Twin Peaks');
});
