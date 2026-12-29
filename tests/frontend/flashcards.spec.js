import { expect, test } from '@playwright/test';

const samples = [
  ['en', 'to take stock', 'We paused to take stock of what we had learned.', 'To assess the current situation.'],
  ['nl', 'voorlopig', 'Voorlopig blijf ik hier nog even zitten.\nIk blijf voorlopig in Nederland wonen.', 'For the time being.'],
  ['ja', '木漏れ日', '窓から木漏れ日が差し込んでいた。', 'Sunlight filtering through leaves.'],
  ['en', 'in the meantime and for as long as it takes', 'In the meantime, I’ll send a short note so everyone knows where we stand.', 'During the interval before something else happens.'],
  ['nl', 'gezellig', 'Het was gezellig aan tafel, ook al kende ik bijna niemand.', 'Warm, friendly, and pleasant.'],
  ['ja', '気がつく', '駅に着いてから、傘を忘れたことに気がついた。', 'To notice or realize something.'],
  ['en', 'a change of pace', 'The quiet train ride was a welcome change of pace.', ''],
];

test('flashcard visual views and independent controls', async ({ page, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.route('**/__flashcard-fixture.mjs', route => route.fulfill({
    path: new URL('../../assets/sync-v2.js', import.meta.url).pathname, contentType: 'text/javascript',
  }));
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/?view=cards');
  await expect(page.locator('#reviewView')).toBeVisible();
  await page.evaluate(async records => {
    const { NotebookSync } = await import('/__flashcard-fixture.mjs');
    const scope = localStorage.getItem('dutch-transcript-notebook-v2-scope');
    const offline = async () => { throw new Error('Fixture is offline'); };
    const store = await NotebookSync.open({ scope, fetchState: offline, sendOperation: offline });
    try {
      for (const [index, [language, text, sentence, meaning]] of records.entries()) {
        const id = 'flashcard-fixture-' + index;
        await store.put('card', id, { id, language, text, sentence, meaning, level: 0 });
      }
    } finally { store.close(); }
  }, samples);
  await page.reload();
  const cards = page.locator('.flashcard');
  const first = cards.first();
  await expect(cards).toHaveCount(samples.length);
  await expect(first.locator('raven-paper')).toHaveCount(0);
  await expect(first).toHaveCSS('background-color', 'rgb(252, 251, 247)');
  await expect(page.locator('#reviewList')).toHaveAttribute('data-layout', 'card');
  await page.screenshot({ path: test.info().outputPath('flashcards-card.png') });
  await cards.filter({ has: page.locator('.flashcard-long') }).first().screenshot({ path: test.info().outputPath('flashcard-long.png') });

  const body = first.locator('[data-review-toggle]');
  const controls = cards.locator('.word-speaker:visible, .sentence-speaker:visible, .flashcard-foot:visible, .flashcard-menu:visible');
  await expect(controls).toHaveCount(0);
  await body.press('Enter');
  await expect(first.getByText(samples[0][3])).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('flashcard-details.png') });
  await first.locator('summary').press('Enter');
  await expect(first.getByRole('button', { name: 'Delete' })).toBeVisible();
  await expect(body).toHaveAttribute('aria-expanded', 'true');
  await page.screenshot({ path: test.info().outputPath('flashcard-menu.png') });
  await first.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('#reviewCardDialog')).toBeVisible();
  await page.locator('#reviewCardNote').fill('Edited through the card menu.');
  await page.locator('#saveReviewCard').click();
  await expect(page.locator('#reviewCardDialog')).toBeHidden();
  await expect(first).toHaveAttribute('data-review-id', 'flashcard-fixture-0');
  const exported = page.waitForEvent('download');
  await page.locator('#exportCards').click();
  expect((await exported).suggestedFilename()).toMatch(/\.csv$/);

  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await expect(page.locator('#reviewList')).toHaveAttribute('data-layout', 'list');
  await page.reload();
  await expect(page.getByRole('button', { name: 'List view', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(samples.length);
  await expect(first.locator('raven-paper')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('flashcards-list.png') });
  await expect(controls).toHaveCount(0);
  const multi = cards.filter({ hasText: 'voorlopig' });
  await multi.locator('[data-review-toggle]').click();
  await expect(multi.locator('.sentence-speaker:visible')).toHaveCount(2);
  await expect(multi.getByRole('button', { name: 'Play word' })).toBeVisible();
  await multi.locator('[data-review-toggle]').click();
  await expect(controls).toHaveCount(0);

  await page.locator('#reviewSearch').fill('filtering through leaves');
  await expect(cards).toHaveCount(1);
  await page.locator('#reviewLanguageFilter').selectOption('en');
  await expect(cards).toHaveCount(0);
  await page.locator('#reviewSearch').clear();
  await expect(cards).toHaveCount(3);
  await body.click();
  await first.getByRole('button', { name: 'Play word' }).click();
  await first.getByRole('button', { name: 'Play sentence 1' }).click();
  await expect(first.locator('.flashcard-foot')).toHaveCount(0);
  const gap = await first.locator('.card-line').evaluate(line => {
    const range = document.createRange();
    range.selectNodeContents(line.firstChild);
    return line.querySelector('button').getBoundingClientRect().left - range.getBoundingClientRect().right;
  });
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(8);
  await first.screenshot({ path: test.info().outputPath('single-audio.png') });
  await expect(body).toHaveAttribute('aria-expanded', 'true');
  await page.screenshot({ path: test.info().outputPath('flashcard-speaker.png') });
  const last = cards.last();
  await last.locator('[data-review-toggle]').click();
  await last.locator('summary').click();
  await last.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.locator('#confirmAccept').click();
  await expect(cards).toHaveCount(2);

  const rail = page.locator('.app .side');
  await expect(rail.getByRole('heading', { name: 'Collection', exact: true })).toHaveCount(0);
  await expect(rail.locator('[data-view="editor"]')).toHaveCSS('border-bottom-width', '0px');
  await rail.screenshot({ path: test.info().outputPath('notebook-sidebar.png') });
  for (const width of [920, 768, 701]) {
    await page.setViewportSize({ width, height: 840 });
    const nav = rail.locator('.nav');
    await expect(nav).toHaveCSS('display', 'grid');
    expect(await nav.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const buttons = await nav.locator('button:visible').evaluateAll(items => items.map(el => el.getBoundingClientRect().top));
    expect(new Set(buttons).size).toBe(buttons.length);
    if (width === 920) await rail.screenshot({ path: test.info().outputPath('narrow-sidebar.png') });
  }
  await page.reload();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole('button', { name: 'Card view', exact: true }).click();
  await expect.poll(async () => (await page.locator('#reviewList').evaluate(el => getComputedStyle(el).gridTemplateColumns)).trim().split(/\s+/).length).toBe(1);
  await page.locator('#reviewLanguageFilter').selectOption('all');
  await expect(cards).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await page.screenshot({ path: test.info().outputPath('flashcards-mobile.png') });
  await page.goto('/?view=resources');
  await expect(page.locator('#collectionDesk .paper-edge path').first()).toBeAttached();
  await page.screenshot({ path: test.info().outputPath('collections-paper.png') });
});
