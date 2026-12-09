/** Official GitHub brand palette (brand.github.com/foundations/color). Do not invent new colours. */

export const gray = {
  1: '#F2F5F3',
  2: '#E4EBE6',
  3: '#B6BFB8',
  4: '#909692',
  5: '#232925',
  6: '#101411',
} as const

export const green = {
  1: '#BFFFD1',
  2: '#8CF2A6',
  3: '#5FED83',
  4: '#0FBF3E', // GitHub Green
  5: '#08872B',
  6: '#0A241B',
} as const

export const githubGreen = green[4]

/** Fixed App'd campaign colours for the Unwrapped share-card canvas and metric blocks. */
export const appd = {
  canvasDark: '#0f1511',
  canvasLight: '#f2f5f3',
  dividerDark: '#353d37',
  dividerLight: '#b6bfb8',
  panelDark: '#191f1b',
  panelLight: '#e4ebe6',
  pink: '#ff4ac0',
  blue: '#3094ff',
  indigo: '#6a7df0',
  green: '#23ea57',
  greenLight: '#0fbf3e',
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
