import { expect, test } from '@playwright/test';
import { seedPaperWorkspace } from './paper-fixture.js';

const sharedFixture = async (page, baseURL) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await seedPaperWorkspace(page);
};
const screenshot = (page, info, name) => page.screenshot({ path: info.outputPath(name + '.png') });
const chooseEmoji = async (dialog, label, glyph) => {
  await dialog.getByRole('button', { name: label }).click();
  await dialog.getByRole('textbox', { name: 'Paste emoji' }).fill(glyph);
  await dialog.getByRole('textbox', { name: 'Paste emoji' }).press('Enter');
};

async function expectFits(page, element, width) {
  const rect = await element.boundingBox();
  expect(rect.x).toBeGreaterThanOrEqual(-1);
  expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
  expect(await page.locator('html').evaluate(html => html.scrollWidth)).toBeLessThanOrEqual(width + 1);
}

test('Collection desk editors stay compact and persist Emoji, taxonomy and Deck appearance', async ({ page, baseURL }, info) => {
  await sharedFixture(page, baseURL);
  await expect(page.locator('#resourceSearch')).toBeVisible();
  await expect(page.locator('#collectionModeToolbar')).toBeVisible();
  await expect(page.locator('#doneOrganizing')).toBeHidden();
  await screenshot(page, info, 'collections-browse');
  await page.getByRole('button', { name: /^Field notes on language and cinema/ }).click();
  const card = page.locator('.desk-resource-card').filter({ hasText: 'The Museum of Unfinished Languages' }).first();
  const openEditor = async () => {
    await card.locator('summary').click();
    await card.getByRole('button', { name: 'Edit', exact: true }).click();
  };
  const dialog = page.locator('#resourceComposer');
  await openEditor();
  await expect(dialog.locator('#resourceTagSelection button')).toHaveCount(2);
  await expect(dialog.locator('#resourceTagOptions')).toBeHidden();
  await expect(dialog.locator('#resourceDeckSelection button')).toHaveCount(1);
  await dialog.locator('#resourceDeckSearch').focus();
  await expect(dialog.locator('#resourceDeckOptions')).not.toContainText('Field notes on language and cinema');
  await dialog.locator('#resourceDeckSearch').press('Escape');
  await expect(dialog.locator('#resourceDeckOptions')).toBeHidden();
  await dialog.locator('#resourceDeckSearch').click();
  await expect(dialog.locator('#resourceDeckOptions')).toBeVisible();
  await dialog.locator('#resourceDeckSearch').fill('Clippings');
  await dialog.locator('#resourceDeckSearch').press('Enter');
  await expect(dialog.locator('#resourceDeckSelection button')).toHaveCount(2);
  await dialog.locator('#resourceDescription').focus();
  await expect(dialog.locator('#resourceDeckOptions')).toBeHidden();
  await screenshot(page, info, 'resource-edit');
  await dialog.getByRole('button', { name: 'Edit resource emoji' }).click();
  await dialog.getByRole('searchbox', { name: 'Search emoji' }).fill('book');
  await expect(dialog.locator('.emoji-grid [data-emoji-choice]').first()).toBeVisible();
  await screenshot(page, info, 'emoji-picker');
  await dialog.getByRole('searchbox', { name: 'Search emoji' }).press('Escape');
  await expect(dialog).toBeVisible();
  await chooseEmoji(dialog, 'Edit resource emoji', '👩🏽‍💻');
  await expect(dialog.locator('.emoji-trigger')).toHaveText('👩🏽‍💻');

  await dialog.getByRole('button', { name: /Edit appearance/ }).click();
  const advanced = dialog.getByText('Advanced Options', { exact: true });
  await advanced.click();
  await expect(dialog.locator('[data-part="stock"]')).toBeVisible();
  await expect(dialog.locator('[data-part="edge"]')).toBeVisible();
  await screenshot(page, info, 'appearance-advanced');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save resource' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await openEditor();
  await expect(dialog.locator('.emoji-trigger')).toHaveText('👩🏽‍💻');
  await expect(dialog.locator('#resourceDeckSelection button')).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 800 });
  await expectFits(page, dialog, 390);
  await expect(dialog.getByRole('button', { name: 'Save resource' })).toBeInViewport();
  await screenshot(page, info, 'resource-mobile');
  await dialog.getByRole('button', { name: 'Edit resource emoji' }).click();
  await expectFits(page, dialog.locator('.emoji-popover'), 390);
  await dialog.getByRole('searchbox', { name: 'Search emoji' }).press('Escape');
  await dialog.getByRole('button', { name: /Edit appearance/ }).click();
  await advanced.click();
  await expectFits(page, dialog.locator('[data-part="edge"]'), 390);
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('#backToDesk').click();

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator('#organizeStacks').click();
  await expect(page.locator('#collectionModeToolbar')).toBeVisible();
  await expect(page.locator('#organizeStacks')).toBeHidden();
  await screenshot(page, info, 'collections-organize');
  const deck = page.locator('#resourceDeckDialog');
  await page.locator('#doneOrganizing').click();
  await page.locator('#deskAddMenu > summary').click();
  await page.locator('#newDeskDeck').click();
  await deck.locator('#newResourceDeck').fill('Cinema & 言語 — verzamelde notities');
  await deck.locator('#newResourceDeckDescription').fill('A shared shelf for Japanese cinema and Dutch reading notes.');
  await chooseEmoji(deck, 'Edit deck emoji', '🎞️');
  await screenshot(page, info, 'deck-create');
  await deck.getByRole('button', { name: 'Create', exact: true }).click();
  const row = deck.locator('.deck-manager-row').filter({ hasText: 'Cinema & 言語' });
  await row.locator('summary').click();
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(deck.locator('.emoji-trigger')).toHaveText('🎞️');
  await chooseEmoji(deck, 'Edit deck emoji', '🇳🇱');
  await screenshot(page, info, 'deck-edit');
  await deck.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row).toContainText('🇳🇱');
  await page.locator('#closeResourceDecks').click();

  const newStack = page.locator('.desk-stack').filter({ hasText: 'Cinema & 言語' });
  const newStackIndex = async () => (await page.locator('.desk-stack').allTextContents()).findIndex(text => text.includes('Cinema & 言語'));
  const before = await newStackIndex();
  await page.locator('#organizeStacks').click();
  await newStack.locator('summary').click();
  await newStack.getByRole('button', { name: 'Move left' }).click();
  await expect.poll(newStackIndex).toBe(before - 1);
  await page.reload();
  await expect.poll(newStackIndex).toBe(before - 1);
  await expect(newStack).toContainText('🇳🇱');
  await expect(page.locator('[data-drag-stack]')).toHaveCount(0);

  await page.keyboard.press('Control+k');
  await expect(page.locator('#resourceSearch')).toBeFocused();
  await page.locator('#resourceSearch').fill('verzamelde');
  await expect(page.locator('#spotlightResults')).toContainText('Cinema & 言語');
  await page.keyboard.press('Escape');
  await expect(page.locator('#spotlightResults')).toBeHidden();
  await page.locator('#openResourceSettings').click();
  const category = page.locator('.taxonomy-row').filter({ hasText: 'Books' });
  await category.locator('summary').click();
  await category.getByRole('button', { name: 'Edit', exact: true }).click();
  const config = page.locator('#resourceConfigDialog');
  await chooseEmoji(config, 'Edit category emoji', '🧑🏽‍🏫');
  await config.getByRole('button', { name: 'Save changes' }).click();
  await expect(category).toContainText('🧑🏽‍🏫');
  await page.reload();
  await expect(category).toContainText('🧑🏽‍🏫');
});

