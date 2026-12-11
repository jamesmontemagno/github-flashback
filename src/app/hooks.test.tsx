import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCountUp } from './hooks.ts'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function Counter({ target, active }: { target: number; active: boolean }) {
  return <output>{useCountUp(target, active)}</output>
}

describe('useCountUp with reduced motion', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    // Never advance animation frames: reduced motion must not depend on them.
    vi.stubGlobal('requestAnimationFrame', () => 0)
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  it('shows the target immediately once active, and follows target changes', () => {
    act(() => root.render(<Counter target={42} active={false} />))
    expect(host.textContent).toBe('0')
    act(() => root.render(<Counter target={42} active />))
    expect(host.textContent).toBe('42')
    act(() => root.render(<Counter target={7} active />))
    expect(host.textContent).toBe('7')
  })
})
