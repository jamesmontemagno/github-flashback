import { describe, expect, it } from 'vitest'
import { ellipsize, fitSingleLine, graphemes, sanitizeText, wrapLines } from './text-layout.ts'

/** Fake monospace font: 10px per grapheme (so emoji and CJK count as one glyph, like a fixed-pitch face). */
const measure = (text: string): number => graphemes(text).length * 10

describe('graphemes / sanitizeText', () => {
  it('keeps emoji sequences and combining marks whole', () => {
    expect(graphemes('a👨‍👩‍👧b')).toHaveLength(3)
    expect(graphemes('e\u0301x')).toHaveLength(2)
    expect(graphemes('日本語')).toHaveLength(3)
    expect(graphemes('🇯🇵')).toHaveLength(1)
  })

  it('strips control and bidi-override characters and fixes lone surrogates', () => {
    expect(sanitizeText('a\u0000b\u202Ec')).toBe('abc')
    expect(sanitizeText('x\uD800y')).toBe('x\uFFFDy')
    expect(sanitizeText('  a \t\t b  \n c ', { singleLine: true })).toBe('a b c')
    expect(sanitizeText('a\r\nb')).toBe('a\nb')
    expect(sanitizeText(undefined as unknown as string)).toBe('')
  })
})

describe('ellipsize', () => {
  it('returns the text when it fits', () => {
    expect(ellipsize('hello', 50, measure)).toBe('hello')
  })

  it('cuts on grapheme boundaries and always fits', () => {
    for (const text of ['hello world', '日本語のテキスト', 'a👨‍👩‍👧b👨‍👩‍👧c👨‍👩‍👧d', 'e\u0301e\u0301e\u0301e\u0301e\u0301e\u0301']) {
      for (const max of [0, 5, 10, 25, 40, 70]) {
        const out = ellipsize(text, max, measure)
        expect(measure(out)).toBeLessThanOrEqual(max)
        expect(out.includes('\uFFFD')).toBe(false)
      }
    }
    expect(ellipsize('hello world', 50, measure)).toBe('hell…')
    expect(ellipsize('hello world', 5, measure)).toBe('')
  })

  it('survives a hostile measure function', () => {
    expect(ellipsize('abc', 10, () => Number.NaN)).toBe('abc')
  })
})

describe('fitSingleLine', () => {
  const widthAt = (size: number, text: string): number => (measure(text) * size) / 10

  it('keeps the start size when the text fits', () => {
    expect(fitSingleLine('abc', 100, 10, 6, widthAt)).toMatchObject({ size: 10, text: 'abc', truncated: false })
  })

  it('shrinks first, then truncates at the minimum size', () => {
    const shrunk = fitSingleLine('abcdefghij', 80, 10, 6, widthAt)
    expect(shrunk.truncated).toBe(false)
    expect(shrunk.size).toBeLessThan(10)
    expect(shrunk.width).toBeLessThanOrEqual(80)
    const cut = fitSingleLine('abcdefghijklmnopqrstuvwxyz', 80, 10, 6, widthAt)
    expect(cut.size).toBe(6)
    expect(cut.truncated).toBe(true)
    expect(cut.width).toBeLessThanOrEqual(80)
    expect(cut.text.endsWith('…')).toBe(true)
  })

  it('never exceeds the width for zero / tiny boxes', () => {
    for (const max of [0, 1, 12]) {
      const r = fitSingleLine('日本語 😀 text', max, 20, 10, widthAt)
      expect(r.width).toBeLessThanOrEqual(max)
    }
  })
})

describe('wrapLines', () => {
  it('wraps greedily on spaces', () => {
    expect(wrapLines('aa bb cc dd', 50, measure)).toEqual(['aa bb', 'cc dd'])
    expect(wrapLines('aa bb cc dd', 1000, measure)).toEqual(['aa bb cc dd'])
  })

  it('keeps explicit newlines and blank lines', () => {
    expect(wrapLines('a\n\nb', 100, measure)).toEqual(['a', '', 'b'])
  })

  it('breaks words longer than the line without splitting emoji', () => {
    const lines = wrapLines('x👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧y', 20, measure)
    expect(lines.every((l) => measure(l) <= 20)).toBe(true)
    expect(lines.join('')).toBe('x👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧y')
    expect(wrapLines('supercalifragilistic', 50, measure).every((l) => measure(l) <= 50)).toBe(true)
  })

  it('wraps CJK text that has no spaces', () => {
    const lines = wrapLines('日本語のテキストです', 40, measure)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.every((l) => measure(l) <= 40)).toBe(true)
  })

  it('caps lines with an ellipsis on the last visible line', () => {
    const lines = wrapLines('one two three four five six seven', 50, measure, { maxLines: 2 })
    expect(lines).toHaveLength(2)
    expect(lines[1]?.endsWith('…')).toBe(true)
    expect(lines.every((l) => measure(l) <= 50)).toBe(true)
  })

  it('returns nothing for empty input and tolerates zero width', () => {
    expect(wrapLines('', 100, measure)).toEqual([''])
    expect(() => wrapLines('abc def', 0, measure)).not.toThrow()
  })
})
