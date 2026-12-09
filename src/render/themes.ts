/**
 * Visual themes for image cards and video frames. A theme is plain data so the same renderer
 * draws every look. Colours come only from src/brand/colors.ts.
 */
import { accents, gray, green, pearl, spectrum } from '../brand/colors.ts'
import type { AccentKey } from '../stats/types.ts'

export type ThemeId = 'dark' | 'light' | 'spectrum' | 'mona-purple' | 'high-contrast' | 'pearl'

export interface Theme {
  id: ThemeId
  label: string
  /** true when the background is dark (decides white vs black Invertocat). */
  dark: boolean
  bg: string
  /** Optional radial glow blobs drawn over bg: [x 0..1, y 0..1, radius as fraction of the short side, colour]. */
  glows: { x: number; y: number; r: number; color: string; alpha: number }[]
  /** Background gradient stops (top-left -> bottom-right). When present, overrides flat `bg`. */
  gradient: { stops: [number, string][]; angleDeg: number } | null
  text: string
  textMuted: string
  card: string
  cardBorder: string
  /** Primary highlight (numbers, bars). */
  accent: string
  accentSoft: string
  /** 5-step heatmap ramp, level 0..4. */
  heat: [string, string, string, string, string]
  /** Categorical palette for charts. */
  chart: string[]
  /** Which Invertocat to draw. */
  logo: 'white' | 'black' | 'green'
}

const chartDark = [
  green[3],
  spectrum.blue[1],
  spectrum.purple[2],
  spectrum.pink[1],
  spectrum.yellow[0],
  spectrum.orange[0],
  spectrum.indigo[1],
]
const chartLight = [
  green[5],
  spectrum.blue[3],
  spectrum.purple[3],
  spectrum.pink[2],
  spectrum.orange[1],
  spectrum.indigo[2],
  spectrum.red[1],
]

