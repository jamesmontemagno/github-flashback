import type { ImageSizeId, Layout, RenderEnv, ThemeId } from '../render/index.ts'
import type { WrappedStats } from '../stats/types.ts'

export type CardKind =
  | 'summary'
  | 'busiest'
  | 'heatmap'
  | 'languages'
  | 'repos'
  | 'streak'
  | 'copilot'
  | 'archetype'
  | 'trading'
  | 'years'
  | 'boost'
  | 'copilot-models'
  | 'copilot-app'
  | 'copilot-cli'
  | 'copilot-vscode'
export interface CardDefinition {
  kind: CardKind
  title: string
  description: string
  /** Pure + synchronous: all async prep (fonts, avatars) happens in `renderCard` before this runs. */
  draw(env: RenderEnv, stats: WrappedStats, layout: Layout): void
  alt(stats: WrappedStats): string
  /** Forces a theme regardless of the user's choice (the Copilot card is always `pearl`). */
  themeOverride?: ThemeId
  /** `copilot` marks cards drawn from the visitor's own Copilot export: they have their own download and stay out of the main ZIP. */
  group?: 'copilot'
  /** Cards that cannot say anything useful return false; zero states still return true so the card exports. */
  available(stats: WrappedStats): boolean
}

export interface CardRequest {
  kind: CardKind
  size: ImageSizeId
  theme: ThemeId
}
