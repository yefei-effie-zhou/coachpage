import { expect, test } from '@playwright/test';

async function syncNow(page) {
  const popover = page.locator('#syncStatusPopover');
  if (!await popover.isVisible()) await page.locator('#syncStatus').click();
  await page.locator('#syncPopoverRetry').click();
  await page.keyboard.press('Escape');
}

test('practice hands off an interrupted round between desktop and mobile without double rating', async ({ browser, baseURL }, info) => {
  const epoch = 'practice-test', remote = 'https://practice.test';
  const headers = { 'access-control-allow-origin': baseURL, 'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const objects = [
    { entity: 'settings', id: 'resources', revision: 1, deleted: false,
      data: { id: 'resources', types: [], groups: [], tags: [], decks: [], languages: [] } },
    { entity: 'card', id: 'nl1', revision: 2, deleted: false,
      data: { id: 'nl1', text: 'rekening', meaning: '账单', language: 'nl', sentence: 'Mag ik de rekening?' } },
  ];
  let head = 2, saved = { epoch, version: null, checkpoint: null };
  const contexts = await Promise.all([browser.newContext(), browser.newContext({ viewport: { width: 390, height: 844 } })]);
  try {
    for (const ctx of contexts) {
      await ctx.addInitScript(url => {
        localStorage.setItem('dutch-transcript-api-config', JSON.stringify({ baseUrl: url }));
        localStorage.setItem('coachpage-system-font', 'rounded');
      }, remote);
      await ctx.route('**/*', route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin === baseURL) return route.continue();
        if (url.origin !== remote) return route.abort();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (url.pathname === '/api/practice/progress') {
          if (req.method() === 'POST') {
            const { base, version, checkpoint } = req.postDataJSON();
            if (base !== saved.version) return route.fulfill({ status: 409, headers, json: saved });
            saved = { epoch, version, checkpoint };
          }
          return route.fulfill({ headers, json: saved });
        }
        if (req.method() === 'GET') return route.fulfill({ headers, json: {
          protocol: 2, epoch, head, objects, mode: 'active', collections_schema: 1,
        } });
        const op = req.postDataJSON();
        const card = objects[1];
        expect(op.id).toBe(card.id);
        card.data = { ...card.data, ...op.patch };
        card.revision = ++head;
        return route.fulfill({ headers, json: { ok: true, epoch, head, opId: op.opId, object: card } });
      });
    }
    const [desktop, mobile] = await Promise.all(contexts.map(ctx => ctx.newPage()));
    const open = page => page.goto(`${baseURL}/?view=practice`);
    await open(desktop);
    const view = desktop.locator('#practiceView');
    await view.getByText(/Learn new words/).click();
    await view.getByText('Show answer').click();
    await view.getByText('Forgot').click();
    await view.getByRole('textbox').fill('wrong');
    await view.getByText('Check answer').click();
    await expect.poll(() => saved.checkpoint?.queue[0].wrong).toBe(2);
    await open(mobile);
    const phone = mobile.locator('#practiceView');
    await expect(phone.locator('.pr-resume')).toContainText('2 / 3');
    await mobile.screenshot({ path: info.outputPath('continue-mobile.png') });
    await phone.getByText(/Continue practice/).click();
    await expect(phone.getByText('Spelling')).toBeVisible();
    await phone.getByRole('textbox').fill('rekening');
    await phone.getByText('Check answer').click();
    await phone.getByText(/Continue/).click();
    await expect.poll(() => saved.checkpoint?.index).toBe(2);
    await syncNow(desktop);
    await expect(view.locator('.pr-resume')).toContainText('3 / 3');
    await view.getByText(/Continue practice/).click();
    await expect(view.getByText('Sentence completion')).toBeVisible();
    await contexts[0].setOffline(true);
    await view.getByRole('textbox').fill('rekening');
    await view.getByText('Check answer').click();
    await expect(view.getByRole('status')).toContainText('Correct');
    await view.getByText('← Practice').click();
    await view.getByText(/Continue practice/).click();
    await expect(view.getByRole('status')).toContainText('Correct');
    await view.getByText(/Continue/).click();
    await expect(view).toContainText('Session complete');
    expect(saved.checkpoint.index).toBe(2);
    await contexts[0].setOffline(false);
    await desktop.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => saved.checkpoint).toBeNull();
    expect(head).toBe(3);
    expect(objects[1].data.fsrs.errors).toBe(2);
    await syncNow(mobile);
    await expect(phone.getByText('Practice', { exact: true })).toBeVisible();
    await expect(phone.locator('.pr-resume')).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()));
  }
});

