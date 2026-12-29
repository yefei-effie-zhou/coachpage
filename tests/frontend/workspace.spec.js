import { expect, test } from '@playwright/test';

const views = {
  editor: '#workspace',
  history: '#archiveView',
  cards: '#reviewView',
  settings: '#settingsView',
  resources: '#resourcesView',
  'resource-settings': '#resourceSettingsView',
};

const multilingualText = 'Keep this exact text: 设置、删除、ひらがな、café.';

test.beforeEach(async ({ page, baseURL }) => {
  // Keep the real application and its local IndexedDB, and isolate all cloud/media calls.
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL
    ? route.continue() : route.abort());

});

async function openView(page, view) {
  await page.goto(`/?view=${view}`);
  await expect(page.locator(`body[data-active-view="${view}"]:not([inert])`)).toBeVisible();
  await expect(page.locator(views[view])).toBeVisible();
}

test('visible application text stays in English, including failed sync', async ({ page }) => {
  await openView(page, 'editor');
  await page.evaluate(() => {
    const baseUrl = localStorage.getItem('dutch-transcript-notebook-v2-scope');
    localStorage.setItem('dutch-transcript-api-config', JSON.stringify({ baseUrl }));
  });
  await openView(page, 'editor');
  await expect(page.locator('#syncStatus')).toHaveText(/Sync failed/);
  await page.locator('#syncStatus').click();
  await expect(page.locator('#syncPopoverSummary')).toContainText('Sync failed');
  await page.keyboard.press('Escape');
  await expect(page.locator('#syncStatusPopover')).toBeHidden();
  if (await page.locator('#newTextBtn').isVisible()) await page.locator('#newTextBtn').click();
  await expect(page.getByRole('group', { name: 'Editor actions' }).getByRole('button', { name: 'Save document' })).toBeVisible();
  await expect(page.locator('.app > header').getByRole('button', { name: /Save document|Update history/ })).toHaveCount(0);
  for (const view of [...Object.keys(views), 'settings&section=connections', 'settings&section=data']) {
    if (view.includes('&')) {
      await page.goto(`/?view=${view}`);
      await expect(page.locator('body[data-active-view="settings"]:not([inert])')).toBeVisible();
    } else await openView(page, view);
    const copy = await page.locator('body').evaluate(body => {
      const content = '[data-user-content], [data-archive-user-content], [data-resource-user-content], #editorMount';
      const lines = [];
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (parent?.checkVisibility() && !parent.closest(content)) lines.push(node.textContent.trim());
      }
      for (const element of body.querySelectorAll('[aria-label], [title], [placeholder]')) {
        if (element.checkVisibility() && !element.closest(content)) {
          for (const attribute of ['aria-label', 'title', 'placeholder']) lines.push(element.getAttribute(attribute) || '');
        }
      }
      return lines.filter(line => /\p{Script=Han}/u.test(line));
    });
    expect(copy, view).toEqual([]);
  }
  await openView(page, 'resource-settings');
  await expect(page.getByRole('button', { name: 'Film & TV', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /^Languages/ }).click();
  await expect(page.getByRole('button', { name: 'Chinese', exact: true })).toBeVisible();
});

