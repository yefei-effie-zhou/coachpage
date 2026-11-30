const samples = [
  ['movie_series', 'Twin Peaks', '', 'en'],
  ['book', 'The Museum of Unfinished Languages and Other Ways of Remembering What We Heard on the Night Train', 'An annotated reading copy with marginal notes about memory, translation, and the very different things a sentence can carry across a border.', 'en'],
  ['article', '城市中的散步课 — Notes from a slow walk', '关于街道、记忆以及散步时听见的语言。A field report with observations about how street names change between languages, and five questions for the next walk.', 'zh'],
  ['audio', '夜のラジオ散歩', 'A quiet conversation recorded after midnight.', 'ja'],
  ['course', 'Luisteroefeningen', 'Oefeningen om klemtoon te herkennen en een gesprek in het Nederlands gaande te houden.', 'nl'],
  ['website', 'Forvo', '', 'en'],
  ['project', '翻译工作台与项目笔记', '词汇表、参考资料和第一轮修改。', 'zh'],
  ['article', 'A short note on first editions', 'Check the handwritten dates before comparing the translations.', 'en'],
  ['book', '雪国', '', 'ja'],
  ['audio', 'Field recording no. 3', '', 'en'],
  ['project', 'Dialogue map', 'Mark points where the speakers pause, switch language, or repeat a phrase.', 'en'],
  ['movie_series', 'Late Spring', '', 'ja'],
  ['website', 'Parallel corpora', 'A reference for working with aligned multilingual texts.', 'en'],
  ['course', 'Pronunciation in practice', '', 'en'],
];

export const paperFixture = {
  resources: [...samples, ...Array.from({ length: 30 }, (_, index) => {
    const [type, name, description, language] = samples[index % samples.length];
    return [type, `${name} · Reference ${index + 1}`, index % 3 ? description : '', language];
  })].map(([type, name, description, language_id], index) => ({
    id: `example-${index}`, type, name, description, language_id,
    deck_ids: index >= samples.length ? ['reference'] : index === 13 ? ['languages'] : ['fieldnotes'],
    status: index === 11 ? 'completed' : index === 1 ? 'active' : 'backlog',
    rating: index === 1 ? 9 : null,
    tag_ids: index === 1 ? ['translation', 'reading'] : [],
    murmurs: index === 1 ? ['夜行列車で読んだ。\nA passage to return to in winter.', '留意第二章的叙述声音。'].map((text, note) => ({
      id: `murmur-${note}`, text, created_at: `2026-05-0${note + 1}T09:00:00.000Z`, updated_at: `2026-05-0${note + 1}T09:00:00.000Z`,
    })) : [],
    created_at: '2026-05-01T09:00:00.000Z', updated_at: '2026-05-01T09:00:00.000Z',
  })),
  resourceDecks: [
    { id: 'fieldnotes', name: 'Field notes on language and cinema', emoji: '📚', cover_color: 'sage' },
    { id: 'languages', name: 'Listening Lab', emoji: '🎧', cover_color: 'blue' },
    { id: 'cuttings', name: 'Clippings', emoji: '✂️', cover_color: 'oat' },
    { id: 'studies', name: 'Studies in translation and everyday speech', emoji: '✍️', cover_color: 'clay' },
    { id: 'reference', name: 'Reference', emoji: '📎' },
  ],
  resourceTags: [{ id: 'translation', name: 'Translation' }, { id: 'reading', name: 'Reading' }],
  archives: samples.slice(0, 10).map(([, title, description, language], index) => ({
    id: `document-${index}`, title, html: description ? `<p>${description}</p>` : '',
    language: language === 'zh' ? 'en' : language,
    annotations: index === 4 ? [{ id: 'example-annotation', text: 'klemtoon', meaning: 'stress' }] : [],
    document_date: '2026-05-01', created_at: '2026-05-01T09:00:00.000Z', updated_at: '2026-05-01T09:00:00.000Z',
  })),
};

export async function seedPaperWorkspace(page) {
  await page.route('**/__paper-test-sync.mjs', route => route.fulfill({
    path: new URL('../../assets/sync-v2.js', import.meta.url).pathname,
    contentType: 'text/javascript',
  }));
  await page.goto('/?view=resources');
  await page.locator('body:not([inert])').waitFor();
  await page.evaluate(async ({ resources, resourceDecks, resourceTags, archives }) => {
    const { NotebookSync } = await import('/__paper-test-sync.mjs');
    const scope = localStorage.getItem('dutch-transcript-notebook-v2-scope');
    const offline = async () => { throw new Error('Fixture is offline'); };
    const store = await NotebookSync.open({ scope, fetchState: offline, sendOperation: offline });
    try {
      const settings = store.view('settings').find(item => item.id === 'resources');
      const languages = { en: 'English', ja: '日本語', zh: '中文', nl: 'Nederlands' };
      await store.put('settings', 'resources', { ...settings, decks: resourceDecks, tags: resourceTags });
      for (const item of resources) {
        const language_id = settings.languages.find(language => language.name === languages[item.language_id]).id;
        await store.put('resource', item.id, { ...item, language_id });
      }
      for (const document of archives) await store.put('document', document.id, document);
    } finally { store.close(); }
  }, paperFixture);
  await page.reload();
}
