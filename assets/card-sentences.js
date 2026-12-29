import { toolbarIcon } from './toolbar-icons.js';

export function sentenceSpeaker(index) {
  return `<button type="button" class="sentence-speaker" data-act="play-sentence" data-sentence-index="${index}" aria-label="Play sentence ${index + 1}" title="Play sentence ${index + 1}">${toolbarIcon('volume-2')}</button>`;
}

// Keep sentence plain for speech, search and cloze. Never attach a stale
// translation to a different sentence after an edit by an older client.
export function cardSentences(card) {
  return (card?.sentence || '').split(/\r?\n/).map((text, i) => {
    const pair = card?.translations?.[i];
    return { text, zh: pair?.text === text ? pair.zh : '' };
  }).filter(pair => pair.text.trim());
}

export function sentenceEditor(first, speak, language) {
  const host = document.createElement('div');
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'add-sentence';
  add.textContent = '+ Add sentence';
  first.replaceWith(host, add);
  const id = first.id;
  function renumber() {
    [...host.children].forEach((row, index) => {
      const n = index + 1;
      row.querySelector('b').textContent = n + '.';
      const [source, translation] = row.querySelectorAll('textarea');
      source.id = index ? `${id}-${n}` : id;
      source.setAttribute('aria-label', `Sentence ${n}`);
      translation.setAttribute('aria-label', `Translation ${n}`);
      row.querySelector('button').setAttribute('aria-label', `Remove sentence ${n}`);
      const play = row.querySelector('.sentence-speaker');
      play.setAttribute('aria-label', play.title = `Play sentence ${n}`);
      translation.oninput = source.oninput = () => {
        source.required = !!translation.value.trim();
        play.disabled = !source.value.trim();
      };
      translation.oninput();
    });
  }
  function append({ text = '', zh = '' } = {}) {
    const row = document.createElement('div');
    row.className = 'sentence-pair';
    row.innerHTML = `<b aria-hidden="true"></b>
      <textarea rows="1" placeholder="Sentence or example…"></textarea>
      <textarea rows="1" lang="zh" placeholder="Translation…"></textarea>
      <button type="button">×</button>${sentenceSpeaker(host.children.length)}`;
    const [source, translation] = row.querySelectorAll('textarea');
    source.value = text;
    translation.value = zh;
    row.querySelector('.sentence-speaker').onclick = event => speak(source.value.trim(), event.currentTarget, language());
    row.querySelector('button').onclick = () => {
      row.remove();
      if (!host.children.length) append();
      renumber();
    };
    host.append(row);
    return source;
  }
  add.onclick = () => {
    const source = append();
    renumber();
    source.focus();
  };
  return {
    set(pairs) {
      host.replaceChildren();
      if (!pairs.length) append();
      else pairs.forEach(append);
      renumber();
    },
    read() {
      const pairs = [];
      for (const row of host.children) {
        const [source, translation] = row.querySelectorAll('textarea');
        const lines = source.value.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        const zh = translation.value.trim();
        const translations = lines.length === 1 ? [zh] : zh.split(/\r?\n/);
        if (zh && translations.length !== lines.length) {
          translation.setCustomValidity('Match each sentence with one translation line.');
          translation.reportValidity();
          translation.setCustomValidity('');
          return null;
        }
        lines.forEach((text, i) => pairs.push({ text, zh: translations[i]?.trim() || '' }));
      }
      return { sentence: pairs.map(pair => pair.text).join('\n'),
        translations: pairs.some(pair => pair.zh) ? pairs : [] };
    },
  };
}
