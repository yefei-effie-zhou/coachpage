import { expect, test } from '@playwright/test';

const sentence = 'Ik had zin in koffie, dus ik liep naar het café op de hoek.';
const translation = {
  chinese: '当时想要，想来点……', english: 'felt like having', context: '我当时想喝咖啡，所以去了街角的咖啡馆。',
  grammar: 'zin hebben in + 名词。had 是 hebben 的过去式。', example: 'Ik heb zin in thee.', example_zh: '我想喝茶。',
};

async function start(page) {
  await page.addInitScript(() => localStorage.setItem('dutch-transcript-gpt-proxy', location.origin + '/api/translate'));
  await page.goto('/?view=editor');
  await page.locator('#newTextBtn').click();
  await page.locator('#docTitle').fill('Een ochtend in Utrecht');
  await page.locator('#editorMount .tiptap').fill(sentence);
}

async function select(page, text = 'had zin in') {
  await page.locator('#editorMount .tiptap').evaluate((el, text) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const start = node.data.indexOf(text);
      if (start < 0) continue;
      getSelection().setBaseAndExtent(node, start, node, start + text.length);
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      return;
    }
    throw Error('Missing selection: ' + text);
  }, text);
  await expect(page.locator('#selectionPop')).toBeVisible();
}

test('Explain, edit and save a card in the side rail without losing an annotation', async ({ page }, info) => {
  let requests = 0;
  await page.route('**/api/translate', route => {
    requests++;
    expect(route.request().postDataJSON()).toMatchObject({ text: 'had zin in', sentence });
    return route.fulfill({ json: translation });
  });
  await start(page);
  await select(page);
  await page.locator('#addInlineComment').click();
  const note = page.locator('#inlineCommentText');
  await note.fill('My grammar note');
  await page.screenshot({ path: info.outputPath('annotation.png') });
  await page.locator('#saveInlineComment').click();
  const mark = page.locator('#editor [data-comment]');
  await expect(mark).toHaveText('had zin in');
  expect(requests).toBe(0);
  await select(page);
  await page.locator('#openLanguageAssistant').click();
  await expect(page.locator('#assistantResult')).toContainText(translation.example);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const rail = page.locator('#languageAssistant');
  const workspace = await page.locator('#workspace').boundingBox();
  expect((await rail.boundingBox()).x).toBeGreaterThan(workspace.x + workspace.width);
  await page.screenshot({ path: info.outputPath('explain.png') });
  await page.locator('#makeCard').click();
  await expect(page.locator('#studySentence')).toHaveValue(sentence);
  await expect(page.locator('#meaning')).toHaveValue(translation.chinese);
  await page.screenshot({ path: info.outputPath('card.png') });
  await page.locator('#meaning').fill('Wanted coffee');
  await page.locator('#backToExplain').click();
  await page.locator('#makeCard').click();
  await expect(page.locator('#meaning')).toHaveValue('Wanted coffee');
  expect(requests).toBe(1);
  await page.locator('#addItem').click();
  await expect(rail).toBeHidden();
  await expect(page.locator('#editor [data-item]')).toHaveText('had zin in');
  await page.reload();
  await expect(mark).toHaveAttribute('data-comment', 'My grammar note');
  await mark.click();
  await expect(note).toHaveValue('My grammar note');
  await note.fill('New note');
  await page.locator('#saveInlineComment').click();
  await expect(mark).toHaveAttribute('data-comment', 'New note');
  await mark.click({ position: { x: 5, y: 6 } });
  await page.locator('#deleteAnnotation').click();
  await expect(mark).toHaveCount(0);
  await expect(page.locator('#editor [data-item]')).toHaveText('had zin in');
  await page.locator('[data-view="cards"]').click();
  await expect(page.locator('#reviewView')).toContainText('had zin in');
});

test('an older explanation cannot overwrite a newer selection or its card', async ({ page }) => {
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  await page.route('**/api/translate', async route => {
    if (route.request().postDataJSON().text === 'koffie') {
      await delayed;
      return route.fulfill({ json: { chinese: '咖啡' } });
    }
    return route.fulfill({ json: translation });
  });
  await start(page);
  await select(page, 'koffie');
  await page.locator('#openLanguageAssistant').click();
  await expect(page.locator('#makeCard')).toBeDisabled();
  await select(page);
  await page.locator('#openLanguageAssistant').click();
  await expect(page.locator('#assistantResult')).toContainText(translation.example);
  finish();
  await page.locator('#makeCard').click();
  await expect(page.locator('#studyFront')).toHaveValue('had zin in');
  await expect(page.locator('#meaning')).toHaveValue(translation.chinese);
});

test('narrow screen supports retry and legacy translations without a modal', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let failed = false;
  await page.route('**/api/translate', route => {
    if (failed) return route.fulfill({ json: { en: 'felt like', zh: '想要' } });
    failed = true;
    return route.fulfill({ status: 503 });
  });
  await start(page);
  await select(page);
  await page.locator('#openLanguageAssistant').click();
  await page.locator('#retryExplain').click();
  await expect(page.locator('#assistantResult')).toContainText('想要');
  await page.locator('#makeCard').click();
  await expect(page.locator('#studyFront')).toHaveValue('had zin in');
  await expect(page.locator('#addItem')).toBeInViewport();
  await page.screenshot({ path: info.outputPath('mobile.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('#cancelCard').click();
  await page.locator('#closeLanguageAssistant').click();
  await expect(page.locator('#editorMount')).toBeInViewport();
});
