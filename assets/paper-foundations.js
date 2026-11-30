import { tape } from './looseleaf/paper/props.ts';
import { inkViewBox } from './looseleaf/builder.ts';
import { STOCKS, TOOTH_TILES, STICKY_VEIL, rulesLayer, ruleGeometry } from './looseleaf/paper/stocks.ts';
import { PAPER_TILES } from './looseleaf/textures-paper.generated.ts';
import { Ink } from './looseleaf/builder.ts';
import { sheetShadow, tileOffsets } from './looseleaf/paper/shadows.ts';
import { paperStocks, paperEdges, paperRules, paperShadows, paperTapes, paperFasteners, tapeEnds, tapeAccents, tapePlacements, paperAdornments, readPaperStyle } from '../shared/paper-style.js';

for (const [name, tile] of Object.entries(PAPER_TILES)) {
  document.documentElement.style.setProperty(`--raven-tile-${name}`, `url("${tile.uri}")`);
}

export function foundationRecipe(style, seed, width, height) {
  const { stock, edge, rules, shadow } = style;
  const material = STOCKS[stock];
  const tiles = TOOTH_TILES[material.tooth];
  const names = tiles.map(([name]) => `var(--raven-tile-${name})`);
  const positions = tileOffsets(seed, tiles.map(([, w, h]) => [w, h]));
  const printed = rules === 'sold' ? material.rules : rules;
  const hand = printed === 'ruled-hand' ? handRules(seed, width, height) : '';
  const pattern = rulesLayer(printed)?.style;
  return {
    edge: edge === 'sold' ? material.edge : edge === 'mixed' ? { top: 'torn', bottom: 'deckle' } : edge,
    tilt: printed !== 'none' && printed !== 'graph' && printed !== 'dots' ? material.tilt * .45 : material.tilt,
    base: material.base,
    gum: material.gum,
    emboss: stock === 'napkin' && width > 32 && height > 32 ? napkinEmboss(width, height) : '',
    shadow: shadow === 'none' ? 'none' : sheetShadow(shadow === 'stock' ? material.shadow : shadow),
    texture: {
      backgroundColor: material.color,
      backgroundImage: [...(material.gum ? [`linear-gradient(color-mix(in srgb,${material.color} ${STICKY_VEIL * 100}%,transparent),color-mix(in srgb,${material.color} ${STICKY_VEIL * 100}%,transparent))`] : []),
        ...names, 'linear-gradient(135deg,#fff6,transparent 42%,#2a242009)'].join(','),
      backgroundSize: [...(material.gum ? ['auto'] : []), ...tiles.map(([, w, h]) => `${w}px ${h}px`), 'auto'].join(','),
      backgroundPosition: [ ...(material.gum ? ['0 0'] : []), positions, '0 0'].join(','),
    },
    pattern, hand,
  };
}

function handRules(seed, w, h) {
  const ink = new Ink(`${seed}|rules`);
  const g = ruleGeometry('ruled');
  for (let y = g.first - g.offset; y < h - 4; y += g.pitch) {
    ink.stroke([[-1, y], [w + 1, y]], 'pencil.fine', { simple: true, color: 'rule-blue', alpha: .85, width: .9 });
  }
  ink.stroke([[g.margin, -1], [g.margin, h + 1]], 'pencil.fine', { simple: true, color: 'rule-red', alpha: .9, width: 1.1 });
  return ink.toSvg({ w, h }).svg;
}

const tok = name => `var(--ll-${name})`;
const num = value => Number(value.toFixed(1));
/* Looseleaf paper-ink.ts napkin emboss recipe. */
function napkinEmboss(w, h) {
  const inset = Math.max(8, Math.min(26, Math.min(w, h) * 0.058))
  const rr = Math.max(4, inset * 0.5)
  const rect = (o) => `M${num(inset + rr - o)} ${num(inset - o)}H${num(w - inset - rr - o)}a${num(rr)} ${num(rr)} 0 0 1 ${num(rr)} ${num(rr)}V${num(h - inset - rr - o)}a${num(rr)} ${num(rr)} 0 0 1 ${num(-rr)} ${num(rr)}H${num(inset + rr - o)}a${num(rr)} ${num(rr)} 0 0 1 ${num(-rr)} ${num(-rr)}V${num(inset + rr - o)}a${num(rr)} ${num(rr)} 0 0 1 ${num(rr)} ${num(-rr)}z`
  const groove = (dx, dy, c, op, sw, extra = '') =>
    `<path d="${rect(0)}" transform="translate(${dx} ${dy})" fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" ${extra}/>`
  return (
    groove(0.8, 0.8, tok('ink'), 0.11, 2, 'stroke-dasharray="0 5.6"') +
    groove(-0.7, -0.7, tok('photo'), 0.95, 2, 'stroke-dasharray="0 5.6"') +
    groove(0.6, 0.6, tok('ink'), 0.08, 0.9) +
    groove(-0.5, -0.5, tok('photo'), 0.8, 0.9)
  )
}

