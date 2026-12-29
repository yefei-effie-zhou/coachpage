import './study-rail.css';
import { sentenceEditor, sentenceSpeaker } from './card-sentences.js';

async function translate(url, { text, sentence, language }, signal) {
  const response = await fetch(url, {
    method: 'POST', credentials: 'include', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text, sentence, language, mode: /\s/.test(text) ? 'phrase' : 'word',
      source_language: { nl: 'Dutch', en: 'English', ja: 'Japanese' }[language],
      target_languages: ['English', 'Chinese'],
    }),
  });
  if (!response.ok) throw new Error(`Translation failed (${response.status})`);
  const data = await response.json();
  const result = typeof data.output_text === 'string'
    ? JSON.parse(data.output_text.replace(/^```json\s*|\s*```$/g, '')) : data;
  const field = value => typeof value === 'string' ? value.trim() : '';
  const english = field(result.english || result.en);
  const chinese = field(result.chinese || result.zh);
  if (!english && !chinese) throw new Error('Missing translation');
  const pairs = Array.isArray(result.examples) ? result.examples : [{ text: result.example, zh: result.example_zh }];
  const examples = pairs.map(pair => ({ text: field(pair?.text), zh: field(pair?.zh) }))
    .filter(pair => pair.text).slice(0, 3);
  return {
    english, chinese, grammar: field(result.grammar || result.grammar_analysis),
    lemma: field(result.card?.lemma), forms: field(result.card?.forms),
    cardMeaning: field(result.card?.meaning), cardEnglish: field(result.card?.english),
    context: field(result.context), examples,
  };
}