test('Notebook rail stays fixed and editor and reader outlines follow real headings', async ({ page, baseURL }, info) => {
  await sharedFixture(page, baseURL);
  const sidebar = page.locator('.layout > .side');
  await page.goto('/?view=editor');
  await expect(page.locator('#notebookOutline')).toBeHidden();
  const width = (await sidebar.boundingBox()).width;
  for (const [view, filename] of [['editor', 'sidebar-editor'], ['history', 'sidebar-documents'], ['cards', 'sidebar-flashcards'], ['practice', 'sidebar-practice'], ['settings', '']]) {
    await page.locator('[data-view="' + view + '"]').click();
    expect((await sidebar.boundingBox()).width).toBeCloseTo(width, 0);
    if (filename) await screenshot(page, info, filename);
  }

  await page.locator('.nav [data-view="editor"]').click();
  const editor = page.locator('#editorMount .tiptap');
  if (await page.locator('#newTextBtn').isVisible()) await page.locator('#newTextBtn').click();
  const text = '<p>Language practice · 学習のメモ · Nederlandse aantekeningen.</p>'.repeat(22);
  const html = '<h1>Understanding Society</h1>' + text +
    '<h2>社会関係と vertrouwen</h2>' + text + '<h3>建立信任 · Building trust</h3>' + text +
    '<h2>社会関係と vertrouwen</h2>' + text + '<p><strong>Bold paragraph, not a heading</strong></p>';
  await editor.focus();
  await editor.evaluate((element, markup) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/html', markup);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, html);
  const links = page.locator('#notebookOutlineLinks button');
  await expect(links).toHaveText(['Understanding Society', '社会関係と vertrouwen', '建立信任 · Building trust', '社会関係と vertrouwen']);
  const rail = await sidebar.boundingBox();
  const outline = await page.locator('#notebookOutline').boundingBox();
  expect(outline.x).toBeCloseTo(rail.x, 0);
  expect(outline.width).toBeCloseTo(rail.width, 0);
  expect(outline.y).toBeGreaterThan(rail.y + rail.height);
  await expect(links.nth(2)).toHaveAttribute('data-heading-level', '3');
  await links.nth(2).click();
  await expect(links.nth(2)).toHaveAttribute('aria-current', 'location');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(links.first()).toHaveAttribute('aria-current', 'location');
  await screenshot(page, info, 'document-outline');
  const heading = editor.locator('h3');
  await heading.click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' – updated');
  await expect(links.nth(2)).toContainText('updated');
  await page.locator('#docTitle').fill('Outline: understanding society');
  await page.locator('#saveAsNewBtn').click();
  await page.locator('.nav [data-view="history"]').click();
  await page.locator('.archive-file-row').filter({ hasText: 'Outline: understanding society' }).click();
  await expect(links.nth(2)).toContainText('updated');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#notebookOutline')).toBeHidden();
  await page.locator('#toggleContextReading').click();
  await page.locator('#readerOutlineTrigger').click();
  const mobile = page.locator('#mobileDocumentOutline');
  await expect(mobile).toBeVisible();
  await expectFits(page, mobile, 390);
  await screenshot(page, info, 'outline-mobile');
  await mobile.getByRole('button', { name: '社会関係と vertrouwen', exact: true }).last().click();
  await expect(mobile).toBeHidden();
  await expect(page.locator('#archiveContextReading h2').last()).toBeInViewport();
});

