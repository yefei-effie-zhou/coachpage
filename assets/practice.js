import { practiceDefaults, practiceRanges, practiceSettings } from './review-scheduler.js';
import { cardSentences, sentenceSpeaker } from './card-sentences.js';

const modes = {
  mixed: 'Mixed practice', recall: 'Recognition', listen: 'Listening',
  spell: 'Spelling', context: 'Sentence completion',
};
const normalize = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

// Older cards sometimes store the translation of the whole sentence as the meaning.
function shortGloss(card) {
  const text = card.meaning?.trim() || '';
  if (!text || /[\r\n。！？!?]|[.](?:\s|$)/u.test(text)) return false;
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)
    ? [...text].length <= 10 : text.length <= 48 && text.split(/\s+/).length <= 6;
}

function canSpell(card) {
  const term = card.text.trim();
  return shortGloss(card) && normalize(card.meaning) !== normalize(term) &&
    !/[。！？!?\r\n]|\.$/u.test(term) && term.split(/\s+/).length <= 4 &&
    (card.language !== 'ja' || [...term].length <= 10);
}

// A card can contain the original sentence and several generated examples.
function cloze(card) {
  const term = card.text.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const boundary = card.language === 'ja' ? term : `(?<![\\p{L}\\p{N}])${term}(?![\\p{L}\\p{N}])`;
  const pattern = new RegExp(boundary, 'giu');
  for (const line of (card.sentence || '').split(/\r?\n/)) {
    const masked = line.replace(pattern, '________');
    if (masked !== line && /[\p{L}\p{N}]/u.test(masked)) return { masked, line };
  }
  return null;
}

