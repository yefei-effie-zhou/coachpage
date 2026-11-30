import { foundationRecipe } from './paper-foundations.js';
import { readPaperStyle } from '../shared/paper-style.js';
import { inkViewBox } from './looseleaf/builder.ts';
import { makeRng } from './looseleaf/rng.ts';
import { sheetOutline, outlinePath } from './looseleaf/paper/edges.ts';
import { tiltFor } from './looseleaf/paper/shadows.ts';
import { stamp } from './looseleaf/art/rubber-stamp.ts';
import { clip, tape, pin, staple, binderClip, stickyCurl, bookmark } from './looseleaf/paper/props.ts';

const material = {
  sheet: { edge: 'cut' },
  card: { edge: 'cut' },
  stack: { edge: 'cut', tilt: 1.25 },
  index: { edge: 'cut' },
  book: { edge: 'cut', tilt: .45 },
  scrap: { edge: { right: 'deckle', bottom: 'torn' }, tilt: .8 },
  sticky: { edge: 'cut', tilt: 1.15 },
  ticket: { edge: { left: 'scallop', right: 'scallop' } },
  audio: { edge: 'cut' },
  course: { edge: { top: 'perf' } },
  folder: { edge: 'cut', chamfer: 10 },
};

const resourceMaterials = {
  book: 'book', movie_series: 'ticket', article: 'scrap', audio: 'audio',
  course: 'course', website: 'index', project: 'folder',
};

export function resourcePaper(type, name, description, murmur, metadataCount) {
  const kind = Object.hasOwn(resourceMaterials, type) ? resourceMaterials[type] : 'card';
  const titleLength = [...name].length;
  const descriptionLength = [...description].length;
  const size = titleLength > 62 || descriptionLength > 125 || (murmur && descriptionLength > 65)
    ? 'large'
    : titleLength > 30 || descriptionLength > 60 || (descriptionLength > 25 && metadataCount >= 2)
      ? 'medium'
      : 'small';
  return { kind, size };
}

// A decorative layer keeps the Looseleaf ink renderer separate from native buttons and links.
export function paperFace(kind, escapedSeed, { layers = 1, accessory = '', style = '' } = {}) {
  return `<raven-paper aria-hidden="true" data-stock="${kind}" data-seed="${escapedSeed}" data-layers="${layers}" data-accessory="${accessory}" data-style="${readPaperStyle(style) ? style : ''}"></raven-paper>`;
}

const paperObserver = new ResizeObserver(entries => {
  for (const { target, contentRect } of entries) target.paint(contentRect);
});

class RavenPaper extends HTMLElement {
  connectedCallback() {
    const seed = this.dataset.seed;
    const stock = material[this.dataset.stock] || material.sheet;
    this.style.setProperty('--paper-tilt', `${tiltFor(seed, stock.tilt ?? .6)}deg`);
    paperObserver.observe(this);
  }

  disconnectedCallback() { paperObserver.unobserve(this); }

  paint({ width, height }) {
    const w = Math.round(width), h = Math.round(height);
    if (w < 16 || h < 16 || this.paintSize === `${w}:${h}`) return;
    this.paintSize = `${w}:${h}`;
    const { seed, stock, layers, accessory } = this.dataset;
    const selected = readPaperStyle(this.dataset.style);
    const official = selected && foundationRecipe(selected, seed, w, h);
    const { edge, chamfer } = material[stock] || material.sheet;
    const rng = makeRng(seed);
    const pathFor = (random, edgeSpec, chamferSize) => outlinePath(
      sheetOutline(random, w, h, edgeSpec, { amp: 1.08, chamfer: chamferSize }), 'body'
    );
    const back = Array.from({ length: Number(layers) - 1 }, (_, index) => {
      const layer = Number(layers) - index - 1;
      const path = pathFor(rng.fork(layer), 'cut');
      return `<span class="paper-underleaf" style="--paper-offset:${layer};--leaf-tilt:${tiltFor(seed + layer, 1.5)}deg;clip-path:path('${path}')"></span>`;
    }).join('');
    const face = sheetOutline(rng.fork('face'), w, h, official?.edge || edge, { amp: 1.08, chamfer: selected?.fastener === 'peel' ? 30 : official ? undefined : chamfer });
    const path = outlinePath(face, 'body');
    const fiber = face.fibrous ? `<path class="paper-edge-fibre" d="${outlinePath(face, 'rim')}"/>` : '';
    const fasteners = { clip, pin, staple, 'binder-clip': binderClip };
    const prop = official ? null : accessory === 'clip' ? clip(seed, { height: 46, angle: 13 })
      : accessory ? tape(seed, {
        kind: accessory === 'washi' ? 'washi-gingham' : 'masking',
        color: 'sky', ends: 'torn', length: 66, height: 20,
      }) : null;
    const grain = rng.fork('grain');
    this.style.setProperty('--paper-grain-position', `${grain.int(-239, 0)}px ${grain.int(-239, 0)}px`);
    this.innerHTML = `${back}<span class="paper-grain" style="clip-path:path('${path}')"></span><svg class="paper-edge" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" focusable="false"><path d="${path}"/>${fiber}</svg>${prop ? `<span class="paper-accessory paper-accessory-${accessory}"><svg viewBox="${inkViewBox(prop)}" focusable="false">${prop.svg}</svg></span>` : ''}`;
    if (official) {
      const propMarkup = (kind, result) => `<span class="paper-accessory paper-accessory-${kind}"><svg viewBox="${inkViewBox(result)}" focusable="false">${result.svg}</svg></span>`;
      if (selected.tape !== 'none') {
        const strips = selected.placement === 'both' ? ['corner', 'opposite'] : [selected.placement];
        for (const placement of strips) this.insertAdjacentHTML('beforeend', propMarkup('tape ' + placement, tape(seed + ':tape:' + placement, {
          kind: selected.tape, ends: selected.ends === 'stock' ? undefined : selected.ends,
          color: selected.accent === 'stock' ? undefined : selected.accent,
        })));
      }
      if (fasteners[selected.fastener]) this.insertAdjacentHTML('beforeend', propMarkup(selected.fastener, fasteners[selected.fastener](seed + ':fastener')));
      if (selected.fastener === 'peel') this.insertAdjacentHTML('beforeend', propMarkup('peel', stickyCurl(seed, 30, { color: official.base })));

      if (selected.adornment === 'bookmark') this.insertAdjacentHTML('beforeend', propMarkup('bookmark', bookmark(seed)));
      if (selected.adornment === 'stamp') this.insertAdjacentHTML('beforeend', propMarkup('stamp', stamp('Raven', 'rect', { seed, grain: false })));
      if (selected.adornment === 'sticky-note') this.insertAdjacentHTML('beforeend', `<span class="paper-accessory paper-accessory-note">${paperFace('sticky', 'stationery', { style: 'sticky-yellow' })}</span>`);
      this.style.setProperty('--paper-tilt', `${tiltFor(seed, official.tilt)}deg`);
      this.style.filter = 'none';
      const grain = this.querySelector('.paper-grain');
      Object.assign(grain.style, official.texture);
      grain.style.boxShadow = 'none';
      const shadow = document.createElement('span');
      shadow.className = 'paper-grain';
      shadow.style.background = 'none';
      shadow.style.boxShadow = official.shadow;
      this.insertBefore(shadow, grain);
      if (official.pattern) {
        const pattern = document.createElement('span');
        pattern.className = 'paper-official-pattern';
        Object.assign(pattern.style, official.pattern);
        grain.append(pattern);
      }
      if (official.gum) grain.insertAdjacentHTML('beforeend', '<span class="paper-official-gum"></span>');
      if (official.hand || official.emboss) grain.insertAdjacentHTML('beforeend', `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${official.hand}${official.emboss}</svg>`);
    }

  }
}