export function createStudyRail({ editor, pop, sentenceForRange, speakSentence, notify, language, endpoint, saveCard, render }) {
  const $ = id => document.getElementById(id);
  const rail = $('languageAssistant');
  const result = $('assistantResult');
  const sentences = sentenceEditor($('studySentence'));
  const compact = matchMedia('(max-width: 1080px)');
  let pending, current;

  // Keep document positions independent of the browser selection while a field has focus.
  function capture({ from, to }, range) {
    pending = { from, to, text: range.toString().trim(), sentence: sentenceForRange(range), language: language() };
  }

  function domRange({ from, to }) {
    const start = editor.view.domAtPos(from, 1);
    const end = editor.view.domAtPos(to, -1);
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    return range;
  }

  function close() {
    current?.request?.abort();
    if (current && compact.matches) $('marginToggle').setAttribute('aria-expanded', 'false');
    current = pending = null;
    rail.hidden = true;
    pop.style.display = 'none';
    CSS.highlights?.delete('study-selection');
  }

  function dismiss() {
    const source = current && editor.view.domAtPos(current.from).node;
    close();
    if (compact.matches) source?.parentElement?.scrollIntoView({ block: 'center' });
  }

  editor.on('transaction', ({ transaction }) => {
    if (!transaction.docChanged) return;
    pending = null;
    pop.style.display = 'none';
    if (!current) return;
    const from = transaction.mapping.map(current.from, 1);
    const to = transaction.mapping.map(current.to, -1);
    if (from >= to || transaction.doc.textBetween(from, to) !== current.original) {
      close();
      return;
    }
    Object.assign(current, { from, to });
    if (CSS.highlights) CSS.highlights.set('study-selection', new Highlight(domRange(current)));
  });

  function mode(name) {
    const card = name === 'card';
    $('explainHeading').hidden = $('studyQuote').hidden = $('explainPanel').hidden = card;
    $('backToExplain').hidden = $('studyCardForm').hidden = !card;
    rail.scrollTop = 0;
    if (compact.matches) {
      $('marginToggle').setAttribute('aria-expanded', 'true');
      requestAnimationFrame(() => rail.scrollIntoView({ block: 'start' }));
    }
    (card ? $('studyFront') : rail).focus({ preventScroll: true });
  }

  function open(selection) {
    if (!selection || current?.saving) return;
    close();
    const { from, to, text, sentence } = selection;
    current = { ...selection, original: editor.state.doc.textBetween(from, to) };
    getSelection().removeAllRanges();
    if (CSS.highlights) CSS.highlights.set('study-selection', new Highlight(domRange(current)));
    rail.hidden = false;
    $('assistantSelection').textContent = $('studyFront').value = text;
    $('studyLanguage').value = selection.language;
    current.sourceSentence = sentence === text ? '' : sentence.replace(/\s*\r?\n\s*/g, ' ');
    sentences.set(current.sourceSentence ? [{ text: current.sourceSentence }] : []);
    $('meaning').value = $('note').value = '';
    $('addItem').disabled = false;
    explain();
  }

  function showResult({ english, chinese, context, grammar, examples, lemma, forms, cardMeaning, cardEnglish }) {
    result.replaceChildren();
    for (const [label, ...lines] of [
      ['', chinese, english], ['In context', context || current.sentence],
      ['Grammar', grammar],
    ]) {
      if (!lines.some(Boolean)) continue;
      const block = document.createElement('div');
      if (label) {
        const heading = document.createElement('h3');
        heading.textContent = label;
        block.append(heading);
      }
      for (const line of lines.filter(Boolean)) {
        const p = document.createElement('p');
        p.textContent = line;
        block.append(p);
      }
      result.append(block);
    }
    if (examples.length) {
      const block = document.createElement('div');
      const heading = document.createElement('h3');
      heading.textContent = examples.length === 1 ? 'Example' : 'Examples';
      const list = document.createElement('ol');
      for (const { text, zh } of examples) {
        const item = document.createElement('li');
        item.textContent = text;
        item.insertAdjacentHTML('beforeend', sentenceSpeaker(list.children.length));
        item.querySelector('button').onclick = event => speakSentence(text, event.currentTarget, current.language);
        if (zh) {
          const translation = document.createElement('p');
          translation.lang = 'zh';
          translation.textContent = zh;
          item.append(translation);
        }
        list.append(item);
      }
      block.append(heading, list);
      result.append(block);
    }
    const original = current.sourceSentence;
    sentences.set(original ? [{ text: original, zh: context }, ...examples] : examples);
    $('studyFront').value = lemma || current.text;
    $('meaning').value = cardMeaning || chinese || english;
    $('note').value = [cardEnglish || (chinese && english),
      lemma && lemma !== current.text && `原文形式：${current.text}`, forms, grammar]
      .filter(Boolean).join('\n');
  }

  async function explain() {
    mode('explain');
    if (current.request) return;
    const session = current;
    session.request = new AbortController();
    $('retryExplain').hidden = true;
    const url = endpoint();
    $('makeCard').disabled = false;
    if (!url || session.text.length > 300) {
      result.textContent = !url ? 'Connect the translation service in Settings, or make a card manually.'
        : 'Select up to 300 characters to explain, or make a card manually.';
      return;
    }
    result.textContent = 'Explaining…';
    $('makeCard').disabled = true;
    try {
      const answer = await translate(url, session, session.request.signal);
      if (session === current) showResult(answer);
    } catch {
      if (session !== current) return;
      result.textContent = 'Could not load the explanation. Retry or make a card manually.';
      $('retryExplain').hidden = false;
    } finally {
      if (session === current) $('makeCard').disabled = false;
    }
  }

  $('openLanguageAssistant').onclick = () => open(pending);
  $('closeLanguageAssistant').onclick = dismiss;
  $('backToExplain').onclick = $('cancelCard').onclick = explain;
  $('retryExplain').onclick = () => { current.request = null; explain(); };
  $('makeCard').onclick = () => mode('card');
  $('speakStudyText').onclick = event => speakSentence(current.text, event.currentTarget, current.language);
  rail.onkeydown = event => { if (event.key === 'Escape') dismiss(); };

  $('studyCardForm').onsubmit = async event => {
    event.preventDefault();
    const session = current;
    const text = $('studyFront').value.trim();
    if (!text || session.saving) return;
    const lines = sentences.read();
    if (!lines) return;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    session.saving = $('addItem').disabled = true;
    const saved = await saveCard({
      id, text, ...lines, language: $('studyLanguage').value,
      meaning: $('meaning').value.trim(), note: $('note').value.trim(),
      level: 0, created_at: now, next_review: now,
    });
    if (session !== current) return;
    session.saving = $('addItem').disabled = false;
    if (!saved) return;
    const { from, to } = session;
    const type = editor.schema.marks.annotation;
    // An overlapping second card must not replace the first card's link.
    if (!editor.state.doc.rangeHasMark(from, to, type)) {
      editor.view.dispatch(editor.state.tr.addMark(from, to, type.create({ itemId: id, kind: 'phrase' })));
    }
    dismiss();
    render();
    notify('Card saved.');
  };

  return { capture, close };
}
