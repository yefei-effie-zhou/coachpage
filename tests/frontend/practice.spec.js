import { test, expect } from '@playwright/test';

async function seed(page, text = 'rekening', meaning = '账单', sentence = 'Mag ik de rekening alstublieft?\nDe rekening is betaald.') {
  await page.addInitScript(() => localStorage.setItem('coachpage-system-font', 'rounded'));
  await page.goto('/?view=cards');
  await page.locator('#addReviewCard').click();
  await page.locator('#reviewCardLanguage').selectOption('nl');
  await page.locator('#reviewCardText').fill(text);
  await page.locator('#reviewCardMeaning').fill(meaning);
  await page.locator('#reviewCardSentence').fill(sentence);
  await page.locator('#saveReviewCard').click();
  await expect(page.locator('#reviewCardDialog')).toBeHidden();
  await page.locator('[data-view="practice"]').click();
  await expect(page.locator('[data-act="fresh"]').first()).toBeEnabled();
}

test('editing a saved card preserves multiline content and keeps actions visible on mobile', async ({ page }, info) => {
  const sentence = 'Hij zegt dat deze situatie voorlopig nog niet voorbij is.';
  await seed(page, 'voorlopig', '他说，这种局面暂时还不会结束。', sentence);
  await page.goto('/?view=cards');
  const edit = async () => {
    const toggle = page.locator('[data-review-toggle]').first();
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
    await page.locator('.flashcard-menu summary').first().click();
    await page.locator('[data-review-edit]').first().click();
  };
  await edit();
  await expect(page.locator('#reviewCardSentence')).toHaveValue(sentence);
  const meaning = '暂时，目前；暂定的\n他说，这种局面暂时还不会结束。';
  const note = 'For the time being; provisionally.\n这里作副词，修饰整句话。\nEen voorlopig plan = 一份暂定计划。';
  await page.locator('#reviewCardMeaning').fill(meaning);
  await page.locator('#reviewCardNote').fill(note);
  await page.locator('#saveReviewCard').click();
  await expect(page.locator('#reviewCardDialog')).toBeHidden();
  await page.reload();
  await edit();
  await expect(page.locator('#reviewCardMeaning')).toHaveValue(meaning);
  await expect(page.locator('#reviewCardNote')).toHaveValue(note);
  await expect(page.locator('#reviewCardLanguage')).toHaveValue('nl');
  await page.locator('#reviewCardDialog').screenshot({ path: info.outputPath('edit-card.png') });
  await page.setViewportSize({ width: 360, height: 580 });
  await page.locator('#reviewCardNote').fill(note.repeat(10));
  await expect(page.locator('#saveReviewCard')).toBeInViewport({ ratio: 1 });
  await page.locator('#cancelReviewCard').click();
  await edit();
  await expect(page.locator('#reviewCardNote')).toHaveValue(note);
});

test('local checkpoints survive reload without a connection and can be explicitly cleared', async ({ page }) => {
  await seed(page);
  const view = page.locator('#practiceView');
  await view.getByText(/Learn new words/).click();
  await view.getByText('Show answer').click();
  await view.getByText('Forgot').click();
  await page.reload();
  await expect(view.locator('.pr-resume')).toContainText('2 / 3');
  await view.getByText(/Continue practice/).click();
  await view.getByRole('textbox').fill('rekening');
  await view.getByText('Check answer').click();
  await page.reload();
  await view.getByText(/Continue practice/).click();
  await expect(view.getByRole('status')).toContainText('Correct');
  await view.getByText(/Continue/).click();
  await expect(view.getByText('Sentence completion')).toBeVisible();
  await view.getByText('← Practice').click();
  page.once('dialog', dialog => dialog.accept());
  await view.getByText('Restart').click();
  await page.reload();
  await expect(view.locator('[data-act="fresh"] strong')).toHaveText('1');
  await expect(view.locator('.pr-resume')).toHaveCount(0);
});

