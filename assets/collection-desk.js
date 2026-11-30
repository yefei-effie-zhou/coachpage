export const coverColors = ['sage', 'clay', 'oat', 'blue', 'lilac', 'rose'];

export function collectionStacks(mode, resources, decks, tags, labels) {
  const stacks = new Map();
  const add = (key, kind, title, icon, cover, paper_style) => {
    if (!stacks.has(key)) stacks.set(key, { key, kind, title, icon, cover, paper_style, items: [] });
    return stacks.get(key);
  };
  if (mode === 'decks') {
    for (const deck of decks) add('deck:' + deck.id, 'deck', deck.name, deck.emoji || '📚', deck.cover_color, deck.paper_style);
    add('unsorted', 'deck', 'Unsorted', '📄', 'oat');
  } else if (mode === 'none') add('all', 'all', 'All resources', '📄', 'oat');

  for (const item of resources) {
    if (mode === 'decks') {
      const memberships = (item.deck_ids || []).map(id => stacks.get('deck:' + id)).filter(Boolean);
      for (const stack of memberships.length ? memberships : [stacks.get('unsorted')]) stack.items.push(item);
    } else if (mode === 'language') {
      const id = item.language_id || item.legacy_language || '';
      add('language:' + id, 'language', id ? labels.language(item) : 'Unspecified language', '🌐').items.push(item);
    } else if (mode === 'tag') {
      const memberships = (item.tag_ids || []).length ? [...new Set(item.tag_ids)] : [''];
      for (const id of memberships) {
        const tag = tags.find(entry => entry.id === id);
        add('tag:' + id, 'tag', tag?.name || id || 'Untagged', tag?.emoji || '🏷️').items.push(item);
      }
    } else stacks.get('all').items.push(item);
  }
  return [...stacks.values()];
}

function normalize(text) {
  return String(text ?? '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
}

function distance(left, right) {
  let prior = Array.from({ length: right.length + 1 }, (_, index) => index);
  let previous = prior;
  for (let i = 1; i <= left.length; i++) {
    const row = [i];
    for (let j = 1; j <= right.length; j++) {
      row[j] = Math.min(prior[j] + 1, row[j - 1] + 1, prior[j - 1] + Number(left[i - 1] !== right[j - 1]));
      if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
        row[j] = Math.min(row[j], previous[j - 2] + 1);
      }
    }
    previous = prior;
    prior = row;
  }
  return prior[right.length];
}

const terms = text => normalize(text).match(/[\p{L}\p{N}]+/gu) || [];

export function collectionSearchIndex(resources, decks, labels) {
  const entries = [
    ...decks.map(deck => ({ kind: 'Decks', id: deck.id, title: deck.name, detail: deck.description || '', fields: [deck.name, deck.description] })),
    ...resources.flatMap(item => {
      const context = [item.name, labels.language(item), labels.tags(item), labels.decks(item)].flat();
      return [
        { kind: 'Resources', id: item.id, title: item.name, detail: item.description || context[1], fields: [...context, item.description] },
        ...(item.murmurs || []).map(note => ({ kind: 'Murmurs', id: item.id, murmur: note.id, title: item.name, detail: note.text, fields: [note.text, ...context] })),
      ];
    }),
  ];
  return entries.map(entry => {
    const text = normalize(entry.fields.join(' '));
    return { ...entry, text, words: [...new Set(terms(text))] };
  });
}

export function searchCollection(index, query, limit = 8) {
  const tokens = terms(query).slice(0, 10);
  if (!tokens.length) return [];
  const entries = index.flatMap(entry => {
    let score = 0;
    const matches = [];
    for (const token of tokens) {
      if (normalize(entry.title).includes(token)) { score += 8; matches.push(token); }
      else if (entry.text.includes(token)) { score += 5; matches.push(token); }
      else {
        const threshold = token.length >= 7 ? 2 : token.length >= 3 ? 1 : 0;
        const word = threshold && entry.words.find(word => Math.abs(word.length - token.length) <= threshold && distance(token, word) <= threshold);
        if (!word) return [];
        score += 2;
        matches.push(word);
      }
    }
    const matchingField = [entry.detail, ...entry.fields.slice(1)].find(field =>
      field && matches.some(match => normalize(field).includes(match)));
    return [{ ...entry, detail: matchingField || entry.detail, score, matches }];
  }).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return ['Decks', 'Resources', 'Murmurs'].flatMap(kind => entries.filter(entry => entry.kind === kind).slice(0, limit));
}

export function highlightCollectionText(value, matches, escape) {
  const text = String(value ?? '');
  const ranges = [];
  const positions = [];
  let cursor = 0;
  for (const character of text) {
    for (let i = 0; i < normalize(character).length; i++) positions.push([cursor, cursor + character.length]);
    cursor += character.length;
  }
  const normalized = normalize(text);
  for (const word of new Set(matches.filter(Boolean))) {
    let start = normalized.indexOf(word);
    while (start >= 0) {
      const first = positions[start], last = positions[start + word.length - 1];
      if (first && last) ranges.push([first[0], last[1]]);
      start = normalized.indexOf(word, start + word.length);
    }
  }
  cursor = 0;
  let result = '';
  for (const [start, end] of ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1])) {
    if (end <= cursor) continue;
    result += escape(text.slice(cursor, Math.max(start, cursor))) + '<mark>' + escape(text.slice(Math.max(start, cursor), end)) + '</mark>';
    cursor = end;
  }
  return result + escape(text.slice(cursor));
}
