import { expect, it } from 'vitest'
import { nextPlayhead } from './clock.ts'

it('follows running audio so slow frames cannot leave the picture behind the music', () => {
  expect(nextPlayhead(10, 0.1, { running: true, currentTime: 10.6 })).toBe(10.6)
})

it('holds the picture when it is ahead of audio that has just started', () => {
  expect(nextPlayhead(5.4, 0.016, { running: true, currentTime: 5.1 })).toBe(5.4)
})

it('holds the picture while audio prepares, then uses the capped wall clock only for silent playback', () => {
  expect(nextPlayhead(2, 3, { running: false, currentTime: 2 })).toBe(2)
  expect(nextPlayhead(2, 3, null)).toBeCloseTo(2.1)
})

it('reaches the final frame even if the soundtrack has just ended', () => {
  expect(nextPlayhead(44.98, 0.016, { running: false, currentTime: 45 })).toBe(45)
})