test('shared sync endpoint converges across mobile and desktop after offline updates', async ({ browser, baseURL }, testInfo) => {
  const remote = 'https://raven-sync-fixture.test';
  const headers = { 'access-control-allow-origin': baseURL, 'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const settings = { id: 'resources', types: [{ id: 'book', name: 'Books' }], decks: [], groups: [], tags: [], languages: [] };
  const objects = new Map([['resources', { entity: 'settings', id: 'resources', revision: 1, deleted: false, data: settings }]]);
  let head = 1, writes = 0, rejectPull = false;
  const contexts = await Promise.all([
    browser.newContext({ viewport: { width: 390, height: 844 } }),
    browser.newContext({ viewport: { width: 1440, height: 900 } }),
  ]);
  try {
    for (const context of contexts) {
      await context.addInitScript(url => {
        localStorage.setItem('dutch-transcript-api-config', JSON.stringify({ baseUrl: url }));
        localStorage.setItem('dutch-transcript-notebook-v1', JSON.stringify({ items: [
          { id: 'legacy-local', text: 'Legacy draft', sentence: 'Preserved for manual review.', language: 'en' },
        ] }));
      }, remote);
      await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === baseURL) return route.continue();
        if (url.origin !== remote) return route.abort();
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const collection = url.pathname.startsWith('/api/collections/');
        if (request.method() === 'GET') {
          if (rejectPull && collection) return route.fulfill({ status: 503, headers, json: { error: 'Fixture temporarily unavailable.' } });
          return route.fulfill({ headers, json: { protocol: 2, epoch: 'shared-epoch', head, objects: [...objects.values()],
            ...(collection ? { mode: 'active', collections_schema: 1 } : {}),
          } });
        }
        const op = request.postDataJSON();
        const before = objects.get(op.id);
        if ((before?.revision || 0) !== op.baseRevision) return route.fulfill({
          status: 409, headers, json: { code: 'revision_conflict', current: before || null },
        });
        const object = { entity: op.entity, id: op.id, revision: ++head, deleted: op.kind === 'delete',
          data: { ...before?.data, ...op.patch, id: op.id } };
        writes++;
        objects.set(op.id, object);
        await route.fulfill({ headers, json: { ok: true, opId: op.opId, epoch: 'shared-epoch', head, object } });
      });
    }
    const [mobile, desktop] = await Promise.all(contexts.map(context => context.newPage()));
    const open = page => page.goto(baseURL + '/?view=resources');
    const status = page => page.locator('#syncStatus');
    const synced = page => expect(status(page)).toHaveAttribute('data-sync-state', 'synced');
    await Promise.all([open(mobile), open(desktop)]);
    await Promise.all([synced(mobile), synced(desktop)]);

    await mobile.locator('#deskAddMenu > summary').click();
    await mobile.locator('#addDeskResource').click();
    await mobile.locator('#resourceName').fill('Mobile resource');
    await mobile.locator('#resourceForm button[type="submit"]').click();
    await expect.poll(() => writes).toBe(1);
    await synced(mobile);
    const id = [...objects.values()].find(object => object.entity === 'resource').id;

    const openStack = page => page.getByRole('button', { name: /^Unsorted 1 resource/ }).click();
    await syncNow(desktop);
    await synced(desktop);
    await openStack(desktop);
    await expect(desktop.getByRole('button', { name: 'Mobile resource', exact: true })).toBeVisible();

    await openStack(mobile);
    await contexts[0].setOffline(true);
    await expect(status(mobile)).toHaveAttribute('data-sync-state', 'offline');
    await mobile.getByRole('button', { name: 'Mobile resource', exact: true }).click();
    await mobile.locator('#resourceDetailDialog details summary').first().click();
    await mobile.locator('#editResourceDetail').click();
    await mobile.locator('#resourceName').fill('Offline edit');
    await mobile.locator('#resourceForm button[type="submit"]').click();
    await expect(mobile.locator('#resourceDetailName')).toHaveText('Offline edit');
    expect(objects.get(id).data.name).toBe('Mobile resource');
    await contexts[0].setOffline(false);
    await mobile.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => objects.get(id).data.name).toBe('Offline edit');
    await synced(mobile);

    await syncNow(desktop);
    await expect(desktop.getByRole('button', { name: 'Offline edit', exact: true })).toBeVisible();
    await desktop.getByRole('button', { name: 'Offline edit', exact: true }).click();
    await desktop.locator('#resourceDetailDialog details summary').first().click();
    await desktop.locator('#editResourceDetail').click();
    await desktop.locator('#resourceName').fill('Desktop edit');
    await desktop.locator('#resourceForm button[type="submit"]').click();
    await expect.poll(() => objects.get(id).data.name).toBe('Desktop edit');

    await mobile.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect(mobile.locator('#resourceDetailName')).toHaveText('Desktop edit');
    await synced(mobile);
    await status(mobile).click();
    await expect(mobile.locator('#syncPopoverDetail')).toContainText('Pending changes: 0');
    await expect(mobile.locator('#syncPopoverDetail')).toContainText('Items to review: 1');
    await mobile.screenshot({ path: testInfo.outputPath('mobile-synced.png') });
    await expect(mobile.locator('#syncReviewRecovery')).toBeVisible();
    await expect(mobile.locator('#exportSyncDiagnostics')).toBeHidden();
    await mobile.locator('#syncStatusPopover .sync-technical > summary').click();
    const diagnosticDownload = mobile.waitForEvent('download');
    await mobile.locator('#exportSyncDiagnostics').click();
    expect((await diagnosticDownload).suggestedFilename()).toMatch(/^raven-sync-diagnostics.*\.json$/);
    await mobile.locator('#syncReviewRecovery').click();
    const review = mobile.locator('#syncReviewSection');
    await expect(review).toBeVisible();
    await expect(review.locator('details[open]')).toContainText('Legacy draft');
    await expect(review.locator('details > summary')).toBeFocused();
    await mobile.goBack();

    rejectPull = true;
    await syncNow(mobile);
    await expect(status(mobile)).toHaveAttribute('data-sync-state', 'sync-failed');
    await mobile.screenshot({ path: testInfo.outputPath('mobile-sync-failed.png') });
    rejectPull = false;
    await syncNow(mobile);
    await synced(mobile);
    await mobile.reload();
    await synced(mobile);
    expect(writes).toBe(3);

    await contexts[0].setOffline(true);
    await expect(status(mobile)).toHaveAttribute('data-sync-state', 'offline');
    await mobile.locator('#resourceDetailDialog details summary').first().click();
    await mobile.locator('#deleteResourceDetail').click();
    await mobile.locator('#confirmAccept').click();
    await expect(mobile.locator('#resourceDetailDialog')).toBeHidden();
    expect(objects.get(id).deleted).toBe(false);
    await contexts[0].setOffline(false);
    await mobile.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => objects.get(id).deleted).toBe(true);
    await synced(mobile);
    await syncNow(desktop);
    await expect(desktop.locator('#resourceDetailDialog')).toBeHidden();
    await synced(desktop);
    expect(writes).toBe(4);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('mobile sync review opens the blocked resource settings change', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/__sync-test-client.mjs', route => route.fulfill({
    path: new URL('../../assets/sync-v2.js', import.meta.url).pathname,
    contentType: 'text/javascript',
  }));
  await page.goto('/?view=cards');
  await page.locator('body:not([inert])').waitFor();

  const remote = 'https://raven-sync-conflict.test';
  const snapshot = {
    protocol: 2, epoch: 'settings-conflict', head: 170, objects: [{
      entity: 'settings', id: 'resources', revision: 170, deleted: false,
      data: { id: 'resources', types: [{ id: 'book', name: 'Cloud books' }] },
    }],
  };
  await page.evaluate(async ({ remote, snapshot }) => {
    const { NotebookSync } = await import('/__sync-test-client.mjs');
    let online = false;
    const store = await NotebookSync.open({
      scope: remote,
      fetchState: async () => {
        if (!online) throw new Error('Offline fixture');
        return snapshot;
      },
      sendOperation: async () => { throw new Error('No writes expected'); },
    });
    try {
      await store.put('settings', 'resources', { id: 'resources', types: [{ id: 'book', name: 'Local books' }] });
      online = true;
      await store.sync();
    } finally {
      store.close();
    }
    localStorage.setItem('dutch-transcript-api-config', JSON.stringify({ baseUrl: remote }));
  }, { remote, snapshot });
  await page.route(remote + '/**', route => route.fulfill({
    json: snapshot,
    headers: {
      'access-control-allow-origin': new URL(page.url()).origin,
      'access-control-allow-credentials': 'true',
    },
  }));
  await page.reload();
  await expect(page.locator('#syncStatus')).toHaveAttribute('data-sync-state', 'recovery');
  await page.locator('#syncStatus').click();
  await page.getByRole('button', { name: 'Review sync changes' }).click();

  const conflict = page.locator('#syncReviewSection details[open]');
  await expect(conflict.locator('summary')).toHaveText('Resource settings conflict');
  await expect(conflict.locator('summary')).toBeFocused();
  await expect(conflict).toContainText('Local books');
  await expect(conflict).toContainText('Cloud books');
  await expect(conflict.getByRole('button', { name: 'Keep cloud version' })).toBeVisible();
  await expect(page.locator('#syncStatus')).toHaveAttribute('data-sync-state', 'recovery');
});

