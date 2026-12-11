import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KONAMI_SEQUENCE, SEQUENCE_IDLE_MS, createSequenceDetector, isTypingTarget, normalizeKey, shouldIgnoreKey } from './sequence.ts'

const feed = (detector: ReturnType<typeof createSequenceDetector>, keys: readonly string[]) =>
  keys.map((key) => detector.push(key)).some(Boolean)

describe('createSequenceDetector', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires on the last key of the Konami code and only then', () => {
    const detector = createSequenceDetector(KONAMI_SEQUENCE)
    const results = KONAMI_SEQUENCE.map((key) => detector.push(key))
    expect(results.slice(0, -1).every((fired) => !fired)).toBe(true)
    expect(results.at(-1)).toBe(true)
  })

  it('can fire again right after, but not on a stray extra key', () => {
    const detector = createSequenceDetector(KONAMI_SEQUENCE)
    expect(feed(detector, KONAMI_SEQUENCE)).toBe(true)
    expect(detector.push('a')).toBe(false)
    expect(feed(detector, KONAMI_SEQUENCE)).toBe(true)
  })

  it('starts over after a wrong key', () => {
    const detector = createSequenceDetector(KONAMI_SEQUENCE)
    const typo = [...KONAMI_SEQUENCE.slice(0, 3), 'x', ...KONAMI_SEQUENCE.slice(3)]
    expect(feed(detector, typo)).toBe(false)
    expect(feed(detector, KONAMI_SEQUENCE)).toBe(true)
  })

  it('does not count a code that is typed backwards or out of order', () => {
    const detector = createSequenceDetector(KONAMI_SEQUENCE)
    expect(feed(detector, [...KONAMI_SEQUENCE].reverse())).toBe(false)
  })

  it('forgets the progress after the idle window', () => {
    const detector = createSequenceDetector(KONAMI_SEQUENCE)
    feed(detector, KONAMI_SEQUENCE.slice(0, 8))
    vi.advanceTimersByTime(SEQUENCE_IDLE_MS + 1)
    expect(feed(detector, KONAMI_SEQUENCE.slice(8))).toBe(false)
  })

  it('keeps the progress when the pause is within the idle window', () => {
    const detector = createSequenceDetector(KONAMI_SEQUENCE)
    feed(detector, KONAMI_SEQUENCE.slice(0, 8))
    vi.advanceTimersByTime(SEQUENCE_IDLE_MS)
    expect(feed(detector, KONAMI_SEQUENCE.slice(8))).toBe(true)
  })

  it('reset() clears the progress', () => {
    const detector = createSequenceDetector(KONAMI_SEQUENCE)
    feed(detector, KONAMI_SEQUENCE.slice(0, 9))
    detector.reset()
    expect(detector.push('a')).toBe(false)
  })
})

describe('normalizeKey', () => {
  it('lowercases letters (Caps Lock) and leaves named keys alone', () => {
    expect(normalizeKey('B')).toBe('b')
    expect(normalizeKey('ArrowUp')).toBe('ArrowUp')
  })
})

describe('shouldIgnoreKey', () => {
  const keydown = (init: KeyboardEventInit, target: Element = document.body) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
    return event
  }

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('lets a plain key through', () => {
    expect(shouldIgnoreKey(keydown({ key: 'ArrowUp' }))).toBe(false)
  })

  it.each([{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }])('ignores %o', (modifier) => {
    expect(shouldIgnoreKey(keydown({ key: 'b', ...modifier }))).toBe(true)
  })

  it('ignores bare modifier presses, held-down repeats, and IME composition', () => {
    expect(shouldIgnoreKey(keydown({ key: 'Shift' }))).toBe(true)
    expect(shouldIgnoreKey(keydown({ key: 'ArrowUp', repeat: true }))).toBe(true)
    expect(shouldIgnoreKey(keydown({ key: 'a', isComposing: true }))).toBe(true)
  })

  it('ignores keys that were already handled', () => {
    const listener = (event: Event) => event.preventDefault()
    document.addEventListener('keydown', listener)
    const event = keydown({ key: 'ArrowUp' })
    document.removeEventListener('keydown', listener)
    expect(shouldIgnoreKey(event)).toBe(true)
  })

  it('ignores typing in form controls, editable regions, and open dialogs', () => {
    document.body.innerHTML =
      '<input id="i"><textarea id="t"></textarea><select id="s"></select><div id="c" contenteditable="true"><b id="inner"></b></div><div id="plain"></div>'
    for (const id of ['i', 't', 's', 'c', 'inner']) {
      const target = document.getElementById(id) as Element
      expect(isTypingTarget(target)).toBe(true)
      expect(shouldIgnoreKey(keydown({ key: 'ArrowUp' }, target))).toBe(true)
    }
    expect(isTypingTarget(document.getElementById('plain'))).toBe(false)

    document.body.innerHTML = '<dialog open></dialog>'
    expect(shouldIgnoreKey(keydown({ key: 'ArrowUp' }))).toBe(true)
  })
})
