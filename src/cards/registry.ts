import { type Theme, type ThemeId, selectableThemeIds, themeForAccent, themes } from '../render/index.ts'
import { altTextSummary } from '../stats/copy.ts'
import type { WrappedStats } from '../stats/types.ts'
import { archetypeAlt, drawArchetype } from './draw/archetype.ts'
import { busiestAlt, drawBusiest } from './draw/busiest.ts'
import { boostAlt, drawBoost } from './draw/boost.ts'
import { copilotAlt, drawCopilot } from './draw/copilot.ts'
import { copilotModelsAlt, copilotSurfaceAlt, drawCopilotModels, drawCopilotSurface } from './draw/copilotLocal.ts'
import { drawHeatmapCard, heatmapAlt } from './draw/heatmap.ts'
import { drawLanguages, languagesAlt } from './draw/languages.ts'
import { drawRepos, reposAlt } from './draw/repos.ts'
import { drawStreak, streakAlt } from './draw/streak.ts'
import { drawSummary, summaryAlt } from './draw/summary.ts'
import { drawTrading, tradingAlt } from './draw/trading.ts'
import { drawYears, yearsAlt } from './draw/years.ts'
import { hasLocalModels, hasLocalSurface } from '../copilotCli/mediaModel.ts'
import { hasBoost, hasYears } from './mediaModel.ts'
import type { CardDefinition, CardKind } from './types.ts'

const always = (): boolean => true
const hasCopilot = (stats: WrappedStats): boolean => stats.copilot.detected
const hasCopilotSurface = (id: 'app' | 'cli' | 'vscode') => (stats: WrappedStats): boolean =>
  hasCopilot(stats) && hasLocalSurface(id)(stats)

/** Display order of the gallery. */
export const cards: CardDefinition[] = [
  { kind: 'summary', title: 'Summary', description: 'Your year in numbers', draw: drawSummary, alt: summaryAlt, available: always },
  { kind: 'busiest', title: 'Busiest day', description: 'Your peak day, month and day of the week', draw: drawBusiest, alt: busiestAlt, available: always },
  { kind: 'heatmap', title: 'Contribution art', description: 'Your year as a poster', draw: drawHeatmapCard, alt: heatmapAlt, available: always },
  { kind: 'languages', title: 'Top languages', description: 'What you wrote in', draw: drawLanguages, alt: languagesAlt, available: always },
  { kind: 'repos', title: 'Top repos', description: 'Where the work happened', draw: drawRepos, alt: reposAlt, available: always },
  { kind: 'streak', title: 'Longest streak', description: 'Your hottest run', draw: drawStreak, alt: streakAlt, available: always },
  { kind: 'years', title: 'Your years', description: 'Your growth on GitHub, year by year', draw: drawYears, alt: yearsAlt, available: hasYears },
  { kind: 'boost', title: 'The exact numbers', description: 'Lines of code, biggest PR and reviews', draw: drawBoost, alt: boostAlt, available: hasBoost },
  { kind: 'copilot', title: 'Copilot', description: 'Your year with Copilot', draw: drawCopilot, alt: copilotAlt, themeOverride: 'pearl', available: hasCopilot },
  { kind: 'archetype', title: 'Archetype', description: 'The developer you were', draw: drawArchetype, alt: archetypeAlt, available: always },
  { kind: 'trading', title: 'Trading card', description: 'Collectible developer card', draw: drawTrading, alt: tradingAlt, available: always },
  { kind: 'copilot-models', title: 'Your models', description: 'Your most-used models, from your Copilot or agent usage', draw: drawCopilotModels, alt: copilotModelsAlt, themeOverride: 'pearl', group: 'copilot', available: hasLocalModels },
  { kind: 'copilot-app', title: 'Copilot app', description: 'Your year in the Copilot app', draw: drawCopilotSurface('app'), alt: copilotSurfaceAlt('app'), themeOverride: 'pearl', group: 'copilot', available: hasCopilotSurface('app') },
  { kind: 'copilot-cli', title: 'Copilot CLI', description: 'Your year in the Copilot CLI', draw: drawCopilotSurface('cli'), alt: copilotSurfaceAlt('cli'), themeOverride: 'pearl', group: 'copilot', available: hasCopilotSurface('cli') },
  { kind: 'copilot-vscode', title: 'Copilot in VS Code', description: 'Your year in VS Code', draw: drawCopilotSurface('vscode'), alt: copilotSurfaceAlt('vscode'), themeOverride: 'pearl', group: 'copilot', available: hasCopilotSurface('vscode') },
]

export const cardKinds: CardKind[] = cards.map((c) => c.kind)

/** The Copilot-only set: the blended Copilot card plus every card drawn from the Copilot export. */
export const copilotKinds: CardKind[] = ['copilot', ...cards.filter((c) => c.group === 'copilot').map((c) => c.kind)]

export function getCard(kind: CardKind): CardDefinition {
  const def = cards.find((c) => c.kind === kind)
  if (!def) throw new Error(`Unknown card kind: ${kind}`)
  return def
}

export { selectableThemeIds }

/** The theme a card really renders with, honouring overrides and the archetype tint. */
const spectrumHeat: Theme['heat'] = ['rgba(255,255,255,0.08)', '#3c43a6', '#5e6ef0', '#a371f7', '#ff7ac6']

export function resolveTheme(def: CardDefinition, themeId: ThemeId, stats: WrappedStats): Theme {
  if (def.themeOverride) return themes[def.themeOverride]
  if (def.kind === 'archetype' && themeId === 'dark') return themeForAccent(stats.archetype.accent)
  // The stock spectrum ramp starts at a near-white indigo, so levels 1-2 read the same; use a clearly stepped one.
  if (themeId === 'spectrum') return { ...themes.spectrum, heat: spectrumHeat }
  return themes[themeId]
}

export function resolveThemeId(def: CardDefinition, themeId: ThemeId): ThemeId {
  return def.themeOverride ?? themeId
}

/** Alt text, always non-empty (falls back to the shared summary). */
export function altFor(kind: CardKind, stats: WrappedStats): string {
  const text = getCard(kind).alt(stats)
  return text.trim() || altTextSummary(stats, 'summary')
}
