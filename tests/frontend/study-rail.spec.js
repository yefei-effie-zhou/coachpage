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

test('Japanese margin aligns saved marks, avoids sticky tools and survives both reader modes', async ({ page }, info) => {
  await page.setViewportSize({ width: 1330, height: 920 });
  await page.addInitScript(() => localStorage.setItem('coachpage-system-font', 'rounded'));
  await page.route('**/api/translate', route => {
    const { text } = route.request().postDataJSON();
    return route.fulfill({ json: {
      chinese: text === 'だけで' ? '只是……，这里指唯独没有三年级。' : '吹走；吹飞',
      english: text === 'だけで' ? 'only' : 'blow away; sweep away',
      grammar: '「吹きとばせ」是五段动词「吹き飛ばす」的命令形。',
      context: '把青核桃也一起吹走吧。',
      card: { lemma: text === 'だけで' ? text : '吹き飛ばす' },
      examples: [{ text: '強い風が帽子を吹き飛ばした。', zh: '大风吹走了帽子。' },
        { text: '台風が屋根を吹き飛ばした。', zh: '台风掀飞了屋顶。' },
        { text: '笑って不安を吹き飛ばそう。', zh: '用笑声驱散不安吧。' }],
    } });
  });
  await start(page);
  await page.locator('#editorLanguageLabel').click();
  await page.locator('label:has([data-language="ja"])').click();
  await page.locator('#docTitle').fill('風の又三郎');
  const editor = page.locator('#editorMount .tiptap');
  await editor.fill(['どっどど　どどうど　どどうど　どどう', '青いくるみも吹きとばせ', 'すっぱいかりんも吹きとばせ',
    'どっどど　どどうど　どどうど　どどう', '谷川の岸に小さな学校がありました。',
    '教室はたった一つでしたが生徒は三年生がないだけで、あとは一年から六年までみんなありました。',
    '運動場もテニスコートのくらいでしたが、すぐうしろは栗の木のあるきれいな草山のすそで、運動場のすみにはごぼごぼつめたい水を噴く岩穴もあったのです。',
    ...Array(18).fill('どっどど　どどうど　どどうど　どどう')].join('\n'));
  const analyzer = page.locator('#japaneseAnalyzer');
  const notes = page.locator('.margin-note');
  const first = notes.first();
  const aligned = async mark => {
    await expect.poll(async () => Math.abs((await first.locator('strong').boundingBox()).y - (await mark.boundingBox()).y)).toBeLessThan(6);
    expect((await first.boundingBox()).x).toBeGreaterThan((await mark.boundingBox()).x);
  };
  for (const text of ['吹きとばせ', 'だけで']) {
    await select(page, text);
    await page.locator('#openLanguageAssistant').click();
    await page.locator('#makeCard').click();
    await page.locator('#addItem').click();
    await expect(page.locator('#languageAssistant')).toBeHidden();
  }
  await expect(notes).toHaveCount(2);
  await expect(first).toContainText('吹き飛ばす');
  await page.evaluate(() => window.scrollTo(0, 0));
  await aligned(editor.locator('[data-item]').first());
  await page.screenshot({ path: info.outputPath('margin-editor.png') });
  await page.evaluate(() => window.scrollTo(0, 230));
  await expect.poll(async () => (await analyzer.boundingBox()).y).toBeLessThan(20);
  await select(page, '吹きとばせ');
  await page.locator('#openLanguageAssistant').click();
  await expect(page.locator('#makeCard')).toBeEnabled();
  const assistant = page.locator('#languageAssistant');
  await expect.poll(async () => {
    const rect = await assistant.boundingBox();
    return (await first.boundingBox()).y - rect.y - rect.height;
  }).toBeGreaterThan(3);
  await page.screenshot({ path: info.outputPath('margin-explain.png') });
  await first.locator('summary').evaluate(el => el.click());
  await expect.poll(async () => {
    const rect = await first.boundingBox();
    return (await notes.last().boundingBox()).y - rect.y - rect.height;
  }).toBeGreaterThan(3);
  await first.locator('summary').evaluate(el => el.click());
  await page.locator('#closeLanguageAssistant').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await aligned(editor.locator('[data-item]').first());
  await page.locator('#saveAsNewBtn').click();
  await page.locator('[data-view="history"]').click();
  await page.locator('.archive-file-row').first().click();
  await expect(analyzer).toBeHidden();
  await expect(page.locator('.archive-annotations')).toHaveCount(0);
  await aligned(page.locator('.archive-transcript [data-item]').first());
  await page.screenshot({ path: info.outputPath('margin-reader.png') });
  await page.locator('#toggleContextReading').click();
  await aligned(page.locator('[data-context-card-id]').first());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#marginToggle').click();
  await expect(first).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Explain and save a flashcard from the simplified selection menu', async ({ page }, info) => {
  let requests = 0;
  await page.route('**/api/translate', route => {
    requests++;
    expect(route.request().postDataJSON()).toMatchObject({ text: 'had zin in', sentence });
    return route.fulfill({ json: translation });
  });
  await start(page);
  await select(page);
  await expect(page.locator('#selectionPop button:visible')).toHaveText(['Read aloud', 'Explain', '×']);
  await expect(page.locator('#languageAssistant')).not.toContainText('Annotation');
  await page.locator('#openLanguageAssistant').click();
  await expect(page.locator('#assistantResult li')).toHaveCount(3);
  for (const [index, pair] of translation.examples.entries()) {
    const item = page.locator('#assistantResult li').nth(index);
    await expect(item).toContainText(pair.text);
    await expect(item).toContainText(pair.zh);
  }
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const rail = page.locator('#languageAssistant');
  for (const selector of ['#editorMount .tiptap p', '#assistantSelection', '#assistantResult li:first-child']) {
    await expect(page.locator(selector)).toHaveCSS('font-family', /Nunito Variable/);
  }
  for (const selector of ['#docTitle', '.side .nav button.active', '#makeCard']) {
    await expect(page.locator(selector)).toHaveCSS('font-family', /Kevin Sans/);
    await expect(page.locator(selector)).toHaveCSS('font-weight', '700');
  }
  await page.evaluate(() => document.fonts.ready);
  const workspace = await page.locator('#workspace').boundingBox();
  expect((await rail.boundingBox()).x).toBeGreaterThan(workspace.x + workspace.width);
  await page.screenshot({ path: info.outputPath('explain.png') });
  await page.locator('#makeCard').click();
  const pairs = [{ text: sentence, zh: translation.context }, ...translation.examples];
  await expect(rail.locator('.sentence-pair b')).toHaveText(['1.', '2.', '3.', '4.']);
  for (const [index, pair] of pairs.entries()) {
    await expect(rail.getByLabel(`Sentence ${index + 1}`, { exact: true })).toHaveValue(pair.text);
    await expect(rail.getByLabel(`Translation ${index + 1}`)).toHaveValue(pair.zh);
  }
  await expect(page.locator('#studyLanguage')).toHaveValue('nl');
  await expect(page.locator('#meaning')).toHaveValue(translation.chinese);
  const labelStyle = el => {
    const style = getComputedStyle(el);
    return [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight, style.webkitTextStrokeWidth];
  };
  const navStyle = await page.locator('.side [data-view="history"]').evaluate(labelStyle);
  for (const label of await page.locator('#backToExplain, #studyCardForm :is(legend, label)').all()) {
    expect(await label.evaluate(labelStyle)).toEqual(navStyle);
  }
  await expect(page.locator('#studyFront')).toHaveCSS('font-family', /Nunito Variable/);
  await expect(page.locator('#note')).toHaveCSS('-webkit-text-stroke-width', '0px');
  await rail.screenshot({ path: info.outputPath('make-card-detail.png') });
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
  await expect(page.locator('.margin-note')).toContainText('Wanted coffee');
  await expect(page.locator('#japaneseAnalyzer')).toBeHidden();
  await page.reload();
  await expect(page.locator('#editor [data-item]')).toHaveText('had zin in');
  await page.locator('[data-view="cards"]').click();
  await expect(page.locator('#reviewView')).toContainText('had zin in');
  await expect(page.locator('.flashcard-language')).toHaveText('English');
  const lines = page.locator('.flashcard-body .card-line');
  await expect(lines.first()).toHaveCSS('font-family', /Nunito Variable/);
  await expect(lines.locator('small:visible')).toHaveCount(0);
  await page.locator('.flashcard-body').click();
  for (const [index, pair] of pairs.entries()) {
    await expect(lines.nth(index)).toContainText(pair.text);
    await expect(lines.nth(index).locator('small')).toBeVisible();
    await expect(lines.nth(index).locator('small')).toHaveText(pair.zh);
  }
  await expect(page.locator('.flashcard-answer')).not.toContainText(translation.examples[2].zh);
  await page.locator('.flashcard').screenshot({ path: info.outputPath('paired-back.png') });
  await page.locator('.flashcard-menu summary').click();
  await page.locator('[data-review-edit]').click();
  const dialog = page.locator('#reviewCardDialog');
  await dialog.getByLabel('Remove sentence 2').click();
  await expect(dialog.getByLabel('Translation 2')).toHaveValue(translation.examples[1].zh);
  await dialog.getByLabel('Translation 2').fill('想去散步吗？');
  await page.locator('#saveReviewCard').click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await page.locator('.flashcard-body').click();
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(1).locator('small')).toHaveText('想去散步吗？');
});

