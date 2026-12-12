/**
 * GitHub Flashback palette. This is an independent, unofficial project: the emerald is deliberately a little off
 * GitHub's green (hue ~150 instead of ~136). Every canvas colour comes from this file; do not invent new ones.
 */

export const gray = {
  1: '#F2F5F3',
  2: '#E4EBE6',
  3: '#B6BFB8',
  4: '#909692',
  5: '#232925',
  6: '#101411',
} as const

export const green = {
  1: '#BFFFE0',
  2: '#8CF2BE',
  3: '#5FEDA4',
  4: '#0FBF67', // Flashback emerald
  5: '#088749',
  6: '#0A2421',
} as const

export const brandGreen = green[4]

/**
 * Flashback accents: tape, film, and sunset colours for share artwork, the video, and the decorative site layer.
 * Neon values suit large display text, borders, and chart marks on near-black; body text stays near-white.
 * The `deep*` variants are for the cream Polaroid theme, where the neon values would not be legible.
 */
export const flashback = {
  night: '#0E1112',
  base: '#101017',
  mint: '#62EFB0',
  pink: '#FF6EB0',
  magenta: '#FF3FA4',
  cyan: '#2FE3E8',
  orange: '#FF7A3D',
  yellow: '#FFD24A',
  sepia: '#B98B5E',
  cream: '#F6EEDC',
  ink: '#1A1512',
  inkMuted: '#5A4E43',
  deepGreen: '#087A45',
  deepMagenta: '#B8146E',
  deepCyan: '#0B6F7A',
  deepOrange: '#B5471A',
  deepYellow: '#8A6500',
  gold: '#FFDC74',
  paper: '#FFF9EB',
  violet: '#966EFF',
  lilac: '#D5AEFF',
  coral: '#FF956B',
  sky: '#70C4FF',
  /** Sunset theme stops: dusk sky to ember. */
  dusk: '#1A1020',
  plum: '#3B1636',
  ember: '#7A2E2A',
} as const

/** The illustrated drive: deep ink under the data, with brighter inks confined to the horizon. */
export const drive = {
  ink: '#100C21',
  midnight: '#1A1034',
  grape: '#361552',
  plum: '#591C69',
  mauve: '#922A78',
  sunset: '#E93C76',
  peach: '#FFAE69',
  haze: '#F6D5F3',
  asphalt: '#211735',
  glass: '#42327E',
  chrome: '#B0AECE',
  rear: '#A42065',
  teal: '#117186',
  tail: '#FF484F',
  grid: '#753680',
  shadow: '#09071A',
} as const

export const sunsetInks = [flashback.gold, flashback.coral, flashback.pink, flashback.cyan, flashback.lilac, flashback.mint, flashback.sky, flashback.cream]
export const twilightInks = [flashback.lilac, flashback.cyan, flashback.pink, flashback.gold, flashback.sky, flashback.coral, flashback.mint, flashback.cream]

/** The look of each report kind: one tape colourway per kind (Pearl is reserved for AI usage). */
export const kindColorways = {
  profile: { from: flashback.gold, to: flashback.pink },
  compare: { from: flashback.pink, to: flashback.cyan },
  repo: { from: flashback.orange, to: flashback.yellow },
  ai: { from: '#C898FD', to: '#B3C1FD' },
} as const

/** Fixed campaign colours for the share-card canvas and metric blocks (identifier kept for compatibility). */
export const appd = {
  canvasDark: '#0f1512',
  canvasLight: '#f2f5f4',
  dividerDark: '#353d37',
  dividerLight: '#b6bfb8',
  panelDark: '#191f1c',
  panelLight: '#e4ebe8',
  pink: '#ff4ac0',
  blue: '#3094ff',
  indigo: '#6a7df0',
  green: '#23ea85',
  greenLight: '#0fbf67',
  orange: '#fe4c25',
  purple: '#b870ff',
  ink: '#000000',
  mutedDark: '#a4aea6',
  mutedLight: '#58635b',
} as const

/** Wider spectrum, ordered light -> dark within each family. */
export const spectrum = {
  blue: ['#8DD6FF', '#5FB9FF', '#3094FF', '#1A61FE', '#0527FC', '#0040A7', '#002F7A'],
  indigo: ['#B3C1FD', '#6B7BEF', '#4956E5', '#583AF7'],
  purple: ['#DBBFFD', '#C898FD', '#B870FF', '#8534F3'],
  pink: ['#FFE2F3', '#FF80D2', '#F73678'],
  red: ['#FFABA8', '#FA4549'],
  orange: ['#DA7210', '#B85B06'],
  yellow: ['#C7A60B'],
} as const

/** Primary accent per `AccentKey` (src/stats/types.ts). `soft` suits dark backgrounds, `deep` light ones. */
export const accents = {
  green: { main: green[4], soft: green[3], deep: green[5] },
  blue: { main: '#3094FF', soft: '#8DD6FF', deep: '#1A61FE' },
  indigo: { main: '#6B7BEF', soft: '#B3C1FD', deep: '#583AF7' },
  purple: { main: '#B870FF', soft: '#DBBFFD', deep: '#8534F3' },
  pink: { main: '#FF80D2', soft: '#FFE2F3', deep: '#F73678' },
  orange: { main: '#DA7210', soft: '#FFB86B', deep: '#B85B06' },
  yellow: { main: '#C7A60B', soft: '#F2D95C', deep: '#8A7207' },
  red: { main: '#FA4549', soft: '#FFABA8', deep: '#C0262A' },
} as const

export type AccentName = keyof typeof accents

/** Mona's pearl variant is reserved for AI / Agents / Copilot themes. */
export const pearl = {
  base: '#0B1020',
  glowA: '#B3C1FD',
  glowB: '#DBBFFD',
  glowC: '#8DD6FF',
  glowD: '#FFE2F3',
} as const

/** The lit eyes drawn on the Copilot 3D head (render/copilotHead.ts): a top-to-bottom gradient with dark scan lines. */
export const copilotEyes = {
  top: '#B4F0FF',
  bottom: '#6FC4FF',
  glow: '#6FC8FF',
  scan: '#081E78',
} as const
