import type { KeyboardEvent } from 'react'

const STEP: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/**
 * Keyboard model for a `role="radiogroup"` of `role="radio"` buttons: arrows move and select
 * (wrapping), Home and End jump. Pair it with `tabIndex={checked ? 0 : -1}` on each radio so the
 * group is a single tab stop.
 */
export function onRadioGroupKeyDown(e: KeyboardEvent<HTMLElement>): void {
  const key = e.key
  if (!(key in STEP) && key !== 'Home' && key !== 'End') return
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)'))
  const current = radios.indexOf(e.target as HTMLElement)
  if (current < 0) return

  let next: number
  if (key === 'Home') next = 0
  else if (key === 'End') next = radios.length - 1
  else next = (current + STEP[key] + radios.length) % radios.length

  e.preventDefault()
  e.stopPropagation()
  const target = radios[next]
  if (target === radios[current]) return
  target.focus()
  target.click()
}

/** Roving tabindex: only the selected radio is reachable with Tab. */
export const radioTabIndex = (checked: boolean): 0 | -1 => (checked ? 0 : -1)
