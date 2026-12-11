/** The one friendly line for curious people with DevTools open. Fires once per page load, never in tests. */
import { brandConfig } from '../brand/brand.config.ts'
import { gray, brandGreen } from '../brand/colors.ts'

export const REPO_URL = brandConfig.repoUrl

const FLAG = Symbol.for('github-wrapped.easter.hello')

const BADGE_STYLE = `background:${brandGreen};color:${gray[6]};font-weight:700;padding:2px 8px;border-radius:999px`

export interface HelloOptions {
  mode?: string
  log?: (...args: unknown[]) => void
  /** Where the once-only flag lives; surviving HMR reloads of this module. */
  scope?: object
}

/** Returns true when the message was printed. */
export function sayHello(options: HelloOptions = {}): boolean {
  const mode = options.mode ?? import.meta.env.MODE
  if (mode === 'test') return false
  const scope = (options.scope ?? globalThis) as Record<symbol, unknown>
  if (scope[FLAG]) return false
  scope[FLAG] = true

  const log = options.log ?? ((...args: unknown[]) => console.info(...args))
  log(
    [
      '%cGitHub Flashback%c Hello, curious developer! 👋',
      `It's open source and unofficial: ${REPO_URL}`,
      'Psst — your report stays in your browser. We keep anonymous aggregate totals, with no analytics or tracking. Try ↑↑↓↓←→←→BA.',
    ].join('\n'),
    BADGE_STYLE,
    'color:inherit',
  )
  return true
}
