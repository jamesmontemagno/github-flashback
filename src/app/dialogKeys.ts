import type { KeyboardEvent } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** Keeps Tab navigation inside a native modal dialog, including browser edge cases at its boundaries. */
export function trapDialogTabKeyDown(e: KeyboardEvent<HTMLDialogElement>): void {
  if (e.key !== 'Tab') return
  const dialog = e.currentTarget
  const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter((el) => {
      const style = getComputedStyle(el)
      return el.tabIndex >= 0 && !el.closest('[hidden], [inert], [aria-hidden="true"]') && style.display !== 'none' && style.visibility !== 'hidden'
    })
  const first = focusable[0]
  const last = focusable[focusable.length - 1]

  if (!first || !last) {
    e.preventDefault()
    dialog.focus()
    return
  }

  const outside = !dialog.contains(document.activeElement)
  if ((e.shiftKey && (document.activeElement === first || outside)) || (!e.shiftKey && document.activeElement === last)) {
    e.preventDefault()
    const target = e.shiftKey ? last : first
    target.focus()
  } else if (outside) {
    e.preventDefault()
    first.focus()
  }
}