export function createPractice(root, { cards, due, reviewLogFor, localDayKey, shuffledReviewIds,
  rate, speak, languageName, esc, openCards, preferences, saveSettings, progress }) {
  let language = 'all', mode = 'mixed', size = 10, screen = 'home', session, wakeTimer;
  const find = selector => root.querySelector(selector);
  const pool = () => cards().filter(c => c.text?.trim() && !c._syncCandidate &&
    (language === 'all' || (c.language || 'nl') === language));
  const languagePicker = () => `<select aria-label="Practice language" data-language>
    ${['all', 'nl', 'en', 'ja'].map(code => `<option value="${code}" ${language === code ? 'selected' : ''}>${code === 'all' ? 'All languages' : languageName(code)}</option>`).join('')}
  </select>`;
  const back = '<button data-act="home">← Practice</button>';
  const content = value => `<span data-user-content>${esc(value)}</span>`;
  const primary = (action, label) => `<button class="pr-main" data-act="${action}">${label}</button>`;
  const footer = (left, right) => `<div class="pr-row pr-foot">${left}${right}</div>`;
  function actions(left, right) {
    const key = (button, label, shortcut) => button.replace('data-act=', `aria-keyshortcuts="${shortcut}" data-act=`)
      .replace('</button>', ` <kbd aria-hidden="true">${label}</kbd></button>`);
    return `<div class="pr-row pr-foot pr-actions">${left ? key(left, '⇧ Enter', 'Shift+Enter') : ''}${key(right, 'Enter', 'Enter')}</div>`;
  }

  function settingsPage(values = practiceSettings(preferences())) {
    screen = 'settings';
    clearTimeout(wakeTimer);
    const field = (key, title) => {
      const [min, max] = practiceRanges[key];
      return `<label>${title}<input type="number" inputmode="numeric" name="${key}" required min="${min}" max="${max}" value="${values[key]}"></label>`;
    };
    root.innerHTML = `${back}<h2>Practice settings</h2>
      <form class="pr-settings">
        <fieldset><legend>Daily goals</legend>
          <div class="pr-fields">${field('fresh', 'New words')}${field('due', 'Review cards')}</div>
        </fieldset>
        <fieldset><legend>New word practice</legend>
          <label class="pr-toggle"><input type="checkbox" name="reinforce" ${values.reinforce ? 'checked' : ''}>Review new words before FSRS</label>
          <div class="pr-fields" data-steps>${field('minutes', 'First (minutes)')}${field('firstDays', 'Second (days)')}${field('secondDays', 'Third (days)')}</div>
          <small data-summary></small>
        </fieldset>
        <fieldset><legend>FSRS</legend>
          <div class="pr-fields">${field('retention', 'Target retention (%)')}<small>Higher targets mean more frequent reviews. Choose 75–97%.</small></div>
          <p>If daily reviews feel overwhelming, try lowering your target to 85%. If you’re preparing for a language exam, try raising it to 93–95%.</p>
        </fieldset>
        <small>Saved on this device. Changes apply after your next review, not to existing due dates.</small>
        <div role="alert" hidden></div>
        <div class="pr-row pr-foot"><button type="button" data-act="defaults">Restore defaults</button><button class="pr-main" type="submit">Save settings</button></div>
      </form>`;
    const form = find('form'), fields = form.elements;
    function update() {
      const enabled = fields.reinforce.checked;
      const steps = find('[data-steps]');
      steps.hidden = !enabled;
      steps.querySelectorAll('input').forEach(input => { input.disabled = !enabled; });
      const increasing = fields.firstDays.valueAsNumber < fields.secondDays.valueAsNumber;
      fields.secondDays.setCustomValidity(enabled && !increasing ? 'Choose a longer interval than the second step.' : '');
      find('[role="alert"]').hidden = true;
      find('[data-summary]').textContent = !enabled ? 'Use FSRS from the first review.' :
        !increasing ? 'The third interval must be longer than the second.' :
        `${fields.minutes.value} min → ${fields.firstDays.value} d → ${fields.secondDays.value} d → FSRS. A mistake restarts the steps.`;
    }
    form.oninput = update;
    update();
    form.onsubmit = event => {
      event.preventDefault();
      const next = { ...values, reinforce: fields.reinforce.checked };
      for (const key of Object.keys(practiceRanges)) {
        if (!fields[key].disabled) next[key] = fields[key].valueAsNumber;
      }
      if (saveSettings(next)) return home();
      const alert = find('[role="alert"]');
      alert.textContent = 'Could not save. Check browser storage and try again.';
      alert.hidden = false;
    };
  }

  function plan(settings = practiceSettings(preferences())) {
    const now = new Date(), today = localDayKey(now);
    const later = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const learning = [];
    const groups = { due: [], fresh: [], difficult: [] };
    const remaining = { due: settings.due, fresh: settings.fresh };
    for (const card of pool()) {
      const last = reviewLogFor(card).at(-1);
      const memory = card.fsrs;
      if (memory ? memory.errors > 0 : ['forgot', 'fuzzy'].includes(last?.rating)) groups.difficult.push(card);
      if (localDayKey(memory?.last_review || last?.at) === today) {
        const kind = memory?.kind || last?.practiceKind;
        if (Object.hasOwn(remaining, kind)) remaining[kind]--;
        if (!memory) continue;
      }
      if (memory && Date.parse(card.next_review) > now.getTime()) {
        if (Date.parse(card.next_review) < later.getTime()) later.setTime(Date.parse(card.next_review));
        continue;
      }
      if (memory && memory.state !== 2 && localDayKey(memory.last_review) === today) {
        learning.push(card);
        continue;
      }
      if (!due(card)) continue;
      const previouslyScheduled = Date.parse(card.next_review) > Date.parse(card.created_at) + 60000;
      const kind = memory || last || Number(card.level) > 0 || previouslyScheduled ? 'due' : 'fresh';
      groups[kind].push(card);
    }
    for (const kind of ['due', 'fresh']) {
      const field = kind === 'due' ? 'next_review' : 'created_at';
      groups[kind].sort((a, b) => (a[field] || '').localeCompare(b[field] || ''));
      groups[kind] = groups[kind].slice(0, Math.max(0, remaining[kind]));
    }
    groups.due = learning.sort((a, b) => a.next_review.localeCompare(b.next_review)).concat(groups.due).slice(0, settings.due);
    groups.wakeAt = later;
    const lastTime = card => Date.parse(card.fsrs?.last_review || reviewLogFor(card).at(-1)?.at);
    groups.difficult.sort((a, b) => lastTime(b) - lastTime(a));
    groups.difficult = groups.difficult.slice(0, 25);
    return groups;
  }

  function home() {
    screen = 'home';
    session = null;
    const settings = practiceSettings(preferences());
    const groups = plan(settings);
    const saved = progress.load();
    const resume = saved ? `<div class="pr-resume">
      <div><b>${saved.language === 'all' ? 'All languages' : languageName(saved.language)} · ${saved.index + 1} / ${saved.total}</b>
      <small>${modes[saved.queue[0].steps[0]]}</small></div>
      <div class="pr-row"><button data-act="restart">Restart</button>${primary('resume', 'Continue practice →')}</div>
    </div>` : '';
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(() => {
      if (!root.hidden && screen === 'home') home();
    }, Math.max(100, groups.wakeAt.getTime() - Date.now() + 50));
    const row = (kind, name, caption) => `<button class="pr-option" data-act="${kind}" ${groups[kind].length ? '' : 'disabled'}>
      <strong>${groups[kind].length}</strong><span>${name}<small>${caption}</small></span><span aria-hidden="true">›</span></button>`;
    const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    const upcoming = localDayKey(groups.wakeAt) === localDayKey(new Date())
      ? `Next review at ${groups.wakeAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Done for today';
    const start = groups.due.length ? primary('due', 'Start review →') :
      groups.fresh.length ? primary('fresh', 'Learn new words →') : `<small>${upcoming}</small>`;
    root.innerHTML = `<div class="pr-row"><h2>Practice</h2><div class="pr-row">${languagePicker()}<button data-act="settings" aria-label="Practice settings">Settings</button></div></div><small>${date}</small>
      ${resume}${pool().length ? `<div class="pr-list">
        ${row('due', 'Due for review', `FSRS · ${settings.due} per day, plus follow-ups`)}
        ${row('fresh', 'New words', `Up to ${settings.fresh} per day`)}
        ${row('difficult', 'Difficult words', 'Retry recent misses without rescheduling')}
      </div>${footer('<button data-act="free">Free practice</button>', start)}` :
      `<div class="pr-stage">No flashcards in this selection.${primary('cards', 'Open flashcards')}</div>`}`;
  }

  function eligible() {
    return pool().filter(card => {
      if (mode === 'context') return cloze(card);
      if (mode === 'spell') return canSpell(card);
      return true;
    });
  }

  function free() {
    screen = 'free';
    const count = Math.min(size, eligible().length);
    root.innerHTML = `<div class="pr-row">${back}${languagePicker()}</div>
      <h2>Free practice</h2><p>Random cards, no repeats. Your review schedule stays the same.</p>
      <div class="pr-fields">
        <label>Exercise<select data-mode>${Object.entries(modes).map(([key, label]) =>
          `<option value="${key}" ${mode === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label>Cards<select aria-label="Cards" data-size>${[5, 10, 20, 30].map(n =>
          `<option ${size === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>${footer(`<small>${count ? `${count} card${count === 1 ? '' : 's'} in this round` : 'No matching cards. Try another exercise or language.'}</small>`,
        count ? primary('start', 'Start practice →') : '')}`;
  }

  function checkpoint(answer = null) {
    const s = session;
    if (!s.pending.length && !s.current) return;
    progress.save({
      id: s.id, language, kind: s.kind, exercise: s.exercise, index: s.index, total: s.total, count: s.count, answer,
      queue: [s.current, ...s.pending].map(({ card, steps, failedSteps, wrong }) => ({
        id: String(card.id), steps: [...steps], failedSteps: [...failedSteps], wrong,
        reviewed: card.fsrs?.last_review || null,
      })),
      missed: s.missed.map(card => ({ id: String(card.id), steps: [...s.errors.get(card.id)] })),
    });
  }

  function resume() {
    const saved = progress.load();
    if (!saved) return home();
    const byId = new Map(cards().filter(c => c.text?.trim() && !c._syncCandidate).map(c => [String(c.id), c]));
    const pending = [], missed = [], errors = new Map();
    const scheduled = saved.kind === 'due' || saved.kind === 'fresh';
    for (const entry of saved.queue) {
      const card = byId.get(entry.id);
      // A finished card can sync just before the device closes, ahead of its queue update.
      if (!card || (scheduled && (card.fsrs?.last_review || null) !== entry.reviewed)) continue;
      const context = cloze(card);
      const steps = entry.steps.filter(step => step === 'context' ? context : step !== 'spell' || canSpell(card));
      if (steps.length) pending.push({ card, context, steps, failedSteps: [...entry.failedSteps], wrong: entry.wrong });
    }
    if (!pending.length) {
      find('.pr-resume small').textContent = 'No remaining cards available. Sync your flashcards or restart.';
      return;
    }
    for (const entry of saved.missed) {
      const card = byId.get(entry.id);
      if (!card) continue;
      missed.push(card);
      errors.set(card.id, entry.steps);
    }
    language = saved.language;
    const current = pending[0];
    const remaining = pending.reduce((sum, entry) => sum + entry.steps.length, 0);
    session = {
      id: saved.id, kind: saved.kind, exercise: saved.exercise, total: saved.total, index: saved.total - remaining,
      count: saved.count, pending, missed, errors, busy: false,
    };
    next(false);
    if (saved.answer && saved.queue[0].id === String(current.card.id) && saved.queue[0].steps[0] === current.steps[0]) {
      reveal(false, saved.answer);
    }
  }

  function start(kind, list, exercise, retrySteps = new Map()) {
    if (!list.length) return home();
    if (progress.load() && !confirm('Replace your unfinished practice session? Completed reviews will be kept.')) return;
    const byId = new Map(list.map(card => [String(card.id), card]));
    const ids = shuffledReviewIds(list).slice(0, kind === 'free' ? size : list.length);
    // Keep mistakes with the card while its questions move through the queue.
    const pending = ids.map((id, index) => {
      const card = byId.get(id), context = cloze(card);
      const available = ['recall'];
      if (canSpell(card)) available.push('spell');
      if (context) available.push('context');
      const single = exercise === 'mixed' ? available[index % available.length] : exercise;
      const steps = retrySteps.get(card.id)?.slice() || (exercise === 'daily' ? available : [single]);
      return { card, context, steps, failedSteps: [], wrong: 0 };
    });
    const total = pending.reduce((count, item) => count + item.steps.length, 0);
    session = { id: crypto.randomUUID(), kind, exercise, pending, total, count: ids.length, index: 0, missed: [], errors: new Map(), busy: false };
    next();
  }

  function next(save = true) {
    const s = session;
    if (!s.pending.length) return results();
    s.current = s.pending.shift();
    if (save) checkpoint();
    question();
  }

  function recognition(card, revealed = false) {
    const lines = cardSentences(card);
    return `${revealed && card.meaning ? `<div class="pr-gloss">${content(card.meaning)}</div>` : ''}
      ${lines.length ? `<ol>${lines.map(({ text, zh }, i) =>
        `<li>${content(text)}${sentenceSpeaker(i)}${revealed && zh ? `<small>${content(zh)}</small>` : ''}</li>`).join('')}</ol>` : ''}
      ${revealed && card.note ? `<div class="pr-note">${content(card.note)}</div>` : ''}
      ${revealed && !card.meaning && !card.note && !lines.some(line => line.zh) ? '<small>No definition saved</small>' : ''}
      <button data-act="play">▶ Play word</button>`;
  }

  function question() {
    screen = 'question';
    const s = session, { card, steps, context } = s.current, step = steps[0];
    const prompt = step === 'listen' ? '<button data-act="play">▶ Play word</button>' :
      content(step === 'context' ? context.masked : step === 'spell' ? card.meaning : card.text);
    const promptClass = step === 'context' ? 'pr-context' : step === 'spell' ? 'pr-meaning' : 'pr-word';
    const translation = step === 'context' && card.meaning?.trim() && !shortGloss(card) &&
      !normalize(card.meaning).includes(normalize(card.text));
    const hint = step !== 'recall' ? '<button data-act="hint">Show hint</button>' : '';
    root.innerHTML = `<div class="pr-row">${back}<small>${languageName(card.language)} · ${s.index + 1} / ${s.total}</small></div>
      <progress aria-label="Round progress" value="${s.index + 1}" max="${s.total}"></progress>
      <div class="pr-stage"><small>${modes[step]}</small>
        <div class="${promptClass}">${prompt}</div>
        ${translation ? `<small class="pr-translation">${content(card.meaning)}</small>` : ''}
        ${step === 'recall' ? '' : '<input aria-label="Your answer" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type your answer">'}
        ${step === 'recall' ? `<div class="pr-answer pr-recall" role="status">${recognition(card)}</div>` :
          '<div class="pr-answer" role="status" hidden></div>'}
      </div>${actions(hint, step === 'recall' ? primary('show', 'Show answer') : primary('check', 'Check answer'))}`;
    (find('input') || find('.pr-main')).focus({ preventScroll: true });
  }

  function reveal(skip = false, restored = null) {
    const s = session.current, card = s.card, input = find('input');
    const answer = find('.pr-answer');
    if (input && !restored && !skip && !input.value.trim()) {
      answer.hidden = false;
      answer.textContent = 'Type your answer or choose Show answer.';
      input.focus();
      return;
    }
    const correct = restored ? restored === 'correct' : input && !skip && normalize(input.value) === normalize(card.text);
    if (input) {
      if (restored) input.hidden = true;
      if (!correct && !restored) {
        if (!s.failedSteps.includes(s.steps[0])) s.failedSteps.push(s.steps[0]);
        s.wrong = skip ? Math.max(7, s.wrong) : s.wrong + 1;
        if (session.exercise === 'daily' && !skip && s.wrong < 7) {
          checkpoint();
          answer.hidden = false;
          answer.textContent = 'Not quite. Try again or show the answer.';
          find('.pr-actions').outerHTML = actions('<button data-act="show">Show answer</button>', primary('check', 'Check answer'));
          input.focus();
          input.select();
          return;
        }
      }
      input.readOnly = true;
    }
    screen = 'answer';
    if (!restored) checkpoint(input ? (correct ? 'correct' : 'incorrect') : 'revealed');
    if (s.steps[0] === 'recall') {
      answer.innerHTML = recognition(card, true);
      find('.pr-foot').outerHTML = actions('<button data-act="miss">Forgot</button>', primary('continue', 'I knew it →'));
      find('.pr-main').focus({ preventScroll: true });
      return;
    }
    const lines = cardSentences(card);
    const index = s.context ? lines.findIndex(line => line.text === s.context.line) : 0;
    const { text: sentence, zh } = lines[index] || {};
    answer.hidden = false;
    answer.innerHTML = `${input ? `<b>${correct ? 'Correct' : 'Answer'} · ${content(card.text)}</b>` : ''}
      ${s.steps[0] === 'spell' || find('.pr-translation') ? '' : `<div>${content(card.meaning || card.note || 'No definition saved')}</div>`}
      ${sentence ? `<div class="pr-example">${content(sentence)}${sentenceSpeaker(index)}${zh && zh !== card.meaning ? `<small class="card-translation">${content(zh)}</small>` : ''}</div>` : ''}
      ${s.steps[0] === 'listen' ? '' : '<button data-act="play">▶ Play word</button>'}`;
    find('.pr-foot').outerHTML = actions('', primary('continue', 'Continue →'));
    find('.pr-main').focus({ preventScroll: true });
  }

  async function advance(miss) {
    const s = session;
    if (s.busy) return;
    const item = s.current, { card, steps, failedSteps } = item;
    if (miss && !failedSteps.includes(steps[0])) {
      failedSteps.push(steps[0]);
      item.wrong++;
    }
    if (steps.length > 1) {
      steps.shift();
      // Leave two to four other questions between encounters when possible.
      s.pending.splice(2 + Math.floor(Math.random() * 3), 0, item);
      s.index++;
      return next();
    }
    if (s.kind === 'fresh' || s.kind === 'due') {
      s.busy = true;
      root.setAttribute('aria-busy', 'true');
      let saved;
      try { saved = await rate(card, item.wrong, s.kind); }
      finally { s.busy = false; root.removeAttribute('aria-busy'); }
      if (!saved || session !== s) return;
    }
    if (failedSteps.length) {
      s.missed.push(card);
      s.errors.set(card.id, failedSteps);
    }
    s.index++;
    next();
  }

  function results() {
    screen = 'results';
    progress.save(null);
    const { count, missed } = session;
    root.innerHTML = `<div class="pr-row"><h2>Session complete</h2><small>${language === 'all' ? 'All languages' : languageName(language)}</small></div>
      <div class="pr-stage"><div class="pr-word"><strong>${count - missed.length}</strong> / ${count}</div>
        <b>Words recalled</b>${missed.length ? `<div>${missed.length} to try again</div>
        <small>${content(missed.map(c => c.text).join(' · '))}</small>` : '<small>All correct</small>'}</div>
      ${actions(missed.length ? '<button data-act="home">Finish</button>' : '', missed.length ? primary('retry', `Retry ${missed.length} →`) : primary('home', 'Finish'))}`;
    find('.pr-main').focus({ preventScroll: true });
  }

  function refresh() {
    if (screen === 'home') home();
    if (screen === 'free') free();
  }
  root.onchange = ({ target }) => {
    if (target.matches('[data-language]')) language = target.value;
    if (target.matches('[data-mode]')) mode = target.value;
    if (target.matches('[data-size]')) size = Number(target.value);
    refresh();
  };
  root.onkeydown = event => {
    if (!session || event.isComposing || event.keyCode === 229 || event.altKey || event.metaKey || event.ctrlKey) return;
    const typing = event.target.matches('input:not([readonly])');
    let target;
    if (event.key === 'Enter' && event.shiftKey) target = find('.pr-actions button:not(.pr-main)');
    else if (event.key === 'Enter') target = event.target.closest('button') || find('.pr-main');
    else if (!typing && event.key === 'ArrowLeft') target = find('.pr-actions button:not(.pr-main)');
    else if (!typing && event.key === 'ArrowRight') target = find('.pr-main');
    else return;
    event.preventDefault();
    if (!event.repeat) target?.click();
  };
  root.onclick = event => {
    const button = event.target.closest('button[data-act]');
    if (!button || session?.busy) return;
    const action = button.dataset.act;
    switch (action) {
      case 'resume': return resume();
      case 'restart':
        if (confirm('Clear this practice session? Completed reviews will be kept.')) {
          progress.save(null);
          home();
        }
        return;
      case 'home': return home();
      case 'settings': return settingsPage();
      case 'defaults': return settingsPage(practiceDefaults);
      case 'cards': return openCards();
      case 'free': return free();
      case 'start': return start('free', eligible(), mode);
      case 'fresh': case 'due': return start(action, plan()[action], 'daily');
      case 'difficult': return start(action, plan().difficult, 'mixed');
      case 'retry': return start('retry', session.missed, session.exercise, session.errors);
      case 'play-sentence': {
        const card = session.current.card;
        return speak(cardSentences(card)[button.dataset.sentenceIndex]?.text, button, card.language);
      }
      case 'play': {
        const card = session.current.card;
        return speak(card.text, button, card.language);
      }
      case 'hint': {
        const card = session.current.card;
        const hint = find('.pr-answer');
        hint.hidden = false;
        hint.textContent = `${Array.from(card.text)[0]}…`;
        button.dataset.act = 'show';
        button.firstChild.textContent = 'Show answer ';
        find('input').focus({ preventScroll: true });
        return;
      }
      case 'show': return reveal(true);
      case 'check': return reveal();
      case 'miss': case 'continue': return advance(action === 'miss');
    }
  };
  function progressChanged() {
    if (screen === 'home' || screen === 'question' || screen === 'answer') home();
  }
  return { refresh, progressChanged };
}
