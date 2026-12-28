import { expect, test } from '@playwright/test';

const sentence = 'Ik had zin in koffie, dus ik liep naar het café op de hoek.';
const translation = {
  chinese: '当时想要，想来点……', english: 'felt like having', context: '我当时想喝咖啡，所以去了街角的咖啡馆。',
  grammar: 'zin hebben in + 名词。had 是 hebben 的过去式。',
  examples: [
    { text: 'Ik heb zin in thee.', zh: '我想喝茶。' },
    { text: 'Heb je zin in een wandeling?', zh: '你想去散步吗？' },
    { text: 'Ze had zin in iets zoets.', zh: '她想吃点甜的。' },
  ],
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
  await expect(page.locator('#savedAnnotation')).toBeVisible();
  await expect(page.locator('#savedAnnotation')).toHaveText('My grammar note');
  await expect(page.locator('#assistantSelection')).toHaveText('had zin in');
  await page.locator('#closeLanguageAssistant').click();
  const mark = page.locator('#editor [data-comment]');
  await expect(mark).toHaveText('had zin in');
  expect(requests).toBe(0);
  await select(page);
  await page.locator('#openLanguageAssistant').click();
  await expect(page.locator('#assistantResult li')).toHaveCount(3);
  for (const [index, pair] of translation.examples.entries()) {
    const item = page.locator('#assistantResult li').nth(index);
    await expect(item).toContainText(pair.text);
    await expect(item).toContainText(pair.zh);
  }
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const rail = page.locator('#languageAssistant');
  const workspace = await page.locator('#workspace').boundingBox();
  expect((await rail.boundingBox()).x).toBeGreaterThan(workspace.x + workspace.width);
  await page.screenshot({ path: info.outputPath('explain.png') });
  await page.locator('#makeCard').click();
  const front = [sentence, ...translation.examples.map(pair => pair.text)].join('\n');
  await expect(page.locator('#studySentence')).toHaveValue(front);
  await expect(page.locator('#studyLanguage')).toHaveValue('nl');
  await expect(page.locator('#meaning')).toHaveValue(translation.chinese);
  await page.screenshot({ path: info.outputPath('card.png') });
  await page.locator('#studyLanguage').selectOption('en');
  await page.locator('#meaning').fill('Wanted coffee');
  await page.locator('#backToExplain').click();
  await page.locator('#makeCard').click();
  await expect(page.locator('#meaning')).toHaveValue('Wanted coffee');
  await expect(page.locator('#studyLanguage')).toHaveValue('en');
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
  await expect(page.locator('#savedAnnotation')).toHaveText('New note');
  await page.locator('#editAnnotation').click();
  await note.fill('过去式：had zin in\n想要，想来点……');
  await page.locator('#saveInlineComment').click();
  await expect(page.locator('#savedAnnotation')).toBeVisible();
  await page.locator('#languageAssistant').screenshot({ path: info.outputPath('saved-note.png') });
  await page.locator('#deleteAnnotation').click();
  await expect(mark).toHaveCount(0);
  await expect(page.locator('#editor [data-item]')).toHaveText('had zin in');
  await page.locator('[data-view="cards"]').click();
  await expect(page.locator('#reviewView')).toContainText('had zin in');
  await expect(page.locator('.flashcard-language')).toHaveText('English');
  await expect(page.locator('.flashcard-body span')).toHaveText(front);
  await page.locator('.flashcard-body').click();
  await expect(page.locator('.flashcard-answer')).toContainText(translation.examples[2].zh);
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
  await expect(page.locator('#assistantResult')).toContainText(translation.examples[0].text);
  finish();
  await page.locator('#makeCard').click();
  await expect(page.locator('#studyFront')).toHaveValue('had zin in');
  await expect(page.locator('#meaning')).toHaveValue(translation.chinese);
});

test('a standalone expression does not repeat itself as the original sentence', async ({ page }) => {
  await page.route('**/api/translate', route => route.fulfill({ json: translation }));
  await start(page);
  await page.locator('#editorMount .tiptap').fill('had zin in');
  await select(page);
  await page.locator('#openLanguageAssistant').click();
  await page.locator('#makeCard').click();
  await expect(page.locator('#studySentence')).toHaveValue(translation.examples.map(pair => pair.text).join('\n'));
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
