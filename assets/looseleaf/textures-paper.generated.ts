/* Looseleaf baked texture tiles, unpacked as PNGs. */
export const PAPER_TILES = {
  relief: { uri: new URL('./textures/relief.png', import.meta.url).href, cssWidth: 192, cssHeight: 192 },
  slip: { uri: new URL('./textures/slip.png', import.meta.url).href, cssWidth: 128, cssHeight: 128 },
  fibre: { uri: new URL('./textures/fibre.png', import.meta.url).href, cssWidth: 240, cssHeight: 240 },
  cloud: { uri: new URL('./textures/cloud.png', import.meta.url).href, cssWidth: 720, cssHeight: 720 },
  mottle: { uri: new URL('./textures/mottle.png', import.meta.url).href, cssWidth: 720, cssHeight: 720 },
  linen: { uri: new URL('./textures/linen.png', import.meta.url).href, cssWidth: 160, cssHeight: 160 },
  kraft: { uri: new URL('./textures/kraft.png', import.meta.url).href, cssWidth: 192, cssHeight: 96 },
} as const
export type PaperTileName = keyof typeof PAPER_TILES