customElements.define('raven-paper', RavenPaper);

// Use measured natural heights and keep each subsequent item at or below the
// previous item's top. DOM order stays intact, including after a resize.
export function paperLayout(grid, gap = grid.id === 'collectionDesk' ? 31 : 22) {
  let frame = 0;
  const items = new Set();
  const schedule = () => { if (!frame) frame = requestAnimationFrame(layout); };
  let lastWidth = 0;
  let lastColumns = 0;
  const resize = new ResizeObserver(entries => {
    if (entries.some(entry => {
      if (entry.target !== grid) return true;
      const width = entry.contentRect.width;
      if (width === lastWidth) return false;
      lastWidth = width;
      return true;
    })) schedule();
  });
  resize.observe(grid);
  const observeChildren = () => {
    for (const item of items) if (item.parentElement !== grid) {
      resize.unobserve(item);
      items.delete(item);
    }
    for (const item of grid.children) if (item.hasAttribute('data-paper-size') && !items.has(item)) {
      items.add(item);
      resize.observe(item);
    }
    schedule();
  };
  const children = new MutationObserver(observeChildren);
  children.observe(grid, { childList: true, attributes: true, attributeFilter: ['data-layout'] });
  observeChildren();

  function layout() {
    frame = 0;
    if (!grid.clientWidth || grid.dataset.layout === 'list') return;
    const style = getComputedStyle(grid);
    // Track count comes from the CSS container queries, including the detail pane.
    const columns = Number(style.getPropertyValue('--paper-columns')) || 1;
    if (columns !== lastColumns) {
      for (const item of items) item.style.removeProperty('--paper-column');
      lastColumns = columns;
    }
    const ends = Array(columns).fill(0);
    let previousTop = 0, previousColumn = -1;
    function findShelf(span) {
      let column = 0, top = Infinity;
      for (let offset = 0; offset <= columns - span; offset++) {
        const orderedTop = previousTop + Number(offset <= previousColumn);
        const y = Math.max(orderedTop, ...ends.slice(offset, offset + span));
        if (y < top) { top = y; column = offset; }
      }
      return { column, top };
    }

    // Start with the content's preferred width. A large piece can use two
    // tracks if the third would leave most of a row empty.
    for (const item of [...grid.children].filter(element => items.has(element))) {
      const size = item.dataset.paperSize;
      let span = size === 'large' ? Math.min(columns, columns >= 6 ? 3 : 2)
        : size === 'medium' && columns >= 4 ? 2 : 1;
      let place = findShelf(span);
      if (span === 3) {
        const compact = findShelf(2);
        if (place.top - compact.top >= 75) { place = compact; span = 2; }
      }
      const { column, top } = place;
      const position = `${column + 1} / span ${span}`;
      if (item.style.getPropertyValue('--paper-column') !== position) item.style.setProperty('--paper-column', position);
      const height = item.offsetHeight;
      const row = `${top + 1} / span ${height}`;
      if (item.style.getPropertyValue('--paper-row') !== row) item.style.setProperty('--paper-row', row);
      ends.fill(top + height + gap, column, column + span);
      previousTop = top;
      previousColumn = column;
    }
  }
}
