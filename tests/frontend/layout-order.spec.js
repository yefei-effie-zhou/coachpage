import { expect, test } from '@playwright/test';
import { seedPaperWorkspace } from './paper-fixture.js';
const ids = (page, root, attr) => page.locator(root).locator('[' + attr + ']').evaluateAll((nodes, name) => nodes.map(node => node.getAttribute(name)), attr);
const deckIds = page => ids(page, '#collectionDesk', 'data-stack-key').then(keys => keys.filter(key => key.startsWith('deck:')));
const resourceIds = page => ids(page, '#resourceActiveList', 'data-resource-id');
const setScreenshot = (page, info, name) => page.screenshot({ path: info.outputPath(name + '.png') });

test('white document grid and compact list preserve records across resize and controls', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedPaperWorkspace(page);
  await page.goto('/?view=history');
  const grid = page.locator('#archiveDates');
  const rows = grid.locator('.archive-file-row');
  await expect(rows).toHaveCount(10);
  await setScreenshot(page, info, 'documents-list');
  await page.getByRole('button', { name: 'Grid view' }).click();
  for (const [width, name] of [[1440, 'documents-grid-after'], [1024, ''], [390, 'documents-mobile-grid'], [320, '']]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(rows).toHaveCount(10);
    const result = await rows.evaluateAll(nodes => {
      const cards = nodes.map(node => node.getBoundingClientRect());
      const parent = nodes[0].parentElement.getBoundingClientRect();
      const bottoms = nodes.map((node, i) => cards[i].bottom - node.querySelector('.archive-file-meta').getBoundingClientRect().bottom);
      return {
        heights: [...new Set(cards.map(card => Math.round(card.height)))],
        footers: [...new Set(bottoms.map(bottom => Math.round(bottom)))],
        widths: [...new Set(cards.map(card => Math.round(card.width)))],
        noStrayGeometry: nodes.every(node => !node.style.length && !node.querySelector('raven-paper')),
        contained: cards.every(card => card.left >= parent.left - 1 && card.right <= parent.right + 1),
        continuous: [...new Set(cards.map(card => Math.round(card.top)))].every((top, i, rowTops) => !i || top - rowTops[i - 1] - cards[0].height < 12),
      };
    });
    expect(result).toMatchObject({ noStrayGeometry: true, contained: true, continuous: true });
    expect(result.heights).toHaveLength(1);
    expect(result.widths).toHaveLength(1);
    expect(result.footers).toHaveLength(1);
    if (name) await setScreenshot(page, info, name);
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await page.reload();
  await expect(grid).toHaveAttribute('data-layout', 'grid');
  await page.locator('#archiveSort').selectOption('date');
  await page.locator('#archiveLanguageFilter').selectOption('nl');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Luisteroefeningen');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.locator('#archiveSearch').fill('雪国');
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await expect(page.locator('#archiveReader h2')).toHaveText('雪国');
  await page.locator('#backToArchiveList').click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('button', { name: 'List view' }).click();
  await setScreenshot(page, info, 'documents-mobile-list');
});

test('mouse drag, manual scopes and reload preserve independent deck placement', async ({ page, browserName }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedPaperWorkspace(page);
  await setScreenshot(page, info, 'collections-home');
  await page.getByRole('button', { name: /^Field notes on language/ }).click();
  await setScreenshot(page, info, 'collections-deck');
  await page.locator('#backToDesk').click();
  // Add one overlapping membership and two unsorted cards to the representative desk.
  await page.evaluate(async () => {
    const { NotebookSync } = await import('/__paper-test-sync.mjs');
    const scope = localStorage.getItem('dutch-transcript-notebook-v2-scope');
    const offline = async () => { throw new Error('Offline test'); };
    const engine = await NotebookSync.open({ scope, fetchState: offline, sendOperation: offline });
    try {
      await engine.put('resource', 'example-0', { deck_ids: ['fieldnotes', 'languages'] });
      for (const [id, name] of [['loose-1','Loose English phrasing'],['loose-2','日本語 — losse notities']]) {
        await engine.put('resource', id, { name, type: 'book', status: 'backlog', language_id: null, deck_ids: [] });
      }
    } finally { engine.close(); }
  });
  await page.reload();
  const moveBefore = async (source, target, name, touch = false) => {
    const a = await source.locator('[data-drag-stack]').boundingBox();
    const b = await target.boundingBox();
    const from = { x: Math.round(a.x + a.width / 2), y: Math.round(a.y + a.height / 2) };
    const to = { x: Math.round(b.x + b.width / 4), y: Math.round(b.y + b.height / 4) };
    if (!touch) {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 5 });
      await expect(target).toHaveAttribute('data-drop-target', 'before');
      await setScreenshot(page, info, name + '-drag');
      await page.mouse.up();
    } else {
      const session = await page.context().newCDPSession(page);
      try {
        await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
        await expect(target).toHaveAttribute('data-drop-target', 'before');
        await setScreenshot(page, info, name + '-drag');
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } finally { await session.detach(); }
    }
  };
  await page.locator('#organizeStacks').click();
  await setScreenshot(page, info, 'collections-organize');
  const desk = page.locator('[data-stack-key^="deck:"]');
  const reorderDecks = await deckIds(page);
  await moveBefore(desk.nth(1), desk.nth(0), 'deck');
  await expect.poll(() => deckIds(page)).toEqual([reorderDecks[1], reorderDecks[0], ...reorderDecks.slice(2)]);
  await setScreenshot(page, info, 'deck-drop');
  await page.locator('#doneOrganizing').click();
  await page.getByRole('button', { name: /^Listening Lab/ }).click();
  const other = await resourceIds(page);
  await page.locator('#backToDesk').click();
  await page.getByRole('button', { name: /^Field notes on language/ }).click();
  await page.locator('#organizeStacks').click();
  const board = page.locator('#resourceActiveList > [data-resource-id]');
  const original = await resourceIds(page);
  const first = original.indexOf('example-0');
  const second = first ? first : 1;
  await expect(page.locator('#toggleResourceSelection')).toBeHidden();
  await moveBefore(board.nth(second), board.nth(0), 'resource');
  const revised = [original[second], ...original.filter((_, index) => index !== second)];
  await expect.poll(() => resourceIds(page)).toEqual(revised);
  await expect(page.locator('#resourceSelectionBar')).toBeHidden();
  await page.locator('#doneOrganizing').click();
  await setScreenshot(page, info, 'resource-drop');
  await page.reload();
  await expect.poll(() => resourceIds(page)).toEqual(revised);
  await setScreenshot(page, info, 'resource-reload');
  await page.locator('#backToDesk').click();
  await page.getByRole('button', { name: /^Listening Lab/ }).click();
  await expect.poll(() => resourceIds(page)).toEqual(other);
  await page.locator('#backToDesk').click();
  await page.getByRole('button', { name: /^Unsorted/ }).click();
  await page.setViewportSize({ width: 390, height: 850 });
  await setScreenshot(page, info, 'collections-mobile');
  await page.locator('#organizeStacks').click();
  const loose = await resourceIds(page);
  await moveBefore(board.nth(1), board.nth(0), 'unsorted-mobile', browserName === 'chromium');
  await expect.poll(() => resourceIds(page)).toEqual([...loose].reverse());
  await setScreenshot(page, info, 'unsorted-mobile-drop');
  await page.reload();
  await expect.poll(() => resourceIds(page)).toEqual([...loose].reverse());
});
