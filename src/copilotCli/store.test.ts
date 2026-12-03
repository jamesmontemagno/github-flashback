import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildExampleExport } from './fixture.ts'
import {
  COPILOT_CLI_STORAGE_KEY,
  forgetCopilotCliUsage,
  getCopilotCliState,
  loadCopilotCliExample,
  loadCopilotCliText,
  resetCopilotCliStore,
  setRememberCopilotCli,
} from './store.ts'

const TODAY = new Date('2026-12-31T12:00:00Z')
const fileText = () => JSON.stringify(buildExampleExport(2025, TODAY))

beforeEach(() => {
  localStorage.clear()
  resetCopilotCliStore()
})

afterEach(() => {
  localStorage.clear()
  resetCopilotCliStore()
})

describe('Copilot CLI store', () => {
  it('keeps imported data in memory only by default', () => {
    expect(loadCopilotCliText(fileText()).ok).toBe(true)
    const state = getCopilotCliState()
    expect(state.usage?.year).toBe(2025)
    expect(state.source).toBe('file')
    expect(state.remembered).toBe(false)
    expect(localStorage.length).toBe(0)
  })

  it('keeps the previous data when a new file is rejected', () => {
    loadCopilotCliText(fileText())
    const before = getCopilotCliState().usage
    expect(loadCopilotCliText('{"nope":true}').ok).toBe(false)
    expect(getCopilotCliState().usage).toBe(before)
  })

  it('remembers only after opting in, stores validated numbers only, and forgets on request', () => {
    const polluted = JSON.parse(fileText())
    polluted.prompts = ['SECRET_PROMPT_TEXT']
    expect(loadCopilotCliText(JSON.stringify(polluted)).ok).toBe(true)
    expect(setRememberCopilotCli(true)).toBe(true)
    const saved = localStorage.getItem(COPILOT_CLI_STORAGE_KEY) ?? ''
    expect(saved).toContain('github-wrapped.copilot-cli/1')
    expect(saved).not.toContain('SECRET_PROMPT_TEXT')
    expect(getCopilotCliState().remembered).toBe(true)

    expect(setRememberCopilotCli(false)).toBe(true)
    expect(localStorage.getItem(COPILOT_CLI_STORAGE_KEY)).toBeNull()
    expect(getCopilotCliState().usage).not.toBeNull()

    setRememberCopilotCli(true)
    forgetCopilotCliUsage()
    expect(getCopilotCliState().usage).toBeNull()
    expect(localStorage.getItem(COPILOT_CLI_STORAGE_KEY)).toBeNull()
  })

  it('restores a remembered copy on the next visit by re-validating it', () => {
    loadCopilotCliText(fileText())
    setRememberCopilotCli(true)
    resetCopilotCliStore()
    const state = getCopilotCliState()
    expect(state.source).toBe('saved')
    expect(state.remembered).toBe(true)
    expect(state.usage?.totals.sessions).toBeGreaterThan(0)
  })

  it('discards a tampered saved copy instead of showing it', () => {
    localStorage.setItem(COPILOT_CLI_STORAGE_KEY, '{"schema":"github-wrapped.copilot-cli/1","year":"nope"}')
    expect(getCopilotCliState().usage).toBeNull()
    expect(localStorage.getItem(COPILOT_CLI_STORAGE_KEY)).toBeNull()
  })

  it('never saves the synthetic example', () => {
    loadCopilotCliText(fileText())
    setRememberCopilotCli(true)
    loadCopilotCliExample(2025)
    expect(getCopilotCliState()).toMatchObject({ source: 'example', remembered: false })
    expect(localStorage.getItem(COPILOT_CLI_STORAGE_KEY)).toBeNull()
    expect(setRememberCopilotCli(true)).toBe(false)
    expect(localStorage.getItem(COPILOT_CLI_STORAGE_KEY)).toBeNull()
  })
})
