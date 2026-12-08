/** Pure keyboard-sequence detection for the Konami code and friends. No timers: idleness is judged by timestamps. */

export const KONAMI_SEQUENCE: readonly string[] = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
]

/** A keyboard shortcut to Mona's cameo, so nobody has to press the footer GitHub mark seven times. */
export const MONA_SEQUENCE: readonly string[] = ['m', 'o', 'n', 'a']

/** A pause longer than this starts the sequence over. */
export const SEQUENCE_IDLE_MS = 2500

export interface SequenceDetector {
  /** Feeds one normalised key; true exactly when it completes the sequence. */
  push(key: string): boolean
  reset(): void
}

export interface SequenceOptions {
  idleMs?: number
  now?: () => number
}

export function createSequenceDetector(sequence: readonly string[], options: SequenceOptions = {}): SequenceDetector {
  const idleMs = options.idleMs ?? SEQUENCE_IDLE_MS
  const now = options.now ?? Date.now
  let recent: string[] = []
  let lastAt = 0

  return {
    push(key) {
      const at = now()
      if (recent.length > 0 && at - lastAt > idleMs) recent = []
      lastAt = at
      recent.push(key)
      if (recent.length > sequence.length) recent.shift()
      if (recent.length === sequence.length && sequence.every((expected, i) => recent[i] === expected)) {
        recent = []
        return true
      }
      return false
    },
    reset() {
      recent = []
    },
  }
}

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'Fn', 'FnLock'])

/** Letters match case-insensitively (Caps Lock); named keys like "ArrowUp" are left alone. */
export function normalizeKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key
}

const TYPING_TARGETS = [
  'input',
  'textarea',
  'select',
  'video',
  'audio',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="spinbutton"]',
  '[role="slider"]',
].join(',')

/** True when the key press belongs to a control that uses the keyboard itself. */
export function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TYPING_TARGETS) !== null
}

/** A modal dialog makes the page inert, so a toast behind it would never be announced. */
export function isModalOpen(doc: Document = document): boolean {
  return doc.querySelector('dialog[open]') !== null
}

/** Key presses that must neither advance nor break a sequence. */
export function shouldIgnoreKey(event: KeyboardEvent): boolean {
  return (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.shiftKey ||
    MODIFIER_KEYS.has(event.key) ||
    isTypingTarget(event.target) ||
    isModalOpen()
  )
}
