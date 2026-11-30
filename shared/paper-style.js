export const paperStocks = ['paper', 'card', 'slip', 'index-card', 'graph', 'dot-grid', 'check', 'ledger', 'pad', 'kraft', 'napkin', 'sticky-yellow', 'sticky-green', 'sticky-orange', 'sticky-pink', 'sticky-blue', 'photo', 'parchment', 'receipt'];
export const paperEdges = ['sold', 'cut', 'torn', 'deckle', 'crimp', 'zig', 'perf', 'scallop', 'mixed'];
export const paperRules = ['sold', 'none', 'ruled', 'ruled-hand', 'index', 'graph', 'dots', 'ledger', 'pad', 'window'];
export const paperShadows = ['stock', 'none', 'hair', 'loose', 'lift', 'slip', 'card', 'pad', 'check', 'paper', 'sticky'];

export const paperTapes = ['none', 'masking', 'washi-dots', 'washi-stripes', 'washi-zigzag', 'washi-gingham', 'kraft', 'clear'];
export const paperFasteners = ['none', 'clip', 'pin', 'staple', 'binder-clip', 'peel'];

export const tapeEnds = ['stock', 'saw', 'torn', 'straight', 'scissor'];
export const tapeAccents = ['stock', 'tomato', 'tangerine', 'lemon', 'grass', 'teal', 'sky', 'grape', 'bubblegum'];
export const paperAdornments = ['none', 'bookmark', 'sticky-note', 'stamp'];
export const tapePlacements = ['corner', 'top', 'both'];

export function readPaperStyle(value) {
  if (typeof value !== 'string') return null;
  const [stock, edge = 'sold', rules = 'sold', shadow = 'stock', tape = 'none', fastener = 'none', ends = 'stock', accent = 'stock', placement = 'corner', adornment = 'none', ...rest] = value.split('/');
  return !rest.length && paperStocks.includes(stock) && paperEdges.includes(edge) &&
    paperRules.includes(rules) && paperShadows.includes(shadow) && paperTapes.includes(tape) && paperFasteners.includes(fastener) &&
    tapeEnds.includes(ends) && tapeAccents.includes(accent) && tapePlacements.includes(placement) && paperAdornments.includes(adornment)
    ? { stock, edge, rules, shadow, tape, fastener, ends, accent, placement, adornment } : null;
}
