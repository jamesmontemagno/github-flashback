import { useEffect, useRef } from 'react'
import { KONAMI_SEQUENCE, createSequenceDetector, normalizeKey, shouldIgnoreKey } from './sequence.ts'
import { SECRET_CLICKS, SECRET_CLICK_WINDOW_MS, createClickCounter } from './clickCounter.ts'

/** Calls `onMatch` when the visitor types `sequence` anywhere outside form controls. */
export function useKeySequence(sequence: readonly string[], onMatch: () => void): void {
  const callback = useRef(onMatch)
  useEffect(() => {
    callback.current = onMatch
  }, [onMatch])

  useEffect(() => {
    const detector = createSequenceDetector(sequence)
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreKey(event)) return
      if (detector.push(normalizeKey(event.key))) callback.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sequence])
}

/** ↑ ↑ ↓ ↓ ← → ← → B A */
export function useKonami(onMatch: () => void): void {
  useKeySequence(KONAMI_SEQUENCE, onMatch)
}

/**
 * Calls `onMatch` after `count` quick clicks on anything matching `selector`. Delegated from `document`, so it
 * needs no hook-in on the target and survives re-renders of it.
 */
export function useSecretClicks(
  selector: string,
  onMatch: () => void,
  options: { count?: number; windowMs?: number } = {},
): void {
  const { count = SECRET_CLICKS, windowMs = SECRET_CLICK_WINDOW_MS } = options
  const callback = useRef(onMatch)
  useEffect(() => {
    callback.current = onMatch
  }, [onMatch])

  useEffect(() => {
    const counter = createClickCounter({ count, windowMs })
    const matches = (event: MouseEvent) => event.target instanceof Element && event.target.closest(selector) !== null
    // Repeated presses would otherwise turn into a double/triple-click and select the surrounding text.
    const onMouseDown = (event: MouseEvent) => {
      if (event.detail > 1 && matches(event)) event.preventDefault()
    }
    const onClick = (event: MouseEvent) => {
      if (!matches(event)) return
      if (counter.hit()) {
        window.getSelection()?.removeAllRanges()
        callback.current()
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('click', onClick)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('click', onClick)
    }
  }, [selector, count, windowMs])
}