test('touch Deck reordering persists on a phone-sized desk', async ({ page, baseURL, browserName }) => {
  test.skip(browserName !== 'chromium', 'Dispatches real touch events through Chromium.');
  await sharedFixture(page, baseURL);
  await page.setViewportSize({ width: 390, height: 980 });
  await page.locator('#organizeStacks').click();
  const decks = page.locator('[data-stack-key^="deck:"]');
  const first = await decks.nth(0).getAttribute('data-stack-key');
  const second = await decks.nth(1).getAttribute('data-stack-key');
  const from = await decks.nth(1).locator('[data-drag-stack]').boundingBox();
  const to = await decks.nth(0).locator('.desk-stack-top').boundingBox();
  const origin = { x: Math.round(from.x + from.width / 2), y: Math.round(from.y + from.height / 2) };
  const target = { x: Math.round(to.x + to.width / 3), y: Math.round(to.y + to.height / 3) };
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [origin] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [target] });
    await expect(decks.nth(0)).toHaveAttribute('data-drop-target', /before|after/);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach();
  }
  await expect(decks.nth(0)).toHaveAttribute('data-stack-key', second);
  await expect(decks.nth(1)).toHaveAttribute('data-stack-key', first);
  await page.reload();
  await expect(decks.nth(0)).toHaveAttribute('data-stack-key', second);
});
