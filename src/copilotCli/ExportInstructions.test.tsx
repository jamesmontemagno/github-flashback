import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ExportInstructions } from './ExportInstructions.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root
let clipboard: ReturnType<typeof vi.fn>
let originalClipboard: PropertyDescriptor | undefined

function button(name: string): HTMLButtonElement {
  const found = Array.from(host.querySelectorAll('button')).find((item) => item.textContent?.trim() === name)
  if (!found) throw new Error(`Button not found: ${name}`)
  return found
}

function choosePrompt() {
  const method = host.querySelector('select')!
  act(() => {
    method.value = 'prompt'
    method.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

beforeEach(() => {
  clipboard = vi.fn().mockResolvedValue(undefined)
  originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
  else Reflect.deleteProperty(navigator, 'clipboard')
})

it('copies the agent instructions for the chosen year, not the surrounding guide or merge prompt', async () => {
  act(() => root.render(<ExportInstructions year={2024} />))
  choosePrompt()
  await act(async () => button('Copy prompt').click())

  const copied = clipboard.mock.calls[0]?.[0] as string
  expect(copied).toContain('Summarise calendar year **2024**')
  expect(copied).toContain('github-wrapped.agent-usage/1')
  expect(copied).not.toContain('## Merge prompt')
  expect(copied).not.toContain('# Export your agent usage for GitHub Flashback')
  expect(host.textContent).toContain('Prompt for 2024 copied')

  act(() => root.render(<ExportInstructions year={2025} />))
  await act(async () => button('Copy prompt').click())
  expect(clipboard.mock.calls[1]?.[0]).toContain('Summarise calendar year **2025**')
})

it('offers the complete prompt for manual copying when clipboard access fails', async () => {
  clipboard.mockRejectedValue(new Error('Clipboard blocked'))
  act(() => root.render(<ExportInstructions year={2024} />))
  choosePrompt()
  await act(async () => button('Copy prompt').click())

  expect(host.textContent).toContain('Copying was blocked')
  expect(host.querySelector('textarea')?.value).toContain('Summarise calendar year **2024**')
})
