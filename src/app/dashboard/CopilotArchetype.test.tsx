// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { withLocalCopilot } from '../../copilotCli/blend.ts'
import { buildUsage } from '../../copilotCli/merge.ts'
import { sampleStatsWithLocalCopilot } from '../../copilotCli/sample.ts'
import { sampleStats } from '../../stats/sample.ts'
import { CopilotSection } from './CopilotArchetype.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement
let root: Root

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

it('shows the getting-started chapter, not statistics, when no Copilot activity was detected', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)

  act(() => root.render(<CopilotSection stats={sampleStats('no-copilot')} />))

  const section = host.querySelector('#section-copilot')!
  expect(section.textContent).toContain('Copilot is waiting for you')
  expect(section.textContent).toContain('No Copilot activity showed up')
  expect(section.querySelector('a')?.textContent).toContain('Meet Copilot')
  expect(section.querySelector('[aria-label="Copilot statistics"]')).toBeNull()
})

it('does not describe another agent’s usage as Copilot history in the getting-started chapter', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const example = sampleStatsWithLocalCopilot().localCopilot!
  const usage = buildUsage({
    schema: example.schema,
    year: example.year,
    generatedAt: example.generatedAt,
    surfaces: [{ ...example.surfaces[0]!, id: 'claude-code' }],
    repos: null,
  })
  const stats = withLocalCopilot(sampleStats('no-copilot', usage.year), usage)

  act(() => root.render(<CopilotSection stats={stats} />))

  const section = host.querySelector('#section-copilot')!
  expect(section.textContent).toContain('Copilot is waiting for you')
  expect(section.textContent).not.toContain('your own Copilot history from the export you added')
})