test('Explain keeps the selected form while Make card saves the full lemma and conjugations', async ({ page }) => {
  const card = {
    lemma: 'zin hebben in', meaning: '想要，想来点……', english: 'feel like having',
    forms: '现在时：heeft / hebben\n过去时：had / hadden\n完成时：heeft gehad',
  };
  await page.route('**/api/translate', route => route.fulfill({ json: { ...translation, card } }));
  await start(page);
  await select(page);
  await page.locator('#openLanguageAssistant').click();
  await expect(page.locator('#assistantSelection')).toHaveText('had zin in');
  await expect(page.locator('#assistantResult')).toContainText(translation.chinese);
  await page.locator('#makeCard').click();
  await expect(page.locator('#studyFront')).toHaveValue(card.lemma);
  await expect(page.locator('#studySentence')).toHaveValue(sentence);
  await expect(page.locator('#meaning')).toHaveValue(card.meaning);
  const note = [card.english, '原文形式：had zin in', card.forms, translation.grammar].join('\n');
  await expect(page.locator('#note')).toHaveValue(note);
  await page.locator('#addItem').click();
  await expect(page.locator('#editor [data-item]')).toHaveText('had zin in');
  await page.goto('/?view=cards');
  await expect(page.locator('.flashcard-body strong')).toHaveText(card.lemma);
  await page.locator('.flashcard-body').click();
  await expect(page.locator('.flashcard-answer')).toContainText(note);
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
  await expect(page.locator('#studyCardForm .sentence-pair')).toHaveCount(3);
  await expect(page.locator('#studySentence')).toHaveValue(translation.examples[0].text);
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
