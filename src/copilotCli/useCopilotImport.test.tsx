import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { useCopilotImport } from './useCopilotImport.ts'
import type { CopilotImport } from './useCopilotImport.ts'
import type { CopilotCliUsage } from './types.ts'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function renderHook(use: () => CopilotImport) {
  const result = { current: undefined as unknown as CopilotImport }
  function Probe() {
    result.current = use()
    return null
  }
  act(() => createRoot(document.createElement('div')).render(<Probe />))
  return { result }
}

const exportFile = (harness: string) =>
  new File(
    [
      [
        JSON.stringify({ type: 'header', schema: 'github-wrapped.agent-usage/1', year: 2026, generatedAt: '2026-12-04T23:30:00Z', harness }),
        JSON.stringify({ type: 'session', session: 1, start: '2026-03-04T09:12', minutes: 20, prompts: 4 }),
      ].join('\n'),
    ],
    `agent-usage.${harness}.jsonl`,
  )

describe('useCopilotImport', () => {
  it('loads several agents’ exports dropped together as one', async () => {
    let loaded: CopilotCliUsage | undefined
    const { result } = renderHook(() => useCopilotImport((usage) => (loaded = usage)))
    let ok = false
    await act(async () => {
      ok = await result.current.acceptFile([exportFile('claude-code'), exportFile('codex')])
    })
    expect(ok).toBe(true)
    expect(loaded?.surfaces.map((s) => s.id)).toEqual(['claude-code', 'codex'])
    expect(loaded?.totals.turns).toBe(8)
  })

  it('will not combine a Copilot JSON export with other files', async () => {
    const { result } = renderHook(() => useCopilotImport())
    let ok = true
    await act(async () => {
      ok = await result.current.acceptFile([new File(['{"schema":"github-wrapped.copilot-usage/2"}'], 'copilot-usage.json'), exportFile('codex')])
    })
    expect(ok).toBe(false)
    expect(result.current.errors[0]).toMatch(/on its own/)
  })
})
