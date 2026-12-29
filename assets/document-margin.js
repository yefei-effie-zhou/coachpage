import './document-margin.css';

export function createDocumentMargin({ applyPaperStock }) {
  const rail = document.querySelector('#documentMargin');
  const contents = rail.querySelector('#marginContents');
  const tools = rail.querySelector('#marginTools');
  const notes = rail.querySelector('#marginNotes');
  const analyzer = rail.querySelector('#japaneseAnalyzer');
  const assistant = rail.querySelector('#languageAssistant');
  const toggle = rail.querySelector('#marginToggle');
  const compact = matchMedia('(max-width: 1080px)');
  let entries = [], frame = 0;

  // Use rendered coordinates rather than line counts: wrapping, font zoom,
  // media and inline Japanese readings can all change the anchor's position.
  function position() {
    frame = 0;
    if (compact.matches || rail.hidden || !entries.length) {
      contents.style.minHeight = '';
      return;
    }
    const box = contents.getBoundingClientRect();
    if (!box.width) return;
    const scale = box.width / contents.offsetWidth;
    const toolBox = tools.getBoundingClientRect();
    const gap = 12;
    const sizes = entries.map(({ anchor, note }) => ({
      line: anchor?.getClientRects()[0]?.top,
      height: note.getBoundingClientRect().height / scale,
    }));
    let natural = toolBox.height ? toolBox.height / scale + gap : 0;
    let next = natural;
    const floor = toolBox.height ? (toolBox.bottom - box.top) / scale + gap : 0;
    sizes.forEach(({ line, height }, i) => {
      const note = entries[i].note;
      const target = line == null ? 0 : (line - box.top) / scale - 13;
      const top = Math.max(target, natural);
      natural = top + height + gap;
      // Passed notes scroll away behind the sticky tools. Keep the document
      // height independent of scrolling, even for a cluster of adjacent marks.
      const passed = top < floor && box.top + top * scale < 0;
      const y = Math.max(top, next, passed ? 0 : floor);
      note.style.top = `${y}px`;
      note.style.visibility = passed ? 'hidden' : '';
      next = y + height + gap;
    });
    contents.style.minHeight = `${Math.ceil(natural)}px`;
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(position);
  }
  const observer = new ResizeObserver(schedule);
  for (const el of [tools, document.querySelector('#workspace'), document.querySelector('#archiveReader'),
    document.querySelector('#editorMount')]) observer.observe(el);
  window.addEventListener('scroll', () => {
    if (entries.length && !compact.matches && !tools.hidden) schedule();
  }, { passive: true });
  window.addEventListener('resize', schedule);
  document.fonts.addEventListener('loadingdone', schedule);
  toggle.onclick = () => toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
  rail.addEventListener('keydown', event => {
    if (event.key === 'Escape' && compact.matches) {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    }
  });

  function updateVisibility() {
    const editing = document.body.dataset.activeView === 'editor' &&
      !document.querySelector('#editor').matches('.reading-mode, .is-blank');
    const japanese = editing && !analyzer.hidden;
    tools.hidden = !japanese && assistant.hidden;
    rail.hidden = tools.hidden && !entries.length;
    toggle.textContent = !assistant.hidden ? 'Explain' : japanese ? 'Analyzer' : 'Annotations';
    if (rail.hidden) toggle.setAttribute('aria-expanded', 'false');
    schedule();
  }
  const changes = new MutationObserver(updateVisibility);
  changes.observe(analyzer, { attributeFilter: ['hidden'] });
  changes.observe(assistant, { attributeFilter: ['hidden'] });
  changes.observe(document.querySelector('#editor'), { attributeFilter: ['class'] });

  function refresh(source, annotations) {
    const byId = new Map(annotations.map(item => [String(item.id), item]));
    const previous = new Map(entries.map(entry => [entry.id, entry]));
    const ordered = [];
    function add(id, anchor) {
      const item = byId.get(id);
      if (!item) return;
      byId.delete(id);
      const text = anchor?.textContent.trim() || item.text;
      const signature = JSON.stringify([text, item.text, item.meaning, item.note]);
      const old = previous.get(id);
      if (old?.signature === signature) {
        old.anchor = anchor;
        ordered.push(old);
        return;
      }
      const note = document.createElement('section');
      note.className = 'margin-note desk-paper';
      note.setAttribute('data-user-content', '');
      applyPaperStock(note, 'paper');
      const title = document.createElement('strong');
      title.textContent = text;
      note.append(title);
      if (item.text && item.text !== text) {
        const lemma = document.createElement('span');
        lemma.textContent = item.text;
        note.append(lemma);
      }
      if (item.meaning) {
        const meaning = document.createElement('p');
        meaning.textContent = item.meaning;
        note.append(meaning);
      }
      if (item.note) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = 'Note';
        const body = document.createElement('p');
        body.textContent = item.note;
        details.append(summary, body);
        note.append(details);
      }
      observer.observe(note);
      ordered.push({ id, anchor, note, signature });
    }
    source?.querySelectorAll('[data-item], [data-context-card-id]').forEach(anchor =>
      add(anchor.dataset.item ?? anchor.dataset.contextCardId, anchor));
    // Legacy archives may have annotation snapshots without a surviving mark.
    for (const id of byId.keys()) add(id, null);
    const keep = new Set(ordered.map(entry => entry.note));
    for (const { note } of entries) if (!keep.has(note)) {
      observer.unobserve(note);
      note.remove();
    }
    ordered.forEach(({ note }, i) => {
      if (notes.children[i] !== note) notes.insertBefore(note, notes.children[i] || null);
    });
    entries = ordered;
    updateVisibility();
  }

  function focusAnnotation(id) {
    const entry = entries.find(entry => entry.id === String(id));
    if (!entry) return;
    if (compact.matches) toggle.setAttribute('aria-expanded', 'true');
    const { note } = entry;
    note.tabIndex = -1;
    note.focus({ preventScroll: true });
    note.scrollIntoView({ block: 'nearest' });
  }
  return { refresh, focusAnnotation };
}
