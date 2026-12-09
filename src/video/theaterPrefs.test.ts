import { beforeEach, describe, expect, it } from 'vitest'
import { shouldOpenTheater } from './theaterPrefs.ts'

describe('shouldOpenTheater', () => {
  beforeEach(() => window.localStorage.clear())

  it('does not interrupt the report unless the viewer opted in', () => {
    expect(shouldOpenTheater()).toBe(false)

    window.localStorage.setItem('wrapped:theater', 'on')
    expect(shouldOpenTheater()).toBe(true)
  })

  it('does not open when the viewer opted out', () => {
    window.localStorage.setItem('wrapped:theater', 'off')
    expect(shouldOpenTheater()).toBe(false)
  })
})