export const themes: Record<ThemeId, Theme> = {
  dark: {
    id: 'dark',
    label: 'Dark',
    dark: true,
    bg: gray[6],
    glows: [
      { x: 0.85, y: 0.1, r: 0.7, color: green[4], alpha: 0.22 },
      { x: 0.05, y: 0.95, r: 0.6, color: green[6], alpha: 0.9 },
    ],
    gradient: null,
    text: gray[1],
    textMuted: gray[3],
    card: gray[5],
    cardBorder: '#2f3631',
    accent: green[4],
    accentSoft: green[3],
    heat: ['#1b221d', green[5], green[4], green[3], green[2]],
    chart: chartDark,
    logo: 'white',
  },
  light: {
    id: 'light',
    label: 'Light',
    dark: false,
    bg: gray[1],
    glows: [{ x: 0.9, y: 0.05, r: 0.6, color: green[2], alpha: 0.45 }],
    gradient: null,
    text: gray[6],
    textMuted: '#5b625d',
    card: '#FFFFFF',
    cardBorder: gray[2],
    accent: green[5],
    accentSoft: green[5],
    heat: [gray[2], green[2], green[3], green[4], green[5]],
    chart: chartLight,
    logo: 'black',
  },
  spectrum: {
    id: 'spectrum',
    label: 'Spectrum',
    dark: true,
    bg: gray[6],
    glows: [
      { x: 0.1, y: 0.1, r: 0.7, color: spectrum.purple[3], alpha: 0.55 },
      { x: 0.95, y: 0.35, r: 0.65, color: spectrum.blue[2], alpha: 0.5 },
      { x: 0.5, y: 1.0, r: 0.7, color: spectrum.pink[2], alpha: 0.45 },
    ],
    gradient: null,
    text: '#FFFFFF',
    textMuted: spectrum.purple[0],
    card: 'rgba(16,20,17,0.55)',
    cardBorder: 'rgba(255,255,255,0.18)',
    accent: spectrum.pink[1],
    accentSoft: spectrum.purple[0],
    heat: ['rgba(255,255,255,0.08)', spectrum.indigo[0], spectrum.blue[1], spectrum.purple[2], spectrum.pink[1]],
    chart: chartDark,
    logo: 'white',
  },
  'mona-purple': {
    id: 'mona-purple',
    label: 'Mona Purple',
    dark: true,
    bg: '#1c0f3a',
    glows: [
      { x: 0.8, y: 0.15, r: 0.75, color: spectrum.purple[3], alpha: 0.7 },
      { x: 0.1, y: 0.9, r: 0.7, color: spectrum.indigo[3], alpha: 0.6 },
    ],
    gradient: null,
    text: '#FFFFFF',
    textMuted: spectrum.purple[0],
    card: 'rgba(255,255,255,0.08)',
    cardBorder: 'rgba(255,255,255,0.2)',
    accent: spectrum.purple[1],
    accentSoft: spectrum.purple[0],
    heat: ['rgba(255,255,255,0.08)', '#4a2c8c', spectrum.purple[3], spectrum.purple[2], spectrum.purple[1]],
    chart: chartDark,
    logo: 'white',
  },
  'high-contrast': {
    id: 'high-contrast',
    label: 'High contrast',
    dark: true,
    bg: '#000000',
    glows: [],
    gradient: null,
    text: '#FFFFFF',
    textMuted: gray[2],
    card: '#0a0a0a',
    cardBorder: '#FFFFFF',
    accent: green[3],
    accentSoft: green[1],
    heat: ['#1a1a1a', green[5], green[4], green[3], green[1]],
    chart: [green[3], '#FFFFFF', spectrum.blue[0], spectrum.yellow[0], spectrum.pink[1], spectrum.orange[0], spectrum.purple[1]],
    logo: 'white',
  },
  // Reserved for the Copilot / AI chapter. Mona's pearl variant is only used on AI themes.
  pearl: {
    id: 'pearl',
    label: 'Pearl (Copilot)',
    dark: true,
    bg: pearl.base,
    glows: [
      { x: 0.2, y: 0.15, r: 0.8, color: pearl.glowA, alpha: 0.42 },
      { x: 0.9, y: 0.3, r: 0.7, color: pearl.glowB, alpha: 0.4 },
      { x: 0.6, y: 0.95, r: 0.8, color: pearl.glowC, alpha: 0.38 },
      { x: 0.05, y: 0.8, r: 0.5, color: pearl.glowD, alpha: 0.28 },
    ],
    gradient: null,
    text: '#FFFFFF',
    textMuted: gray[2],
    card: 'rgba(255,255,255,0.09)',
    cardBorder: 'rgba(255,255,255,0.28)',
    accent: pearl.glowB,
    accentSoft: pearl.glowA,
    heat: ['rgba(255,255,255,0.08)', '#3a4a9c', '#6B7BEF', pearl.glowA, '#FFFFFF'],
    chart: [pearl.glowA, pearl.glowB, pearl.glowC, pearl.glowD, '#FFFFFF', accents.purple.main, accents.blue.main],
    logo: 'white',
  },
}

/** User-selectable themes for image cards (pearl is auto-applied to the Copilot card). */
export const selectableThemeIds = ['dark', 'light', 'spectrum', 'mona-purple', 'high-contrast'] as const satisfies readonly ThemeId[]
export type SelectableThemeId = (typeof selectableThemeIds)[number]

export const themeSwatches: Record<SelectableThemeId, string> = {
  dark: 'linear-gradient(135deg,#0d1117,#1a7f37)',
  light: 'linear-gradient(135deg,#ffffff,#a7f3c0)',
  spectrum: 'linear-gradient(135deg,#6e40c9,#f778ba,#1f6feb)',
  'mona-purple': 'linear-gradient(135deg,#271052,#8957e5)',
  'high-contrast': 'linear-gradient(135deg,#000000 50%,#ffffff 50%)',
}

/** Video colour treatment follows the user's archetype accent over the dark brand base. */
export function themeForAccent(accent: AccentKey): Theme {
  const a = accents[accent]
  const base = themes.dark
  return {
    ...base,
    id: 'dark',
    accent: a.main,
    accentSoft: a.soft,
    glows: [
      { x: 0.85, y: 0.1, r: 0.75, color: a.main, alpha: 0.32 },
      { x: 0.05, y: 0.95, r: 0.6, color: a.deep, alpha: 0.35 },
    ],
    heat: ['#1b221d', a.deep, a.main, a.soft, '#FFFFFF'],
  }
}
