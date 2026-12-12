import { describe, expect, it } from 'vitest'
import { BLINK_PERIOD, blinkOpenness, headSize } from './copilotHead.ts'

describe('blinkOpenness', () => {
  it('keeps the eyes open for most of each period', () => {
    for (const t of [0, 1, 2.5, BLINK_PERIOD - 0.31]) expect(blinkOpenness(t)).toBe(1)
  })

  it('nearly closes the eyes mid-blink, then reopens on the next period', () => {
    const mid = BLINK_PERIOD - 0.15
    expect(blinkOpenness(mid)).toBeLessThan(0.1)
    expect(blinkOpenness(mid + BLINK_PERIOD)).toBeCloseTo(blinkOpenness(mid))
    expect(blinkOpenness(BLINK_PERIOD)).toBe(1)
  })

  it('handles negative clocks like any other point in the cycle', () => {
    expect(blinkOpenness(-0.15)).toBeCloseTo(blinkOpenness(BLINK_PERIOD - 0.15))
  })
})

describe('headSize', () => {
  it('keeps the sprite aspect and never goes negative', () => {
    expect(headSize(330)).toEqual({ w: 330, h: 264 })
    expect(headSize(-5)).toEqual({ w: 0, h: 0 })
  })
})
