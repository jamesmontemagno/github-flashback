/**
 * Visual themes for image cards and video frames. A theme is plain data so the same renderer
 * draws every look. Colours come only from src/brand/colors.ts.
 */
import { accents, flashback, gray, green, spectrum } from '../brand/colors.ts'
import type { AccentKey } from '../stats/types.ts'

export type ThemeId = 'dark' | 'light' | 'spectrum' | 'mona-purple' | 'high-contrast' | 'pearl' | 'vhs' | 'polaroid' | 'sunset'

/** Overlay look painted over finished cards by `drawThemeFx` (see flashback.ts). Themes without one are untouched. */
export type ThemeFx = 'vhs' | 'polaroid' | 'sunset'

export interface Theme {
  id: ThemeId
  label: string
  /** Optional Flashback overlay (scanlines and OSD, paper grain, light leak) applied after the content is drawn. */
  fx?: ThemeFx
  /** true when the background is dark (decides the white vs black mark). */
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
  /** Which colour to draw the Flashback mark in. */
  logo: 'white' | 'black' | 'green'
}

const chartDark = [green[3], green[2], gray[3], green[4]]
const chartLight = [green[5], spectrum.blue[3], spectrum.indigo[2], spectrum.purple[3]]

export const themes: Record<ThemeId, Theme> = {
  dark: {
    id: 'dark',
    label: 'Dark',
    dark: true,
    bg: gray[6],
    glows: [],
    gradient: null,
    text: gray[1],
    textMuted: gray[3],
    card: gray[5],
    cardBorder: '#2f3631',
    accent: green[4],
    accentSoft: green[4],
    heat: ['#1b221d', green[5], green[4], green[3], green[2]],
    chart: chartDark,
    logo: 'white',
  },
  light: {
    id: 'light',
    label: 'Light',
    dark: false,
    bg: gray[1],
    glows: [],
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
    label: 'Violet hour',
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
    accentSoft: green[3],
    heat: ['#1a1a1a', green[5], green[4], green[3], green[1]],
    chart: [green[3], '#FFFFFF', green[1], gray[3]],
    logo: 'white',
  },
  // Reserved for the Copilot / AI chapter; it shares the same restrained card palette.
  pearl: {
    id: 'pearl',
    label: 'Copilot',
    dark: true,
    bg: gray[6],
    glows: [],
    gradient: null,
    text: '#FFFFFF',
    textMuted: gray[2],
    card: 'rgba(255,255,255,0.09)',
    cardBorder: 'rgba(255,255,255,0.28)',
    accent: green[3],
    accentSoft: green[3],
    heat: ['rgba(255,255,255,0.08)', green[5], green[4], green[3], '#FFFFFF'],
    chart: chartDark,
    logo: 'white',
  },
  // Flashback looks: tape, instant photo, and dusk. Neon colours are for display numbers and marks; text stays legible.
  vhs: {
    id: 'vhs',
    label: 'VHS',
    fx: 'vhs',
    dark: true,
    bg: flashback.night,
    glows: [
      { x: 0.05, y: 0.08, r: 0.75, color: flashback.magenta, alpha: 0.28 },
      { x: 0.98, y: 0.92, r: 0.75, color: flashback.cyan, alpha: 0.24 },
    ],
    gradient: null,
    text: '#FFFFFF',
    textMuted: gray[3],
    card: 'rgba(14,17,18,0.72)',
    cardBorder: 'rgba(255,255,255,0.22)',
    accent: flashback.cyan,
    accentSoft: flashback.magenta,
    heat: ['rgba(255,255,255,0.08)', green[5], green[4], green[3], green[2]],
    chart: [flashback.cyan, flashback.magenta, flashback.yellow, green[3]],
    logo: 'white',
  },
  polaroid: {
    id: 'polaroid',
    label: 'Polaroid',
    fx: 'polaroid',
    dark: false,
    bg: flashback.cream,
    glows: [],
    gradient: null,
    text: flashback.ink,
    textMuted: flashback.inkMuted,
    card: '#FFFFFF',
    cardBorder: '#D9CDB4',
    accent: flashback.deepGreen,
    accentSoft: flashback.deepOrange,
    heat: ['#E8DFC9', green[2], green[3], green[4], green[5]],
    chart: [flashback.deepGreen, flashback.deepMagenta, flashback.deepCyan, flashback.deepOrange],
    logo: 'black',
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    fx: 'sunset',
    dark: true,
    bg: flashback.dusk,
    glows: [{ x: 0.9, y: 0.95, r: 0.8, color: flashback.orange, alpha: 0.4 }],
    gradient: { stops: [[0, flashback.dusk], [0.6, flashback.plum], [1, flashback.ember]], angleDeg: 160 },
    text: '#FFFFFF',
    textMuted: gray[2],
    card: 'rgba(14,17,18,0.55)',
    cardBorder: 'rgba(255,255,255,0.22)',
    accent: flashback.yellow,
    accentSoft: flashback.orange,
    heat: ['rgba(255,255,255,0.08)', flashback.deepOrange, flashback.orange, flashback.yellow, '#FFFFFF'],
    chart: [flashback.yellow, flashback.orange, flashback.magenta, flashback.cyan],
    logo: 'white',
  },
}

const seriesDark = [green[3], spectrum.blue[1], spectrum.purple[2], spectrum.pink[1], spectrum.orange[0], spectrum.yellow[0], spectrum.indigo[1], gray[4]]
const seriesLight = [green[5], spectrum.blue[3], spectrum.purple[3], spectrum.pink[2], spectrum.orange[1], accents.yellow.deep, spectrum.indigo[3], gray[5]]

/**
 * Eight clearly different hues for categorical slices (e.g. a language mix), where `chart` shades would blur together.
 * Mirrors the site's `.rp-langs` palette; light themes get deeper steps for contrast.
 */
export function seriesColors(theme: Theme): readonly string[] {
  return theme.dark ? seriesDark : seriesLight
}

/** User-selectable themes for image cards (pearl is auto-applied to the Copilot card). */
export const selectableThemeIds: ThemeId[] = ['dark', 'light', 'high-contrast', 'vhs', 'polaroid', 'sunset']

/** The original three looks: what "every theme" bulk exports and defaults use, so ZIPs keep their size. */
export const classicThemeIds: ThemeId[] = ['dark', 'light', 'high-contrast']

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