test('manual resource order goes through the offline outbox and reaches another device', async ({ browser, baseURL }, info) => {
  const remote = 'https://raven-order-fixture.test';
  const headers = { 'access-control-allow-origin': baseURL, 'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  let config = { entity: 'settings', id: 'resources', revision: 1, deleted: false, data: {
    id: 'resources', types: [{ id: 'book', name: 'Books' }], decks: [], groups: [], tags: [], languages: [],
  } };
  const resources = ['A note', 'B note', 'C note'].map((name, index) => ({
    entity: 'resource', id: 'entry-' + index, revision: index + 2, deleted: false, data: {
      id: 'entry-' + index, name, status: 'backlog', type: 'book', language_id: null, tags: [], deck_ids: [],
    },
  }));
  let head = 4, writes = 0;
  const contexts = await Promise.all([390, 1440].map(width => browser.newContext({ viewport: { width, height: 850 } })));
  try {
    for (const context of contexts) {
      await context.addInitScript(url => localStorage.setItem('dutch-transcript-api-config', JSON.stringify({ baseUrl: url })), remote);
      await context.route(remote + '/**', async route => {
        const request = route.request(), path = new URL(request.url()).pathname;
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (request.method() === 'GET') return route.fulfill({ headers, json: { protocol: 2, epoch: 'order-epoch', head,
          objects: path.startsWith('/api/collections/') ? [config, ...resources] : [],
          ...(path.startsWith('/api/collections/') ? { mode: 'active', collections_schema: 1 } : {}),
        } });
        const op = request.postDataJSON();
        expect(op.entity).toBe('settings');
        expect(op.baseRevision).toBe(config.revision);
        expect(Object.keys(op.patch)).toEqual(['manual_order']);
        config = { ...config, revision: ++head, data: { ...config.data, ...op.patch } };
        writes++;
        await route.fulfill({ headers, json: { ok: true, opId: op.opId, epoch: 'order-epoch', head, object: config } });
      });
    }
    const [mobile, desktop] = await Promise.all(contexts.map(context => context.newPage()));
    await Promise.all([mobile, desktop].map(async page => {
      await page.goto('/?view=resources');
      await page.getByRole('button', { name: 'Unsorted 3 resources' }).click();
    }));
    const entries = page => page.locator('#resourceActiveList > [data-resource-id]');
    await expect(entries(desktop).first()).toHaveAttribute('data-resource-id', 'entry-0');
    await contexts[0].setOffline(true);
    await mobile.locator('#organizeStacks').click();
    await entries(mobile).nth(1).locator('[data-drag-stack]').press('ArrowUp');
    await expect(entries(mobile).first()).toHaveAttribute('data-resource-id', 'entry-1');
    await expect(mobile.locator('#syncStatus')).toHaveAttribute('data-sync-state', 'offline');
    expect(writes).toBe(0);
    await mobile.screenshot({ path: info.outputPath('manual-order-offline.png') });
    await contexts[0].setOffline(false);
    await mobile.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => writes).toBe(1);
    await expect(mobile.locator('#syncStatus')).toHaveAttribute('data-sync-state', 'synced');
    expect(config.data.manual_order.unsorted).toEqual(['entry-1', 'entry-0', 'entry-2']);
    await syncNow(desktop);
    await expect(entries(desktop).first()).toHaveAttribute('data-resource-id', 'entry-1');
    await desktop.screenshot({ path: info.outputPath('manual-order-second-device.png') });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