test('opening the local HTML file shows the working Documents entry point', async ({ page }) => {
  await page.unroute('**/*');
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.protocol === 'file:' ? route.continue() : route.abort();
  });
  await page.goto(new URL('../../index.html', import.meta.url).href);
  await expect(page.getByRole('heading', { name: 'Open the Raven preview' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Documents' })).toHaveAttribute('href', 'http://127.0.0.1:5174/?view=history');
  await expect(page.locator('.app')).toBeHidden();
});

async function expectNoHorizontalOverflow(page, selector) {
  const { overflow, offenders } = await page.locator(selector).evaluate(element => {
    const overflow = element.scrollWidth - element.clientWidth;
    if (overflow <= 1) return { overflow, offenders: [] };
    const right = element.getBoundingClientRect().right;
    const offenders = [...element.querySelectorAll('*')]
      .filter(child => child.getClientRects().length && child.getBoundingClientRect().right > right + 1)
      .slice(0, 8).map(child => child.id || child.className || child.tagName);
    return { overflow, offenders };
  });
  expect(overflow, `Horizontal overflow in ${selector}: ${offenders.join(', ')}`).toBeLessThanOrEqual(1);
}

async function expectWithin(page, childSelector, parentSelector) {
  const child = await page.locator(childSelector).boundingBox();
  const parent = await page.locator(parentSelector).boundingBox();
  expect(child, childSelector).not.toBeNull();
  expect(parent, parentSelector).not.toBeNull();
  expect(child.x, childSelector).toBeGreaterThanOrEqual(parent.x - 1);
  expect(child.x + child.width, childSelector).toBeLessThanOrEqual(parent.x + parent.width + 1);
}

test('settings and flashcards share the workspace paper', async ({ page }) => {
  for (const [view, inner] of [
    ['resource-settings', '.resource-settings-page, .resource-config-section'],
    ['settings', '.settings-page'],
    ['cards', '.review-page'],
  ]) {
    await openView(page, view);
    await expect(page.locator(views[view])).toHaveCSS('background-color', view === 'cards' ? 'rgba(0, 0, 0, 0)' : 'rgb(252, 248, 239)');
    for (const section of await page.locator(views[view]).locator(inner).all()) {
      await expect(section).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(section).toHaveCSS('background-image', 'none');
    }
  }
});

for (const width of [1440, 1024, 768, 390, 320]) {
  test(`all enabled workspaces fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const [view, selector] of Object.entries(views)) {
      await test.step(view, async () => {
        await openView(page, view);
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expectNoHorizontalOverflow(page, 'html');
        await expectWithin(page, selector, '#mainContent');
        await expectNoHorizontalOverflow(page, selector);
        if (view === 'history') {
          await expectWithin(page, '#archiveListHeader', '#archiveView');
          await expectNoHorizontalOverflow(page, '#archiveListHeader');
          await expectWithin(page, '.archive-filters', '#archiveListHeader');
          await expect(page.locator('#archiveSelectionBar')).toBeHidden();
          const filters = await page.locator('.archive-filters').boundingBox();
          const heading = await page.locator('.archive-heading').boundingBox();
          expect(filters.y).toBeGreaterThanOrEqual(heading.y + heading.height);
          await expect(page.getByRole('tablist', { name: 'Document scope' })).toBeVisible();
          if (width >= 1024) {
            const search = await page.locator('#archiveListHeader .archive-search').boundingBox();
            const controls = await page.locator('.archive-filter-controls').boundingBox();
            expect(Math.abs(search.y - controls.y)).toBeLessThan(4);
          }
        }
      });
    }
    expect(errors).toEqual([]);
  });
}

async function createDocument(page, title) {
  await openView(page, 'editor');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  const newText = page.locator('#newTextBtn');
  if (await newText.isVisible()) await newText.click();
  await page.locator('#docTitle').fill(title);
  await editor.fill(multilingualText);
  await page.locator('#saveAsNewBtn').click();
  await expect(newText).toBeVisible();
}

test('Document title defaults to English across languages and legacy drafts', async ({ page }) => {
  const title = page.getByRole('textbox', { name: 'Document title' });
  await openView(page, 'editor');
  await page.locator('#newTextBtn').click();
  await expect(title).toHaveValue('Untitled document');

  async function setLanguage(language, label) {
    await page.locator('#editorLanguageLabel').click();
    await page.locator(`label:has([data-language="${language}"])`).click();
    await expect(page.locator('#editorLanguageLabel')).toHaveText(label);
  }

  for (const [language, label] of [['ja', 'Japanese'], ['en', 'English'], ['nl', 'Dutch']]) {
    await setLanguage(language, label);
    await expect(title).toHaveValue('Untitled document');
  }
  await title.fill('我的自定义标题');
  await page.getByRole('textbox', { name: 'Document editor' }).fill(multilingualText);
  await setLanguage('ja', 'Japanese');
  await openView(page, 'editor');
  await expect(title).toHaveValue('我的自定义标题');

  for (const legacyTitle of ['荷兰语文本', '日语文本', '英语文本']) {
    await page.evaluate(oldTitle => {
      const key = Object.keys(localStorage).find(key => key.startsWith('dutch-transcript-notebook-v2:') && !key.endsWith(':backup'));
      const draft = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...draft, title: oldTitle }));
    }, legacyTitle);
    await openView(page, 'editor');
    await expect(title).toHaveValue('Untitled document');
  }

  await title.fill('');
  await page.locator('#saveAsNewBtn').click();
  await expect(page.locator('#newTextBtn')).toBeVisible();
  await page.locator('[data-view="history"]').click();
  await expect(page.locator('.archive-name')).toHaveText('Untitled document');
});

test('Documents search, layout, reader, update, export and trash', async ({ page }) => {
  await createDocument(page, 'Documents QA – 语言记录');
  await createDocument(page, 'Another note');
  await page.locator('[data-view="history"]').click();
  await expect(page.locator('.archive-file-row')).toHaveCount(2);
  const documents = page.locator('#archiveView');
  await expect(documents).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(documents).toHaveCSS('background-image', 'none');
  await expect(documents).toHaveCSS('box-shadow', 'none');
  await expect(documents.locator('.archive-search')).toHaveCSS('border-radius', '10px');
  await expect(documents.locator('.archive-file-row').first()).toHaveCSS('border-radius', '7px');
  await expect(documents.locator('.archive-file-row').first()).toHaveCSS('background-color', 'rgb(252, 251, 247)');
  await documents.screenshot({ path: test.info().outputPath('documents-desk.png') });
  await expect(page).toHaveTitle('Raven · Language Workspace');
  await expect(page.locator('#archiveClearFilters')).toBeHidden();
  await expect(page.locator('#archiveSelectionBar')).toBeHidden();
  await page.getByRole('tab', { name: 'All documents' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Trash' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Trash' }).press('ArrowLeft');
  await page.locator('#archiveSearch').fill('语言记录');
  await expect(page.locator('#archiveClearFilters')).toBeVisible();
  const row = page.locator('.archive-file-row');
  await expect(row).toHaveCount(1);
  await page.locator('[data-archive-layout="grid"]').click();
  await expect(page.locator('#archiveDates')).toHaveAttribute('data-layout', 'grid');
  await row.locator('.archive-file-summary').click();
  await expect(page.locator('.archive-transcript')).toHaveText(multilingualText);
  await expect(documents).not.toHaveCSS('background-image', 'none');
  await page.locator('#backToArchiveList').click();
  await expect(documents).toHaveCSS('background-image', 'none');
  await row.locator('summary[data-menu-archive-id]').click();
  await row.getByRole('button', { name: 'View details' }).click();
  await expect(page.locator('#archiveDetails')).toBeVisible();
  await expectWithin(page, '#archiveDetails', '#archiveView');
  await page.locator('#archiveDetailsClose').click();

  const menu = row.locator('summary[data-menu-archive-id]');
  await menu.press('Enter');
  await expect(row.getByRole('button', { name: 'Open document' })).toBeVisible();
  await menu.press('Escape');
  await expect(row.getByRole('button', { name: 'Open document' })).toBeHidden();
  await menu.click();
  await row.locator('[data-open-archive-id]').click();
  await expect(page.locator('#archiveListHeader')).toBeHidden();
  await expect(page.locator('#archiveReader')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.archive-transcript')).toHaveText(multilingualText);
  await page.locator('#editArchiveContent').click();
  await expect(page.getByRole('group', { name: 'Editor actions' }).getByRole('button', { name: 'Save document' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Document editor' }).fill(`Updated. ${multilingualText}`);
  await page.locator('#updateHistoryBtn').click();
  await expect(page.locator('#updateHistoryBtn')).toBeHidden();
  await page.locator('[data-view="history"]').click();
  await expect(page.locator('.archive-transcript')).toHaveText(`Updated. ${multilingualText}`);
  await page.locator('#backToArchiveList').click();

  if (await page.locator('#toggleArchiveSelection').getAttribute('aria-pressed') === 'false') {
    await expect(row.locator('[data-select-archive-id]').first()).toBeHidden();
    await page.locator('#toggleArchiveSelection').click();
  }
  await page.locator('#archiveSelectAll').check();
  await expect(page.locator('#archiveSelectionCount')).toHaveText('1 selected');
  await expect(page.locator('#archiveSelectionBar')).toBeVisible();
  const downloaded = page.waitForEvent('download');
  await page.locator('#archiveExportSelected').click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.json$/);
  await page.locator('#archiveClearSelection').click();
  await expect(page.locator('#archiveSelectionBar')).toBeHidden();
  await menu.click();
  await row.getByRole('button', { name: 'Rename' }).click();
  await expect(row.locator('.archive-rename-input')).toBeFocused();
  await row.locator('.archive-rename-input').fill('Renamed – 语言记录');
  await row.locator('.archive-rename-input').press('Enter');
  await expect(row.locator('.archive-name')).toHaveText('Renamed – 语言记录');
  await menu.click();
  await row.locator('[data-delete-archive-id]').click();
  await page.locator('#confirmAccept').click();
  await expect(row).toHaveCount(0);
  await page.locator('[data-archive-scope="trash"]').click();
  await expect(row).toHaveCount(1);
  await menu.click();
  await row.locator('[data-restore-archive-id]').click();
  if (await page.locator('#confirmDialog').isVisible()) await page.locator('#confirmAccept').click();
  await page.locator('[data-archive-scope="all"]').click();
  await expect(row).toHaveCount(1);
  await page.locator('#archiveClearFilters').click();
  await expect(page.locator('#archiveClearFilters')).toBeHidden();
  await page.locator('[data-archive-layout="list"]').click();
  await expect(row).toHaveCount(2);
  if (await page.locator('#toggleArchiveSelection').getAttribute('aria-pressed') === 'false') {
    await expect(row.locator('[data-select-archive-id]').first()).toBeHidden();
    await page.locator('#toggleArchiveSelection').click();
  }
  await page.locator('#archiveSelectAll').check();
  await expect(page.locator('#archiveSelectionCount')).toHaveText('2 selected');
  await page.locator('#archiveDeleteSelected').click();
  await page.locator('#confirmAccept').click();
  await expect(row).toHaveCount(0);
  await expect(page.locator('#archiveSelectionBar')).toBeHidden();
  await page.getByRole('tab', { name: 'Trash' }).click();
  await expect(row).toHaveCount(2);
});

test('Collections create, language grouping, filter, and return with Back', async ({ page }) => {
  await openView(page, 'resources');
  await page.locator('#deskAddMenu > summary').click();
  await page.locator('#addDeskResource').click();
  await page.locator('#resourceName').fill('参考资料 – café');
  await page.locator('#resourceLanguage').selectOption({ label: 'English' });
  for (const tag of ['Grammar', 'Speaking']) {
    await page.locator('#resourceTagSearch').fill(tag);
    await page.locator('[data-create-resource-tag]').click();
    await expect(page.locator('#resourceTagSelection')).toContainText(tag);
  }
  await page.locator('#resourceForm button[type="submit"]').click();
  await expect(page.locator('#collectionDesk')).toContainText('Unsorted');
  await page.locator('#resourceGrouping').selectOption('language');
  await page.getByRole('button', { name: /^English 1 resource/ }).click();
  await expect(page.locator('#resourceActiveList .resource-card')).toHaveCount(1);
  await page.locator('#backToDesk').click();
  await page.locator('#resourceGrouping').selectOption('tag');
  await page.getByRole('button', { name: /^Grammar 1 resource/ }).click();
  await expect(page.locator('#resourceActiveList .resource-card')).toHaveCount(1);
  await page.locator('#backToDesk').click();
  await page.getByRole('button', { name: /^Speaking 1 resource/ }).click();
  await expect(page.locator('#resourceActiveList input[type="checkbox"]')).toHaveCount(0);
  await page.locator('#toggleResourceSelection').click();
  await page.locator('#resourceActiveList .desk-card-title').press('Space');
  await expect(page.locator('#resourceActiveList .desk-card-title')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#resourceSelectionCount')).toHaveText('1 selected');
  await page.getByLabel('More bulk actions').click();
  await page.getByRole('button', { name: 'Change status', exact: true }).click();
  await page.locator('#resourceBatchValue').selectOption('completed');
  await page.locator('#applyResourceBatchAction').click();
  await expect(page.locator('#resourceArchiveList .resource-card')).toHaveCount(1);
  await page.locator('#backToDesk').click();
  await page.locator('#resourceGrouping').selectOption('none');
  await page.getByRole('button', { name: /^All resources 1 resource/ }).click();
  await expect(page.locator('#resourceArchiveList .resource-card')).toHaveCount(1);
  await page.locator('#deskFilters > summary').click();
  await page.locator('#resourceStatusFilter').selectOption('backlog');
  await expect(page.locator('#collectionStackStage .resource-card')).toHaveCount(0);
  await page.locator('[data-product-view="notebook"]').click();
  await page.goBack();
  await expect(page.locator('#resourcesView')).toBeVisible();
  await expect(page.locator('#resourceStatusFilter')).toHaveValue('backlog');
});

test('Collection Desk remembers order and keeps ratings and multilingual murmurs with their resource', async ({ page }) => {
  await openView(page, 'resources');
  await page.locator('#manageResourceDecks').click();
  for (const [name, cover] of [['Film notes', 'clay'], ['Language lab', 'blue']]) {
    await page.locator('#newDeckInManager').click();
    await page.locator('#newResourceDeck').fill(name);
    const appearance = page.locator('#addResourceDeckForm paper-style-picker');
    await appearance.getByRole('button', { name: /Edit appearance/ }).click();
    await appearance.getByText('Advanced Options', { exact: true }).click();
    await page.locator('#newDeckCover').selectOption(cover);
    await appearance.getByRole('button', { name: 'Done', exact: true }).click();
    await page.locator('#addResourceDeckForm button[type="submit"]').click();
    await expect(page.locator('#resourceDeckSettings')).toContainText(name);
  }
  await page.locator('#closeResourceDecks').click();
  await page.locator('#organizeStacks').click();
  const first = page.locator('.desk-stack').filter({ hasText: 'Film notes' });
  const second = page.locator('.desk-stack').filter({ hasText: 'Language lab' });
  await expect(second).toHaveAttribute('data-cover', 'blue');
  await second.locator('[data-drag-stack]').dragTo(first.locator('.desk-stack-top'), { targetPosition: { x: 24, y: 32 } });
  await expect(page.locator('.desk-stack').first()).toContainText('Language lab');
  await openView(page, 'resources');
  await expect(page.locator('.desk-stack').first()).toContainText('Language lab');

  await page.getByRole('button', { name: /^Film notes 0 resources/ }).click();
  for (const name of ['Cinema notebook', 'Second film']) {
    await page.getByRole('button', { name: 'Add resource' }).click();
    await expect(page.locator('#resourceComposer')).toBeVisible();
    await page.locator('#resourceName').fill(name);
    await page.locator('#resourceForm button[type="submit"]').click();
    await expect(page.locator('#resourceComposer')).toBeHidden();
  }
  await expect(page.locator('#resourceActiveList .resource-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Cinema notebook', exact: true }).click();
  await expect(page.locator('#resourceDetailName')).toHaveText('Cinema notebook');
  await page.locator('#detailResourceStatus').selectOption('active');
  await page.getByRole('button', { name: 'Rate 8 out of 10', exact: true }).click();
  await expect(page.locator('#ratingValue')).toHaveText('8/10');
  await expect(page.locator('#detailResourceStatus')).toHaveValue('active');
  await page.getByRole('button', { name: 'Add murmur' }).click();
  await page.locator('#murmurText').fill('Cinéma notes\nまた見たい。中文摘抄。');
  await page.getByRole('button', { name: 'Save murmur' }).click();
  await expect(page.locator('.murmur-note p')).toHaveText('Cinéma notes\nまた見たい。中文摘抄。');
  await page.locator('.murmur-note').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('#murmurText').fill('Cinéma notes\nまた見たい。中文摘抄。 Café');
  await page.getByRole('button', { name: 'Save murmur' }).click();
  await expect(page.locator('.murmur-note p')).toContainText('Café');
  await page.locator('#detailStackResources').getByRole('button', { name: 'Second film' }).click();
  await expect(page.locator('#ratingValue')).toHaveText('Unrated');

  await page.keyboard.press('Control+k');
  await page.locator('#resourceSearch').fill('cinmea');
  await expect(page.locator('#spotlightResults')).toContainText('Resources');
  await expect(page.locator('#spotlightResults')).toContainText('Murmurs');
  await page.locator('#resourceSearch').fill('摘抄');
  await expect(page.locator('#spotlightResults mark')).toHaveText('摘抄');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#resourceDetailName')).toHaveText('Cinema notebook');
  await expect(page.locator('.murmur-note')).toBeFocused();
  await expect(page.locator('#ratingValue')).toHaveText('8/10');
  await page.reload();
  await expect(page.locator('#ratingValue')).toHaveText('8/10');
  await expect(page.locator('.murmur-note p')).toContainText('中文摘抄。');
  await page.locator('#closeResourceDetail').click();
  await page.locator('#deskFilters > summary').click();
  await page.locator('#resourceSort').selectOption('rating-desc');
  await expect(page.locator('#resourceActiveList .resource-card').first()).toContainText('Cinema notebook');
  await page.locator('#resourceRatingFilter').selectOption('8');
  await expect(page.locator('#resourceActiveList .resource-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Cinema notebook', exact: true }).click();
  await page.getByRole('button', { name: 'Clear rating' }).click();
  await expect(page.locator('#ratingValue')).toHaveText('Unrated');
  await page.locator('.murmur-note').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.locator('#confirmAccept').click();
  await expect(page.locator('#murmurTimeline')).toContainText('No murmurs yet.');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page, 'html');
  await expectNoHorizontalOverflow(page, '#resourceDetailDialog');
  await page.locator('#closeResourceDetail').click();
  await page.locator('#deskFilters > summary').click();
  await expectNoHorizontalOverflow(page, 'html');
});

test('Resource settings categories keep links through editing, merging, and removal', async ({ page }) => {
  await openView(page, 'resource-settings');
  const types = page.getByRole('tab', { name: /^Resource types/ });
  const tags = page.getByRole('tab', { name: /^Tags/ });
  const languages = page.getByRole('tab', { name: /^Languages/ });
  const row = name => page.locator('.taxonomy-row').filter({ has: page.getByRole('button', { name, exact: true }) });
  const action = async (name, verb) => {
    const category = row(name);
    await category.locator('summary').click();
    await category.getByRole('button', { name: verb, exact: true }).click();
  };
  const create = async (kind, name) => {
    await page.getByRole('button', { name: `New ${kind}`, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: `New ${kind}` });
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(dialog).toBeHidden();
    await expect(row(name)).toBeVisible();
  };
  await types.press('ArrowRight');
  await expect(tags).toHaveAttribute('aria-selected', 'true');
  await expect(tags).toHaveText('Tags 0');
  await expect(page.locator('#taxonomyToolbar')).toBeHidden();
  await expect(page.getByText('No tags yet.')).toBeVisible();
  await create('tag', 'Speaking');
  await create('tag', 'Conversation');
  await expect(tags).toHaveText('Tags 2');
  await expect(page.locator('#taxonomyToolbar')).toBeVisible();
  await page.locator('#taxonomySearch').fill('Conversation');
  await expect(row('Speaking')).toHaveCount(0);
  await action('Conversation', 'Edit');
  const editor = page.getByRole('dialog', { name: 'Edit tag' });
  await editor.getByLabel('Name', { exact: true }).fill('Practice');
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).toBeHidden();
  await page.locator('#taxonomySearch').fill('');
  await expect(row('Practice')).toBeVisible();
  await types.click();
  await create('type', 'Clips');
  await languages.click();
  await create('language', 'Italian');
  await action('Italian', 'Remove');
  await expect(page.getByRole('dialog', { name: 'Remove language' })).toBeVisible();
  await page.locator('#confirmAccept').click();
  await expect(row('Italian')).toHaveCount(0);

  await page.locator('#closeResourceSettings').click();
  await page.locator('#deskAddMenu > summary').click();
  await page.locator('#addDeskResource').click();
  await page.locator('#resourceName').fill('Practice clip');
  await page.locator('#resourceType').selectOption({ label: 'Clips' });
  for (const tag of ['Practice', 'Speaking']) {
    await page.locator('#resourceTagSearch').focus();
    await page.locator('#resourceTagOptions').getByRole('checkbox', { name: tag, exact: true }).click();
    await expect(page.locator('#resourceTagSelection')).toContainText(tag);
  }
  await page.locator('#resourceForm button[type="submit"]').click();
  await expect(page.locator('#collectionDesk')).toContainText('1 resource');
  await page.locator('#openResourceSettings').click();
  await tags.click();
  await page.locator('#taxonomySort').selectOption('count-desc');
  await expect(row('Speaking').locator('.taxonomy-count')).toHaveText('1');
  await action('Speaking', 'Merge');
  const merge = page.getByRole('dialog', { name: 'Merge tag' });
  await expect(merge.locator('#taxonomyMergeSource')).toHaveText('Speaking');
  await expect(merge.getByText('Practice clip', { exact: true })).toBeVisible();
  await merge.getByLabel('Move to').selectOption({ label: 'Practice' });
  await merge.getByRole('button', { name: 'Merge', exact: true }).click();
  await expect(row('Speaking')).toHaveCount(0);
  await expect(row('Practice').locator('.taxonomy-count')).toHaveText('1');

  await types.click();
  await action('Clips', 'Remove');
  const reassign = page.getByRole('dialog', { name: 'Reassign and remove type' });
  await expect(reassign.getByText('Practice clip', { exact: true })).toBeVisible();
  await reassign.getByLabel('Move to').selectOption({ label: 'Film & TV' });
  await reassign.getByRole('button', { name: 'Reassign and remove', exact: true }).click();
  await expect(row('Clips')).toHaveCount(0);
  await row('Film & TV').getByRole('button', { name: 'Film & TV', exact: true }).click();
  await expect(page.locator('#resourcesView')).toBeVisible();
  await expect(page.locator('#resourceTypeFilter')).toHaveValue('movie_series');
  await expect(page.locator('.resource-card').getByRole('button', { name: 'Practice', exact: true })).toHaveCount(1);
});

test('header settings opens from Collections without replacing the last Notebook view', async ({ page }, info) => {
  await openView(page, 'history');
  const settings = page.locator('header').getByRole('button', { name: 'Settings', exact: true });
  await expect(page.locator('.side [data-view="settings"]')).toHaveCount(0);
  await page.locator('[data-product-view="resources"]').click();
  await expect(page.locator('#resourcesView')).toBeVisible();
  await settings.click();
  await expect(page.locator('#settingsView')).toBeVisible();
  await expect(settings).toHaveAttribute('aria-current', 'page');
  await page.locator('.app > header').screenshot({ path: info.outputPath('header.png') });
  await page.locator('[data-product-view="notebook"]').click();
  await expect(page.locator('#archiveView')).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await settings.click();
  await expect(page.locator('#settingsView')).toBeVisible();
  await page.locator('.app > header').screenshot({ path: info.outputPath('mobile.png') });
});

test('System Rounded persists for the interface without overriding notes', async ({ page }, info) => {
  await openView(page, 'settings');
  const font = page.getByLabel('System font', { exact: true });
  await font.selectOption({ label: 'System Rounded' });
  await expect(page.locator('.system-font-preview')).toHaveCSS('font-family', /^ui-rounded,/);
  await page.reload();
  await expect(font).toHaveValue('rounded');
  await expect(page.locator('[data-view="editor"]')).toHaveCSS('font-family', /^ui-rounded,/);
  await page.locator('#settingsView').screenshot({ path: info.outputPath('rounded.png') });
  await page.locator('[data-view="editor"]').click();
  await expect(page.locator('.tiptap')).toHaveCSS('font-family', /Nunito/);
});

test('System font persists without changing notes, and media controls open', async ({ page }, info) => {
  await openView(page, 'settings');
  const font = page.getByLabel('System font', { exact: true });
  await expect(font).toHaveValue('hand');
  await font.selectOption('serif');
  await expect(page.locator('.system-font-preview')).toHaveCSS('font-family', /Georgia/);
  await page.locator('#settingsGeneral').screenshot({ path: info.outputPath('system-font.png') });
  await page.reload();
  await expect(font).toHaveValue('serif');
  await expect(page.locator('[data-view="editor"]')).toHaveCSS('font-family', /Georgia/);
  await page.locator('[data-view="editor"]').click();
  await expect(page.locator('.tiptap')).toHaveCSS('font-family', /Nunito/);
  await expect(page.locator('#docTitle')).toHaveCSS('font-family', /Kevin Sans/);
  await page.locator('#openMediaBtn').click();
  await expect(page.locator('#mediaSwitcher')).toBeVisible();
  await page.locator('#showAudioMedia').click();
  await expect(page.getByRole('region', { name: 'Audio', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Embed link' })).toBeVisible();
});

test('Flashcard management remains available with daily review hidden', async ({ page }) => {
  await openView(page, 'editor');
  await expect(page.locator('[data-view="daily-review"]')).toBeHidden();
  await expect(page.locator('#flashcardPanel')).toBeHidden();
  await expect(page.locator('#notebookOutline')).toBeHidden();
  await expect(page.locator('#startReview')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Mastery', exact: true })).toBeHidden();
  await page.getByRole('button', { name: /^Flashcards/ }).click();
  await expect(page.locator('#reviewView')).toBeVisible();
  await expect(page.locator('#notebookRight')).toBeHidden();
  await page.locator('#addReviewCard').click();
  await page.locator('#reviewCardLanguage').selectOption('nl');
  await page.locator('#reviewCardText').fill('café');
  await page.locator('#reviewCardSentence').fill('Ik drink koffie in het café.');
  await page.locator('#reviewCardMeaning').fill('删除');
  await page.locator('#saveReviewCard').click();
  await expect(page.locator('#reviewCardDialog')).toBeHidden();
  await page.locator('#reviewSearch').fill('删除');
  const card = page.locator('#reviewList .flashcard');
  await expect(card).toHaveCount(1);
  await card.locator('[data-review-toggle]').click();
  await expect(card.getByText('删除', { exact: true })).toBeVisible();
  await expect(card.locator('.review-history')).toHaveCount(0);
  await page.goto('/?view=daily-review');
  await expect(page).toHaveURL(/\?view=cards$/);
  await expect(page.locator('#reviewView')).toBeVisible();
  await expect(page.locator('#dailyReviewView')).toBeHidden();
  await expect(card).toHaveCount(1);
  await openView(page, 'settings');
  await expect(page.locator('#intervalInput')).toBeHidden();
  await page.locator('#audioSpeed').selectOption('0.85');
  await expect(page.locator('#audioSpeedStatus')).toHaveText('Saved');
  await openView(page, 'settings');
  await expect(page.locator('#audioSpeed')).toHaveValue('0.85');
});

test('Settings tabs, connection dialogs and preference autosave preserve the stored draft', async ({ page }) => {
  await openView(page, 'settings');
  const general = page.getByRole('tab', { name: 'General' });
  const connections = page.getByRole('tab', { name: 'Connections' });
  await expect(general).toHaveAttribute('aria-selected', 'true');
  await general.press('ArrowRight');
  await expect(connections).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#apiSettings')).toBeHidden();
  await page.getByText('Manage connections', { exact: true }).click();
  await page.locator('#apiSettings').click();
  await expect(page.locator('#apiDialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#gptSettings').click();
  await expect(page.locator('#gptDialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(general).toHaveAttribute('aria-selected', 'true');

  await page.evaluate(() => {
    const scope = localStorage.getItem('dutch-transcript-notebook-v2-scope');
    const key = 'dutch-transcript-notebook-v2:' + encodeURIComponent(scope);
    const current = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...current, title: 'Draft from another tab', html: '<p>Latest draft.</p>' }));
  });
  await page.locator('#audioSpeed').selectOption('1.15');
  await expect(page.locator('#audioSpeedStatus')).toHaveText('Saved');
  await page.locator('#systemFont').selectOption('serif');
  await expect(page.locator('#systemFontStatus')).toHaveText('Saved');
  await openView(page, 'editor');
  await expect(page.locator('#docTitle')).toHaveValue('Draft from another tab');
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toHaveText('Latest draft.');
  await openView(page, 'settings');
  await expect(page.locator('#audioSpeed')).toHaveValue('1.15');
  await expect(page.locator('#systemFont')).toHaveValue('serif');
  await page.locator('#resetSpeechSpeed').click();
  await expect(page.locator('#audioSpeed')).toHaveValue('1');
  await expect(page.getByRole('button', { name: 'Save settings', exact: true })).toHaveCount(0);
  await page.locator('#syncStatus').click();
  await page.locator('#syncStatusPopover .sync-technical > summary').click();
  await page.getByRole('button', { name: 'Open sync settings' }).click();
  await expect(page.getByRole('tab', { name: 'Data & Storage' })).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/section=data/);
  await expect(page.getByRole('heading', { name: 'Deleted content' })).toBeVisible();
});

test('Sync indicator distinguishes syncing, synced and a failed local save', async ({ page, baseURL }) => {
  const remote = 'https://raven-sync.test';
  await page.addInitScript(baseUrl => {
    localStorage.setItem('dutch-transcript-api-config', JSON.stringify({ baseUrl }));
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (window.failDraftSave && key.startsWith('dutch-transcript-notebook-v2:')) {
        throw new DOMException('Storage quota reached', 'QuotaExceededError');
      }
      return setItem.call(this, key, value);
    };
  }, remote);
  let release;
  let pulls = 0;
  const responseReady = new Promise(resolve => { release = resolve; });
  await page.route(remote + '/api/sync/state', async route => {
    const headers = {
      'access-control-allow-origin': baseURL,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'content-type',
    };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (++pulls > 1) await responseReady;
    await route.fulfill({ headers, json: { protocol: 2, epoch: 'test-epoch', head: 0, objects: [] } });
  });
  const indicator = page.locator('#syncStatus');
  try {
    await openView(page, 'editor');
    await expect(indicator).toHaveAttribute('data-sync-state', 'syncing');
  } finally {
    release();
  }
  await expect(indicator).toHaveAttribute('data-sync-state', 'synced');
  await page.evaluate(() => { window.failDraftSave = true; });
  await page.locator('#docTitle').fill('Unsaved draft');
  await expect(indicator).toHaveAttribute('data-sync-state', 'failed');
  await expect(indicator).toContainText('Save failed');
  await expect(page.locator('#docTitle')).toHaveValue('Unsaved draft');
  await page.evaluate(() => { window.failDraftSave = false; });
  await page.locator('#docTitle').fill('Saved draft');
  await expect(indicator).toHaveAttribute('data-sync-state', 'synced');
});

test('Backup round-trip stages data safely and rejects malformed JSON', async ({ page }) => {
  await createDocument(page, 'Backup QA');
  await page.locator('[data-view="settings"]').click();
  await page.getByRole('tab', { name: 'Data & Storage' }).click();
  await expect(page.getByRole('button', { name: 'Download full backup' })).toHaveCount(1);
  await expect(page.locator('#backupFile')).toBeHidden();
  const downloaded = page.waitForEvent('download');
  await page.locator('#downloadBackup').click();
  const backup = await downloaded;
  expect(backup.suggestedFilename()).toMatch(/^notebook-backup-v3.*\.json$/);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose backup file' }).click();
  await (await chooser).setFiles(await backup.path());
  await expect(page.locator('#confirmDialog')).toBeVisible();
  await page.locator('#confirmAccept').click();
  await expect(page.locator('#backupRestoreStatus')).toContainText(/Backup kept|already saved/);
  await page.getByText('View backup history', { exact: false }).click();
  await expect(page.getByText('Preserved backup 1', { exact: true })).toBeVisible();
  await page.locator('#backupFile').setInputFiles({
    name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{broken'),
  });
  await expect(page.locator('#backupRestoreStatus')).toContainText('Could not read this backup');
  await page.locator('[data-view="history"]').click();
  await expect(page.locator('.archive-file-row')).toHaveCount(1);
  await expect(page.locator('.archive-file-row')).toContainText('Backup QA');
});


test('Site font scale defaults to 90% and respects a saved preference', async ({ page }) => {
  const body = page.locator('body');
  const fontControl = page.locator('#siteFontControl summary');
  const scale = page.locator('#siteFontScale');
  await openView(page, 'editor');
  await expect(body).toHaveCSS('zoom', '0.9');
  await fontControl.click();
  await expect(page.locator('#siteFontScaleValue')).toHaveText('90% · Default');
  await page.locator('#decreaseSiteFont').click();
  await expect(scale).toHaveValue('85');
  for (let step = 0; step < 3; step++) await page.locator('#increaseSiteFont').click();
  await expect(scale).toHaveValue('100');
  await openView(page, 'resources');
  await expect(body).toHaveCSS('zoom', '1');
  await fontControl.click();
  await expect(page.locator('#siteFontScaleValue')).toHaveText('100%');
  await page.locator('#resetSiteFont').click();
  await expect(body).toHaveCSS('zoom', '0.9');
  await expect(page.locator('#siteFontScaleValue')).toHaveText('90% · Default');
});

test('Documents toolbar remains usable at 125% text scale on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openView(page, 'history');
  await page.locator('#siteFontControl summary').click();
  const scale = page.locator('#siteFontScale');
  await scale.focus();
  await scale.press('End');
  await expect(scale).toHaveValue('125');
  await scale.press('Escape');
  await expect(page.locator('#siteFontControl')).not.toHaveAttribute('open', '');
  await expectWithin(page, '#archiveListHeader', '#archiveView');
  await expectWithin(page, '.archive-filters', '#archiveListHeader');
  await expectNoHorizontalOverflow(page, 'html');
  await expectNoHorizontalOverflow(page, '#archiveView');
  await page.locator('#archiveSearch').fill('nothing matches');
  await expect(page.locator('#archiveDates')).toContainText('No matching documents');
});
