import { Extension, Mark } from '@tiptap/core';

const faces = {
  nunito: 'var(--raven-content-font)',
  hand: 'var(--note-hand-font)',
  serif: 'Georgia, "Songti SC", serif',
  sans: 'system-ui, "PingFang SC", sans-serif',
  mono: 'ui-monospace, Menlo, monospace',
};
const levels = ['h2', 'h3'];
const sizeChoices = [12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 48, 56, 64];
const validSize = size => Number.isInteger(size) && size >= 10 && size <= 96;

// Only serialize known font keys and numeric sizes, never arbitrary pasted CSS.
export const TextAppearance = Mark.create({
  name: 'textAppearance',
  addAttributes() {
    return { face: { default: null }, size: { default: null } };
  },
  parseHTML() {
    return [{
      tag: 'span.raven-text',
      getAttrs: element => {
        const face = Object.keys(faces).find(key => element.classList.contains(`face-${key}`));
        const size = parseFloat(element.style.fontSize);
        return { face: face || null, size: validSize(size) ? size : null };
      },
    }];
  },
  renderHTML({ mark }) {
    const { face, size } = mark.attrs;
    const attrs = { class: face ? `raven-text face-${face}` : 'raven-text' };
    if (validSize(size)) attrs.style = `font-size:${size}px`;
    return ['span', attrs, 0];
  },
});

// The document attributes participate in undo/redo. HTML comments carry the
// presets through the existing document sync protocol, even before any H2 exists.
export const HeadingStyles = Extension.create({
  name: 'headingStyles',
  addGlobalAttributes() {
    return [{ types: ['doc'], attributes: { h2: { default: null }, h3: { default: null } } }];
  },
});

const marker = /^<!--raven-(h[23]):((?:nunito|hand|serif|sans|mono):\d{2}:[01]{3})-->/;
export function parseHeadingStyles(html) {
  const styles = {};
  for (const level of levels) {
    const match = marker.exec(html);
    if (!match || match[1] !== level) continue;
    styles[level] = match[2];
    html = html.slice(match[0].length);
  }
  return { html, styles };
}

export function withHeadingStyles(editor) {
  const { attrs } = editor.state.doc;
  return levels.map(level => attrs[level] ? `<!--raven-${level}:${attrs[level]}-->` : '').join('') + editor.getHTML();
}

export function applyHeadingStyles(container, styles) {
  for (const level of levels) {
    const [face, size, flags] = (styles[level] || '').split(':');
    const values = face && validSize(Number(size)) ? {
      face: faces[face], size: `${size}px`, weight: flags[0] === '1' ? '700' : '400',
      style: flags[1] === '1' ? 'italic' : 'normal', line: flags[2] === '1' ? 'underline' : 'none',
    } : {};
    for (const key of ['face', 'size', 'weight', 'style', 'line']) {
      container.style.setProperty(`--${level}-${key}`, values[key] || '');
    }
    container.classList.toggle(`custom-${level}`, Boolean(values.face));
  }
}

// Leave links, highlights and flashcard marks intact.
export function clearHeadingTypography(tr, level, from = 0, to = tr.doc.content.size) {
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name !== 'heading' || `h${node.attrs.level}` !== level) return;
    for (const name of ['textAppearance', 'bold', 'italic', 'underline']) {
      tr.removeMark(pos + 1, pos + node.nodeSize - 1, node.type.schema.marks[name]);
    }
    return false;
  });
}

function sample(editor) {
  const { from } = editor.state.selection;
  const { node } = editor.view.domAtPos(from, 1);
  const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  const css = getComputedStyle(el);
  const first = css.fontFamily.split(',')[0];
  const face = first.includes('Kevin') ? 'hand' : first.includes('Georgia') ? 'serif'
    : /mono|Menlo/i.test(first) ? 'mono' : /system-ui|BlinkMacSystemFont/.test(first) ? 'sans' : 'nunito';
  const size = Math.round(parseFloat(css.fontSize));
  const heading = el.closest('h2,h3');
  const underline = el.closest('u') || (heading && getComputedStyle(heading).textDecorationLine.includes('underline'));
  const flags = [Number(css.fontWeight) >= 600, css.fontStyle === 'italic', Boolean(underline)].map(Number).join('');
  return { face, size, flags };
}

export function setupHeadingTools(editor, setBlock, notify) {
  const format = document.querySelector('[data-editor-format]');
  const font = document.querySelector('#editorFont');
  const size = document.querySelector('#editorSize');
  for (const value of sizeChoices) size.add(new Option(value, value));

  function refresh() {
    const { $from } = editor.state.selection;
    if (!$from.depth) return;
    const level = `h${$from.parent.attrs.level}`;
    format.value = levels.includes(level) ? level : editor.isActive('blockquote') ? 'blockquote' : 'p';
    const style = sample(editor);
    font.value = style.face;
    if (!sizeChoices.includes(style.size) && !size.querySelector(`option[value="${style.size}"]`)) {
      size.add(new Option(style.size, style.size));
    }
    size.value = style.size;
  }
  editor.on('selectionUpdate', refresh);
  editor.on('transaction', ({ transaction }) => {
    if (!transaction.docChanged) return;
    const { attrs } = editor.state.doc;
    if (levels.some(level => transaction.before.attrs[level] !== attrs[level])) {
      applyHeadingStyles(editor.view.dom, attrs);
    }
    refresh();
  });
  refresh();

  function changeText(attrs) {
    if (!editor.isEditable) return refresh();
    editor.chain().focus().setMark('textAppearance', attrs).run();
  }
  font.onchange = () => changeText({ face: font.value });
  size.onchange = () => changeText({ size: Number(size.value) });
  format.onchange = () => {
    const [action, level] = format.value.split('-');
    if (!editor.isEditable) return refresh();
    if (!level) {
      setBlock(action);
      return refresh();
    }
    const { selection, doc, tr } = editor.state;
    let preset = null;
    if (action === 'match') {
      if (selection.empty || !doc.textBetween(selection.from, selection.to).trim()) {
        notify('Select the text whose formatting you want to use.');
        return refresh();
      }
      const { face, size, flags } = sample(editor);
      preset = `${face}:${size}:${flags}`;
    }
    tr.setDocAttribute(level, preset);
    clearHeadingTypography(tr, level);
    editor.view.dispatch(tr);
    editor.commands.focus();
    notify(`${level.toUpperCase()} style ${preset ? 'updated' : 'reset'}.`);
  };
}
