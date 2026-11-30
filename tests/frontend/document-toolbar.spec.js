import { expect, test } from '@playwright/test';
import { seedPaperWorkspace } from './paper-fixture.js';

test('document actions follow detail, reading and editing states without discarding a draft', async ({ page }) => {
  await seedPaperWorkspace(page);
  await page.goto('/?view=history');
  const row = page.locator('[data-archive-id="document-0"]');
  await row.click();
  const actions = page.getByRole('group', { name: 'Document actions' });
  await expect(actions.getByRole('button', { name: 'Read', exact: true })).toBeVisible();
  await expect(actions.getByRole('button', { name: 'Delete document' })).toBeHidden();
  await expect(page.locator('.document-content-meta')).not.toContainText('0 annotations');

  const menu = page.locator('#archiveReader summary[aria-label="More document actions"]');
  await menu.click();
  await actions.getByRole('button', { name: 'Rename' }).click();
  const title = page.getByRole('textbox', { name: 'Rename document' });
  await title.fill('Twin Peaks · Nederlandse notes · 中文と日本語');
  await title.press('Enter');
  await expect(page.locator('#archiveReader .document-content-title')).toHaveText('Twin Peaks · Nederlandse notes · 中文と日本語');

  await menu.click();
  await actions.getByRole('button', { name: 'Document details' }).click();
  await expect(page.getByRole('dialog', { name: 'Document details' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Document details' }).getByRole('button', { name: 'Close' }).click();

  await actions.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('#archiveContextReading')).toBeVisible();
  await expect(actions.getByRole('button', { name: 'Read', exact: true })).toBeHidden();
  await actions.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.fill('A revised document with mixed text 中文 and 日本語.');
  await page.getByRole('group', { name: 'Editor actions' }).getByRole('button', { name: 'Back to Documents' }).click();
  await row.click();
  await actions.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(editor).toHaveText('A revised document with mixed text 中文 and 日本語.');
  await page.getByRole('group', { name: 'Editor actions' }).getByRole('button', { name: 'Save document' }).click();
  await expect(page.locator('#updateHistoryBtn')).toBeHidden();
  await page.locator('[data-view="history"]').click();
  await expect(page.locator('#archiveReader .archive-transcript')).toHaveText('A revised document with mixed text 中文 and 日本語.');
  await menu.click();
  await actions.getByRole('button', { name: 'Delete document' }).click();
  await expect(page.locator('#confirmAccept')).toBeVisible();
  await page.locator('#confirmAccept').click();
  await expect(row).toHaveCount(0);
  await page.getByRole('tab', { name: 'Trash' }).click();
  await expect(row).toBeVisible();
});