const options = (values, selected, labels = {}) => values.map(value =>
  `<option value="${value}"${value === selected ? ' selected' : ''}>${labels[value] || value}</option>`).join('');
const stockLabels = Object.fromEntries(paperStocks.map(id => [id, STOCKS[id].label]));

const parts = { stock: ['', ...paperStocks], edge: paperEdges, rules: paperRules, shadow: paperShadows, tape: paperTapes,
  fastener: paperFasteners, ends: tapeEnds, accent: tapeAccents, placement: tapePlacements, adornment: paperAdornments };
const names = { stock: 'Stock', edge: 'Paper edge', rules: 'Ruling', shadow: 'Shadow', tape: 'Tape',
  fastener: 'Fastener or fold', ends: 'Tape ends', accent: 'Tape color', placement: 'Tape placement', adornment: 'Extra decoration' };
const defaults = ['', 'sold', 'sold', 'stock', 'none', 'none', 'stock', 'stock', 'corner', 'none'];
const quickStocks = ['paper', 'index-card', 'graph', 'kraft', 'sticky-yellow', 'parchment'];
const recentKey = 'raven-paper-recent';
const label = value => value === 'peel' ? 'Peel corner' : value === 'clip' ? 'Paper clip' : value.replaceAll('-', ' ').replace(/^./, c => c.toUpperCase());

