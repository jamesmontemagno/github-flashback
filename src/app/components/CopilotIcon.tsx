import { COPILOT_MARK_PATHS, COPILOT_MARK_SIZE } from '../../brand/copilotMark.ts'

/** The GitHub Copilot octicon for DOM UI. Decorative; inherits `currentColor`. */
export function CopilotIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={['wr-copilot-icon', className].filter(Boolean).join(' ')}
      viewBox={`0 0 ${COPILOT_MARK_SIZE} ${COPILOT_MARK_SIZE}`}
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {COPILOT_MARK_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
