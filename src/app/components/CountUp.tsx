import { useMemo } from 'react'
import { useCountUp, useInView, useReducedMotion } from '../hooks.ts'

const NUMBER = /\d[\d,]*(?:\.\d+)?/

interface ParsedCount {
  prefix: string
  suffix: string
  value: number
  decimals: number
  grouped: boolean
}

/** Splits already-formatted text such as "≈1,747", "45%", or "12.5K" around its first number. */
export function parseCount(text: string): ParsedCount | null {
  const match = NUMBER.exec(text)
  if (!match) return null
  const raw = match[0]
  const value = Number(raw.replace(/,/g, ''))
  const prefix = text.slice(0, match.index)
  if (!Number.isFinite(value) || value <= 0 || /[<>]\s*$/.test(prefix)) return null
  return {
    prefix,
    suffix: text.slice(match.index + raw.length),
    value,
    decimals: raw.includes('.') ? (raw.split('.')[1] ?? '').length : 0,
    grouped: raw.includes(',') || value >= 10_000,
  }
}

function formatLive(parsed: ParsedCount, live: number): string {
  const n = parsed.decimals > 0 ? live : Math.round(live)
  const digits = parsed.grouped
    ? n.toLocaleString('en-US', { minimumFractionDigits: parsed.decimals, maximumFractionDigits: parsed.decimals })
    : n.toFixed(parsed.decimals)
  return `${parsed.prefix}${digits}${parsed.suffix}`
}

/**
 * Counts a formatted number up from zero the first time it scrolls into view. The finished DOM is the plain text,
 * screen readers always get the final value, and reduced motion skips straight to it.
 */
export function CountUp({ text, durationMs = 1100 }: { text: string; durationMs?: number }) {
  const parsed = useMemo(() => parseCount(text), [text])
  const reduced = useReducedMotion()
  const canAnimate = parsed !== null && !reduced && typeof IntersectionObserver !== 'undefined'
  const [ref, seen] = useInView<HTMLSpanElement>({ threshold: 0.4 })
  const live = useCountUp(parsed?.value ?? 0, canAnimate && seen, durationMs)
  const counting = canAnimate && parsed !== null && live < parsed.value

  if (!counting || !parsed) {
    return <span ref={ref} className="wr-count">{text}</span>
  }
  return (
    <span ref={ref} className="wr-count is-counting">
      <span className="wr-count__final">{text}</span>
      <span className="wr-count__live" aria-hidden="true">{formatLive(parsed, live)}</span>
    </span>
  )
}
