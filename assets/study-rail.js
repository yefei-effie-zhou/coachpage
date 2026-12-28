import { getMarkRange } from '@tiptap/core';
import './study-rail.css';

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
    context: field(result.context), examples,
  };
}

export function createStudyRail({ editor, pop, sentenceForRange, speakSentence, notify, language, endpoint, saveCard, render }) {
  const $ = id => document.getElementById(id);
  const rail = $('languageAssistant');
  const result = $('assistantResult');
  const comment = $('inlineCommentText');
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
    const explain = name === 'explain';
    $('explainTab').hidden = $('annotationTab').hidden = $('studyQuote').hidden = card;
    $('backToExplain').hidden = $('studyCardForm').hidden = !card;
    $('annotationForm').hidden = name !== 'annotation';
    $('explainPanel').hidden = !explain;
    $('explainTab').setAttribute('aria-pressed', String(explain));
    $('annotationTab').setAttribute('aria-pressed', String(name === 'annotation'));
    $('speakStudyText').hidden = !explain;
    rail.scrollTop = 0;
    if (compact.matches) rail.scrollIntoView({ block: 'start' });
    (card ? $('studyFront') : explain || !$('savedAnnotation').hidden ? rail : comment).focus({ preventScroll: true });
  }

  function showAnnotation(reading) {
    $('savedAnnotation').hidden = $('editAnnotation').hidden = !reading;
    $('savedAnnotation').textContent = reading ? comment.value : '';
    comment.closest('label').hidden = $('cancelAnnotation').hidden = $('saveInlineComment').hidden = reading;
    $('deleteAnnotation').hidden = !current.editingComment;
    $('saveInlineComment').disabled = !comment.value.trim();
  }

  function open(selection, name) {
    if (!selection || current?.saving) return;
    close();
    const { from, to, text, sentence } = selection;
    const doc = editor.state.doc;
    const existing = getMarkRange(doc.resolve(from), editor.schema.marks.inlineComment);
    const note = existing && existing.to >= to
      ? doc.resolve(from).nodeAfter?.marks.find(mark => mark.type.name === 'inlineComment') : null;
    current = { ...selection, original: doc.textBetween(from, to), editingComment: !!note };
    getSelection().removeAllRanges();
    if (CSS.highlights) CSS.highlights.set('study-selection', new Highlight(domRange(current)));
    rail.hidden = false;
    $('assistantSelection').textContent = $('studyFront').value = text;
    $('studyLanguage').value = selection.language;
    $('studySentence').value = sentence === text ? '' : sentence;
    $('meaning').value = $('note').value = '';
    comment.value = note?.attrs.comment || '';
    showAnnotation(false);
    $('addItem').disabled = false;
    if (name === 'explain') explain();
    else mode(name);
  }

  function showResult({ english, chinese, context, grammar, examples }) {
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
    // The review screen displays text and sentence together before revealing the answer.
    const original = $('studySentence').value;
    $('studySentence').value = [original, ...examples.map(pair => pair.text)].filter(Boolean).join('\n');
    $('meaning').value = chinese || english;
    $('note').value = [chinese && english, grammar, original && context, ...examples.map(pair => pair.zh)]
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

  $('openLanguageAssistant').onclick = () => open(pending, 'explain');
  $('addInlineComment').onclick = () => open(pending, 'annotation');
  $('closeLanguageAssistant').onclick = $('cancelAnnotation').onclick = dismiss;
  $('explainTab').onclick = $('backToExplain').onclick = $('cancelCard').onclick = explain;
  $('annotationTab').onclick = () => mode('annotation');
  $('retryExplain').onclick = () => { current.request = null; explain(); };
  $('makeCard').onclick = () => mode('card');
  $('speakStudyText').onclick = event => speakSentence(current.text, event.currentTarget, current.language);
  rail.onkeydown = event => { if (event.key === 'Escape') dismiss(); };

  $('studyCardForm').onsubmit = async event => {
    event.preventDefault();
    const session = current;
    const text = $('studyFront').value.trim();
    if (!text || session.saving) return;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    session.saving = $('addItem').disabled = true;
    const saved = await saveCard({
      id, text, sentence: $('studySentence').value.trim(), language: $('studyLanguage').value,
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

  function changeComment(value) {
    const { from, to } = current;
    const type = editor.schema.marks.inlineComment;
    const doc = editor.state.doc;
    const existing = getMarkRange(doc.resolve(from), type);
    if (current.editingComment && (!existing || existing.to < to)) {
      return notify('The annotation changed. Select it again.', 'error');
    }
    if (!current.editingComment && doc.rangeHasMark(from, to, type)) {
      return notify('Select a single annotation to edit, or text without annotations.', 'error');
    }
    const target = current.editingComment ? existing : current;
    const tr = editor.state.tr.removeMark(target.from, target.to, type);
    if (value) tr.addMark(target.from, target.to, type.create({ comment: value }));
    if (!tr.docChanged) return notify('Select text that supports annotations.', 'error');
    editor.view.dispatch(tr);
    if (!value) return dismiss();
    current.editingComment = true;
    comment.value = value;
    showAnnotation(true);
    mode('annotation');
  }
  $('editAnnotation').onclick = () => {
    showAnnotation(false);
    comment.focus();
  };
  comment.oninput = () => { $('saveInlineComment').disabled = !comment.value.trim(); };
  $('annotationForm').onsubmit = event => {
    event.preventDefault();
    if (comment.value.trim()) changeComment(comment.value.trim());
  };
  $('deleteAnnotation').onclick = () => changeComment('');
  editor.view.dom.addEventListener('click', event => {
    const mark = event.target.closest('[data-comment]');
    if (!mark || !getSelection()?.isCollapsed) return;
    const pos = editor.view.posAtDOM(mark, 0);
    const span = getMarkRange(editor.state.doc.resolve(pos), editor.schema.marks.inlineComment);
    if (!span) return;
    capture(span, domRange(span));
    open(pending, 'annotation');
  });
  return { capture, close };
}