test('sentence translations prompt a missing word instead of blind spelling', async ({ page }, info) => {
  const meaning = '他们用直升机向该地区洒水。';
  await seed(page, 'gooien', meaning, 'Met een helikopter gooien ze water over het gebied.');
  const view = page.locator('#practiceView');
  await view.getByText('Free practice').click();
  await view.getByLabel('Exercise').selectOption('spell');
  await expect(view.getByText(/No matching cards/)).toBeVisible();
  await view.getByText('← Practice').click();
  await view.getByText(/Learn new words/).click();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(view).toContainText('Met een helikopter ________ ze water over het gebied.');
  await expect(view).not.toContainText('gooien');
  await expect(view.getByText(meaning)).toBeVisible();
  await view.screenshot({ path: info.outputPath('gooien.png') });
  await view.getByRole('textbox').fill('gooien');
  await page.keyboard.press('Enter');
  await expect(view.getByText(meaning)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(view).toContainText('Session complete');
});

test('sentence translations without a matching sentence only ask for recognition', async ({ page }) => {
  await seed(page, 'gooien', '他们用直升机向该地区洒水', '');
  const view = page.locator('#practiceView');
  await view.getByText(/Learn new words/).click();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(view).toContainText('Session complete');
});

test('a large collection is capped for daily review but free practice samples without replacement', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('coachpage-system-font', 'rounded'));
  await page.route('**/__practice-sync.mjs', route => route.fulfill({
    path: new URL('../../assets/sync-v2.js', import.meta.url).pathname, contentType: 'text/javascript',
  }));
  await page.goto('/?view=practice');
  await page.locator('body:not([inert])').waitFor();
  await page.evaluate(async () => {
    const { NotebookSync } = await import('/__practice-sync.mjs');
    const scope = localStorage.getItem('dutch-transcript-notebook-v2-scope');
    const offline = async () => { throw new Error('Offline'); };
    const store = await NotebookSync.open({ scope, fetchState: offline, sendOperation: offline });
    try {
      for (let i = 0; i < 45; i++) {
        await store.put('card', `word-${i}`, {
          text: `woord ${i}`, meaning: `word ${i}`, language: 'nl', level: i < 30 ? 1 : 0,
          next_review: '2025-01-01T00:00:00.000Z', created_at: '2025-01-01T00:00:00.000Z',
        });
      }
    } finally { store.close(); }
  });
  await page.reload();
  const view = page.locator('#practiceView');
  await expect(view.locator('[data-act="fresh"] strong')).toHaveText('10');
  await expect(view.locator('[data-act="due"] strong')).toHaveText('25');
  await page.screenshot({ path: info.outputPath('daily-plan.png') });
  for (const [width, zoom] of [[390, 0.9], [320, 1], [375, 1.25]]) {
    await page.setViewportSize({ width, height: 812 });
    await page.evaluate(scale => { document.body.style.zoom = scale; }, zoom);
    for (const count of await view.locator('.pr-option strong').all()) {
      const lines = await count.evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
    }
    await page.screenshot({ path: info.outputPath(`plan-${width}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.evaluate(() => { document.body.style.zoom = '0.9'; });
  await page.setViewportSize({ width: 1024, height: 576 });
  await view.getByText('Free practice').click();
  await view.getByLabel('Exercise').selectOption('recall');
  await view.getByLabel('Cards', { exact: true }).selectOption('5');
  await page.screenshot({ path: info.outputPath('free-options.png') });
  await view.getByText(/Start practice/).click();
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    seen.add(await view.locator('.pr-word').innerText());
    await view.getByText('Show answer').click();
    await view.getByText(/I knew it/).click();
  }
  expect(seen.size).toBe(5);
  await expect(view).toContainText('5 / 5');
  await view.getByText('Finish').click();
  await view.getByText(/Start review/).click();
  const first = await view.locator('.pr-word').innerText();
  for (let i = 0; i < 3; i++) {
    const term = await view.locator('.pr-word').innerText();
    if (i) expect(term).not.toBe(first);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
  }
  await expect(view.locator('progress')).toHaveAttribute('value', '4');
  await expect(view.locator('progress')).toHaveAttribute('max', '50');
});

test('recognition shows numbered sentences then reveals each translation, meaning and notes', async ({ page }, info) => {
  const spoken = [];
  await page.route('**/api/**', route => route.abort());
  await page.addInitScript(() => {
    window.Audio = class { async play() { this.onended(); } };
  });
  await page.route('**/api/tts', route => {
    const { text, language } = route.request().postDataJSON();
    spoken.push([text, language]);
    return route.fulfill({ contentType: 'audio/mpeg', body: 'audio' });
  });
  const meaning = 'to be scammed by fake advertisements';
  const sentences = ['Veel mensen worden opgelicht door nepadvertenties op sociale media.', 'Mijn vriend is opgelicht toen hij online een telefoon kocht.'];
  const translations = ['Many people are scammed by fake advertisements on social media.', 'My friend was scammed when he bought a phone online.'];
  const note = 'Vocabulary:\n- oplichten — to scam, to defraud\n- opgelicht worden — to be scammed\n- nep — fake\n- de advertentie — advertisement\n- de nepadvertentie — fake advertisement';
  await seed(page, 'opgelicht worden door nepadvertenties', meaning, sentences.join('\n'));
  await page.goto('/?view=cards');
  await page.locator('[data-review-toggle]').click();
  await page.locator('.flashcard-menu summary').click();
  await page.locator('[data-review-edit]').click();
  const dialog = page.locator('#reviewCardDialog');
  for (const [i, text] of translations.entries()) await dialog.getByLabel(`Translation ${i + 1}`).fill(text);
  await page.locator('#reviewCardNote').fill(note);
  await page.locator('#saveReviewCard').click();
  await expect(dialog).toBeHidden();
  // Enable the mock speech endpoint only after local fixture editing is complete.
  await page.evaluate(() => {
    const baseUrl = localStorage.getItem('dutch-transcript-notebook-v2-scope');
    localStorage.setItem('dutch-transcript-api-config', JSON.stringify({ baseUrl }));
  });
  await page.goto('/?view=practice');
  const view = page.locator('#practiceView');
  await view.getByText(/Learn new words/).click();
  await expect(view.locator('ol li')).toHaveText(sentences);
  await expect(view.locator('ol')).toHaveCSS('list-style-type', 'decimal');
  await expect(view).not.toContainText(meaning);
  await expect(view).not.toContainText(translations[0]);
  await expect(view).not.toContainText('Vocabulary');
  await view.getByRole('button', { name: 'Play sentence 2' }).click();
  await expect.poll(() => spoken.length).toBe(1);
  await view.getByText('Show answer').click();
  await view.getByText('Play word').click();
  await expect.poll(() => spoken.length).toBe(2);
  await view.getByRole('button', { name: 'Play sentence 1' }).click();
  await expect.poll(() => spoken).toEqual([[sentences[1], 'nl'], ['opgelicht worden door nepadvertenties', 'nl'], [sentences[0], 'nl']]);
  await expect(view.locator('ol li small')).toHaveText(translations);
  await expect(view.locator('.pr-gloss')).toHaveText(meaning);
  await expect(view.locator('.pr-gloss')).toHaveCSS('color', 'rgb(52, 100, 78)');
  await expect(view.locator('.pr-note')).toHaveText(note);
  await view.screenshot({ path: info.outputPath('recognition.png') });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await view.getByText(/Continue practice/).click();
  await expect(view.locator('ol li small')).toHaveText(translations);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('recognition shows all examples without a hint and keyboard actions respect typing', async ({ page }, info) => {
  await seed(page);
  const view = page.locator('#practiceView');
  await view.getByText(/Learn new words/).click();
  await expect(view.getByText('Show hint')).toHaveCount(0);
  await expect(view.locator('ol li')).toHaveCount(2);
  await expect(view.getByRole('button', { name: 'Show answer', exact: true })).toHaveCount(1);
  await expect(view.getByRole('status')).toContainText('Mag ik de rekening');
  await view.screenshot({ path: info.outputPath('hint.png') });
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  await expect(view.locator('.pr-meaning')).toHaveCSS('font-weight', '400');
  await view.screenshot({ path: info.outputPath('spelling.png') });
  await page.keyboard.type('rekening');
  await page.keyboard.press('ArrowLeft');
  await expect(view.getByRole('status')).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(view.getByRole('status')).toContainText('Correct');
  await page.keyboard.press('Enter');
  await expect(view.getByText('Sentence completion')).toBeVisible();
});

test('free practice filters, checks a sentence and retries without rescheduling', async ({ page }, info) => {
  await seed(page);
  const view = page.locator('#practiceView');
  await page.screenshot({ path: info.outputPath('practice.png') });
  await view.getByText('Free practice').click();
  await view.getByLabel('Practice language').selectOption('ja');
  await expect(view.getByText(/No matching cards/)).toBeVisible();
  await view.getByLabel('Practice language').selectOption('nl');
  await view.getByLabel('Exercise').selectOption('context');
  await view.getByLabel('Cards', { exact: true }).selectOption('5');
  await view.getByText(/Start practice/).click();
  await expect(view).not.toContainText('rekening');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.screenshot({ path: info.outputPath('context.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await view.getByRole('textbox').fill('wrong');
  await view.getByRole('textbox').press('Enter');
  await expect(view.getByRole('status')).toContainText('rekening');
  await view.getByText(/Continue/).click();
  await expect(view).toContainText('0 / 1');
  await view.getByText(/Retry 1/).click();
  await view.getByRole('textbox').fill(' REKENING ');
  await view.getByText('Check answer').click();
  await view.getByText(/Continue/).click();
  await expect(view).toContainText('1 / 1');
  await view.getByText('Finish').click();
  await page.reload();
  await expect(view.locator('[data-act="fresh"] strong')).toHaveText('1');
  await expect(view.locator('[data-act="difficult"] strong')).toHaveText('0');
});

test('practice settings persist and the selected first step controls the next review', async ({ page }, info) => {
  await page.clock.install({ time: new Date('2026-12-28T11:00:00Z') });
  await seed(page);
  const view = page.locator('#practiceView');
  const settings = view.getByRole('button', { name: 'Practice settings' });
  await settings.click();
  await view.screenshot({ path: info.outputPath('settings.png') });
  await view.getByLabel('First (minutes)').fill('5');
  await view.getByLabel('Second (days)').fill('4');
  await view.getByText('Save settings').click();
  await expect(view.getByText(/third interval must/)).toBeVisible();
  await view.getByLabel('Third (days)').fill('7');
  await view.getByLabel('New words', { exact: true }).fill('6');
  await view.getByText('Save settings').click();
  await page.reload();
  await expect(view.getByText('Up to 6 per day')).toBeVisible();
  await settings.click();
  await expect(view.getByLabel('First (minutes)')).toHaveValue('5');
  await page.setViewportSize({ width: 360, height: 780 });
  await view.screenshot({ path: info.outputPath('mobile.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await view.getByText('← Practice').click();
  await view.getByText(/Learn new words/).click();
  await view.getByText('Show answer').click();
  await view.getByText(/I knew it/).click();
  for (let i = 0; i < 2; i++) {
    await view.getByRole('textbox').fill('rekening');
    await view.getByText('Check answer').click();
    await view.getByText(/Continue/).click();
  }
  await view.getByText('Finish').click();
  await expect(view).toContainText('Next review at');
  await settings.click();
  await view.getByText('Restore defaults').click();
  await view.getByText('Save settings').click();
  await page.clock.fastForward('05:05');
  await expect(view.locator('[data-act="due"] strong')).toHaveText('1');
});

test('FSRS hard step becomes due within the day after four incorrect attempts', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-28T11:00:00Z') });
  await seed(page);
  const view = page.locator('#practiceView');
  await view.getByRole('button', { name: 'Practice settings' }).click();
  await view.getByLabel('Review new words before FSRS').uncheck();
  await view.getByText('Save settings').click();
  await view.getByText(/Learn new words/).click();
  await view.getByText('Show answer').click();
  await view.getByText(/I knew it/).click();
  for (let i = 0; i < 4; i++) {
    await view.getByRole('textbox').fill('wrong');
    await view.getByText('Check answer').click();
    await expect(view.getByRole('status')).toContainText('Try again');
  }
  for (let i = 0; i < 2; i++) {
    await view.getByRole('textbox').fill('rekening');
    await view.getByText('Check answer').click();
    await view.getByText(/Continue/).click();
  }
  await expect(view).toContainText('Session complete');
  await page.reload();
  await expect(view).toContainText('Next review at');
  await page.clock.fastForward('05:00');
  await expect(view.locator('[data-act="due"] strong')).toHaveText('0');
  await page.clock.fastForward('01:05');
  await expect(view.locator('[data-act="due"] strong')).toHaveText('1');
  await expect(view.locator('[data-act="fresh"] strong')).toHaveText('0');
});

test('daily exercises schedule once and keep misses for extra practice', async ({ page }, info) => {
  await seed(page);
  const view = page.locator('#practiceView');
  await view.getByText(/Learn new words/).click();
  await view.getByText('Show answer').click();
  await view.getByText('Forgot').click();
  for (const label of ['Spelling', 'Sentence completion']) {
    await expect(view.getByText(label)).toBeVisible();
    await view.getByRole('textbox').fill('rekening');
    await view.getByText('Check answer').click();
    await view.getByText(/Continue/).click();
  }
  await expect(view).toContainText('Session complete');
  await page.screenshot({ path: info.outputPath('results.png') });
  await view.getByText(/Retry 1/).click();
  await view.getByText('Show answer').click();
  await view.getByText(/I knew it/).click();
  await expect(view).toContainText('Session complete');
  await page.reload();
  await expect(view.locator('[data-act="fresh"] strong')).toHaveText('0');
  await expect(view.locator('[data-act="difficult"] strong')).toHaveText('1');
  await view.getByText('Free practice').click();
  await view.getByLabel('Exercise').selectOption('listen');
  await view.getByText(/Start practice/).click();
  await expect(view.getByText(/Play word/)).toBeVisible();
  await expect(view).not.toContainText('rekening');
});
