import { afterEach, describe, expect, it } from 'vitest'
import { isPatEntryVisible, setAuthConfigForTests } from './config.ts'

describe('isPatEntryVisible', () => {
  afterEach(() => setAuthConfigForTests(null))

  it('keeps PAT entry when sign-in is not configured', () => {
    setAuthConfigForTests(null)
    expect(isPatEntryVisible()).toBe(true)
  })

  it('hides PAT entry once sign-in with GitHub is configured', () => {
    setAuthConfigForTests({ clientId: 'Iv23liTEST', brokerUrl: 'https://broker.example' })
    expect(isPatEntryVisible()).toBe(false)
  })
})