class PaperStylePicker extends HTMLElement {
  connectedCallback() {
    if (this.querySelector('select')) return;
    this.saved = readPaperStyle(this.dataset.value) ? this.dataset.value : '';
    this.innerHTML = `<button type="button" class="appearance-entry"><span class="appearance-mini"></span><span><strong>Appearance</strong><small data-appearance-summary></small></span><span class="appearance-edit">Edit appearance ›</span></button>
      <section class="appearance-editor" hidden aria-label="Edit appearance">
        <h3>Edit appearance</h3><div class="appearance-live" data-paper-preview></div>
        <div class="appearance-tabs" role="tablist" aria-label="Appearance options">${['Paper','Tape','Details'].map(tab => `<button type="button" role="tab" data-tab="${tab}">${tab}</button>`).join('')}</div>
        <div class="appearance-choices" role="tabpanel"></div>
        <details class="appearance-advanced"><summary>Advanced Options</summary><div class="paper-picker-fields">${Object.entries(parts).map(([key, values]) =>
          `<label>${names[key]}<select data-part="${key}">${options(values, null, { ...stockLabels, '': 'Automatic' })}</select></label>`).join('')}</div></details>
        <footer class="appearance-actions"><button type="button" class="doc-button doc-ghost" data-reset>Reset to default</button><button type="button" class="doc-button doc-ghost" data-cancel>Cancel</button><button type="button" class="doc-button doc-primary" data-done>Done</button></footer>
      </section>`;
    this.querySelector('.appearance-entry').onclick = () => this.open();
    this.querySelector('[data-reset]').onclick = () => { this.load(''); this.preview(); };
    this.querySelector('[data-done]').onclick = () => this.close(true);
    this.querySelector('[data-cancel]').onclick = () => this.close(false);
    this.addEventListener('input', event => {
      if (event.target.matches('[data-part]')) event.stopPropagation();
    });
    this.addEventListener('change', event => {
      if (!event.target.matches('[data-part]')) return;
      event.stopPropagation();
      if (event.target.dataset.part !== 'stock' && !this.field('stock').value) this.field('stock').value = this.defaultStyle();
      this.preview();
    });
    this.querySelector('.appearance-tabs').onclick = event => {
      if (event.target.dataset.tab) this.selectTab(event.target.dataset.tab);
    };
    this.querySelector('.appearance-tabs').onkeydown = event => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      const tabs = [...this.querySelectorAll('[data-tab]')];
      const index = tabs.indexOf(event.target);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
      this.selectTab(tabs[next].dataset.tab);
      tabs[next].focus();
    };
    this.querySelector('.appearance-choices').onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-browse')) {
        this.browse = !this.browse;
        this.renderChoices();
        this.querySelector('[data-browse]').focus();
      } else {
        if (button.dataset.recent) this.load(button.dataset.recent);
        else {
          if (!this.field('stock').value && button.dataset.choice !== 'stock') this.field('stock').value = this.defaultStyle();
          this.field(button.dataset.choice).value = button.dataset.option;
        }
        this.preview();
      }
    };
    this.load(this.saved);
    this.preview();
  }

  field(key) { return this.querySelector(`[data-part="${key}"]`); }
  defaultStyle() { return this.defaultStock?.() || 'paper'; }
  get value() { return this.saved || ''; }
  get draft() {
    const fields = Object.keys(parts).map(key => this.field(key).value);
    return fields[0] ? (fields.slice(6).join('/') === 'stock/stock/corner/none' ? fields.slice(0, 6) : fields).join('/') : '';
  }
  load(value) {
    const style = readPaperStyle(value);
    Object.keys(parts).forEach((key, index) => { this.field(key).value = style?.[key] ?? defaults[index]; });
  }
  recent() {
    try {
      const items = JSON.parse(localStorage.getItem(recentKey) || '[]');
      return Array.isArray(items) ? items.filter(readPaperStyle).slice(0, 4) : [];
    } catch { return []; }
  }
  open() {
    this.load(this.value);
    this.dataset.editing = '';
    this.querySelector('.appearance-entry').hidden = true;
    this.querySelector('.appearance-editor').hidden = false;
    this.querySelector('.appearance-advanced').open = false;
    this.browse = false;
    this.selectTab('Paper');
    this.dispatchEvent(new Event('appearanceopen'));
    this.preview();
    this.querySelector('[data-tab="Paper"]').focus();
    const formBody = this.closest('.resource-form-body');
    if (formBody) formBody.scrollTop = 0;
  }
  close(accept) {
    if (!this.hasAttribute('data-editing')) return false;
    const changed = accept && this.saved !== this.draft;
    if (changed) {
      this.saved = this.draft;
      if (this.saved) {
        try { localStorage.setItem(recentKey, JSON.stringify([this.saved, ...this.recent().filter(item => item !== this.saved)].slice(0, 4))); } catch {}
      }
    }
    delete this.dataset.editing;
    this.querySelector('.appearance-editor').hidden = true;
    this.querySelector('.appearance-entry').hidden = false;
    this.load(this.value);
    this.preview();
    this.querySelector('.appearance-entry').focus();
    if (changed) this.dispatchEvent(new Event('change', { bubbles: true }));
    this.dispatchEvent(new CustomEvent('appearanceclose', { detail: { accept } }));
    return true;
  }
  reset() {
    this.close(false);
    this.saved = '';
    this.load('');
    this.preview();
  }
  preview() {
    const selected = this.hasAttribute('data-editing') ? this.draft : this.value;
    const style = readPaperStyle(selected);
    const stock = style?.stock || this.defaultStyle();
    const decorations = [style?.tape, style?.fastener, style?.adornment].filter(value => value && value !== 'none');
    this.querySelector('[data-appearance-summary]').textContent = `${stockLabels[stock]} · ${decorations.map(label).join(', ') || (style ? 'No decoration' : this.defaultDecoration?.() || 'Default details')}`;
    this.querySelector('.appearance-mini').innerHTML = this.renderCard?.(selected, true) || this.swatch(selected || stock, 'mini');
    this.querySelector('[data-paper-preview]').innerHTML = this.renderCard?.(selected, false) || `<div class="paper-swatch">${this.swatch(selected || stock, 'preview')}${stockLabels[stock]}</div>`;
    for (const button of this.querySelectorAll('[data-choice]')) button.setAttribute('aria-pressed', String(this.field(button.dataset.choice).value === button.dataset.option));
  }
  selectTab(tab) {
    this.tab = tab;
    for (const button of this.querySelectorAll('[data-tab]')) {
      const active = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    this.querySelector('[role="tabpanel"]').setAttribute('aria-label', tab);
    this.renderChoices();
  }
  swatch(style, seed) {
    return `<raven-paper aria-hidden="true" data-stock="sheet" data-style="${style}" data-seed="${seed}" data-layers="1"></raven-paper>`;
  }
  renderChoices() {
    const button = (key, value, art = '', text = label(value)) =>
      `<button type="button" class="appearance-choice" data-choice="${key}" data-option="${value}" aria-pressed="${this.field(key).value === value}">${art}<span>${text}</span></button>`;
    const group = (title, buttons) => `<fieldset><legend>${title}</legend><div class="appearance-grid">${buttons}</div></fieldset>`;
    let content;
    if (this.tab === 'Paper') {
      const recent = this.recent();
      const current = this.field('stock').value;
      const visibleStocks = current ? [...new Set([current, ...quickStocks])] : quickStocks;
      const cards = ids => ids.map(id => button('stock', id, `<span class="appearance-swatch">${this.swatch(id, 'stock-' + id)}</span>`, stockLabels[id])).join('');
      content = `<button type="button" class="doc-button doc-ghost" data-browse aria-expanded="${this.browse}">${this.browse ? 'Show fewer papers' : 'Browse All'}</button>` +
        (this.browse ? group('Sheets and cards', cards(paperStocks.filter(id => !id.startsWith('sticky-')))) + group('Sticky notes', cards(paperStocks.filter(id => id.startsWith('sticky-'))))
          : group('Paper', cards(visibleStocks)) + (recent.length ? group('Recently used', recent.map(value =>
            `<button type="button" class="appearance-choice" data-recent="${value}"><span class="appearance-swatch">${this.swatch(value, 'recent-' + value)}</span>${stockLabels[readPaperStyle(value).stock]}</button>`).join('')) : ''));
    } else if (this.tab === 'Tape') {
      content = group('Tape', paperTapes.map(kind => {
        const result = kind === 'none' ? null : tape('sample-' + kind, { kind, length: 64, height: 18 });
        return button('tape', kind, `<span class="appearance-sample">${result ? `<svg aria-hidden="true" viewBox="${inkViewBox(result)}">${result.svg}</svg>` : '—'}</span>`);
      }).join('')) +
        group('Color', tapeAccents.map(color => button('accent', color, `<i class="appearance-dot" style="--swatch:var(--ll-${color},var(--ll-paper))"></i>`)).join('')) +
        group('Placement', tapePlacements.map((place, index) => button('placement', place, `<span aria-hidden="true">${['◩','▣','◈'][index]}</span>`)).join(''));
    } else {
      const icons = { none: '—', clip: '📎', pin: '📌', staple: '⌇', 'binder-clip': '◼', peel: '◪', bookmark: '▾', 'sticky-note': '▧', stamp: '▣' };
      content = group('Fastener or fold', paperFasteners.map(value => button('fastener', value, `<span aria-hidden="true">${icons[value]}</span>`)).join('')) +
        group('Decoration', paperAdornments.map(value => button('adornment', value, `<span aria-hidden="true">${icons[value]}</span>`)).join('')) +
        group('Paper edge', paperEdges.map(value => button('edge', value, `<span class="appearance-swatch">${this.swatch('paper/' + value, 'edge-' + value)}</span>`)).join(''));
    }
    this.querySelector('.appearance-choices').innerHTML = content;
  }
}

customElements.define('paper-style-picker', PaperStylePicker);

// Keep the host's layout, color and focus behavior while applying the stock's actual tooth.
export function applyPaperStock(host, stock) {
  const recipe = foundationRecipe({ stock, edge: 'sold', rules: 'sold', shadow: 'stock' }, host.id || stock, 0, 0);
  const { backgroundImage, backgroundSize, backgroundPosition } = recipe.texture;
  Object.assign(host.style, { backgroundImage, backgroundSize, backgroundPosition });
}
