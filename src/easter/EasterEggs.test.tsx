import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EasterEggs } from './EasterEggs.tsx'
import { KONAMI_SEQUENCE } from './sequence.ts'
import { resetNewYearGreeting } from './season.ts'
import { mockReducedMotion, stubAnimationFrames, stubCanvas } from './testUtils.ts'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root | null
let frames: ReturnType<typeof stubAnimationFrames>

const mount = async () => {
  root = createRoot(host)
  await act(async () => {
    root!.render(<EasterEggs route={{ name: 'landing' }} />)
  })
}

const unmount = async () => {
  await act(async () => {
    root?.unmount()
  })
  root = null
}

const press = async (key: string, init: KeyboardEventInit = {}, target: Element = document.body) => {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  })
}

const typeKonami = async (target?: Element, init?: KeyboardEventInit) => {
  for (const key of KONAMI_SEQUENCE) await press(key, init, target)
  await act(async () => {
    await vi.dynamicImportSettled()
  })
}

const status = () => document.querySelector('[role="status"]')?.textContent ?? ''
const confettiCanvas = () => document.querySelector('canvas.wr-egg-confetti')
const toast = () => document.querySelector('.wr-egg-toast')

const addFooterMark = () => {
  const footer = document.createElement('footer')
  footer.className = 'wr-footer'
  footer.innerHTML = '<img class="wr-invertocat" src="/wrapped/brand/GitHub_Invertocat_White.svg" alt="" />'
  document.body.appendChild(footer)
  return footer.querySelector('img') as HTMLImageElement
}

const click = async (element: Element, times = 1) => {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
  }
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  stubCanvas()
  frames = stubAnimationFrames()
  mockReducedMotion(false)
  resetNewYearGreeting()
  window.sessionStorage.clear()
})

afterEach(async () => {
  await unmount()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('EasterEggs', () => {
  it('renders nothing visible and does no work until something is triggered', async () => {
    await mount()
    expect(toast()).toBeNull()
    expect(confettiCanvas()).toBeNull()
    expect(frames.pending()).toBe(0)
    expect(status()).toBe('')
  })

  it('Konami code: announces politely, shows a toast and a click-through confetti canvas', async () => {
    await mount()
    await typeKonami()

    expect(document.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe('polite')
    expect(status()).toBe('You found the Konami code. Merge conflict resolved.')
    expect(toast()?.textContent).toContain('Merge conflict resolved.')
    const canvas = confettiCanvas() as HTMLCanvasElement
    expect(canvas).not.toBeNull()
    expect(canvas.style.pointerEvents).toBe('none')
    expect(canvas.getAttribute('aria-hidden')).toBe('true')
  })

  it('cleans the confetti canvas up by itself once the burst is over', async () => {
    await mount()
    await typeKonami()
    await act(async () => {
      frames.flush(400, 50)
    })
    expect(confettiCanvas()).toBeNull()
    expect(frames.pending()).toBe(0)
  })

  it('Esc dismisses the toast and the confetti', async () => {
    await mount()
    await typeKonami()
    await press('Escape')
    expect(toast()).toBeNull()
    expect(confettiCanvas()).toBeNull()
    expect(status()).toBe('')
    expect(frames.pending()).toBe(0)
  })

  it('under reduced motion shows only the toast', async () => {
    mockReducedMotion(true)
    await mount()
    await typeKonami()
    expect(toast()).not.toBeNull()
    expect(status()).toContain('Konami')
    expect(confettiCanvas()).toBeNull()
    expect(frames.pending()).toBe(0)
  })

  it('ignores the code while typing in a form control', async () => {
    await mount()
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    await typeKonami(input)
    expect(toast()).toBeNull()
    expect(confettiCanvas()).toBeNull()
  })

  it('ignores the code when a modifier key is held', async () => {
    await mount()
    await typeKonami(undefined, { ctrlKey: true })
    expect(toast()).toBeNull()
    await typeKonami(undefined, { metaKey: true })
    expect(toast()).toBeNull()
  })

  it('does not react to ordinary typing, arrow keys or Esc', async () => {
    await mount()
    for (const key of ['h', 'e', 'l', 'l', 'o', 'ArrowDown', 'ArrowUp', 'Escape', 'Tab']) await press(key)
    expect(toast()).toBeNull()
    expect(document.querySelector('.wr-mona')).toBeNull()
    expect(status()).toBe('')
  })

  it('the toast can be dismissed with its button', async () => {
    vi.useFakeTimers()
    mockReducedMotion(true)
    await mount()
    await typeKonami()
    const close = document.querySelector('.wr-egg-toast__close') as HTMLButtonElement
    expect(close.getAttribute('aria-label')).toBe('Dismiss message')
    await act(async () => {
      close.click()
    })
    await act(async () => {
      vi.advanceTimersByTime(300)
    })
    expect(toast()).toBeNull()
    expect(status()).toBe('')
  })

  it('the toast leaves by itself after a few seconds', async () => {
    vi.useFakeTimers()
    mockReducedMotion(true)
    await mount()
    await typeKonami()
    await act(async () => {
      vi.advanceTimersByTime(6600)
    })
    expect(toast()?.getAttribute('data-leaving')).toBe('true')
    await act(async () => {
      vi.advanceTimersByTime(300)
    })
    expect(toast()).toBeNull()
  })
})

describe('Mona cameo', () => {
  const cameo = () => document.querySelector('.wr-mona')
  const settle = () =>
    act(async () => {
      await vi.dynamicImportSettled()
    })

  it('appears after seven clicks on the footer Invertocat, hidden from assistive tech but announced', async () => {
    await mount()
    const mark = addFooterMark()
    await click(mark, 6)
    await settle()
    expect(cameo()).toBeNull()

    await click(mark)
    await settle()
    expect(cameo()?.getAttribute('aria-hidden')).toBe('true')
    expect(cameo()?.textContent).toContain('Merged! Thanks for stopping by.')
    expect(status()).toBe('Mona says: Merged! Thanks for stopping by.')
    expect(cameo()?.querySelector('canvas')).not.toBeNull()
  })

  it('retreats after about four seconds', async () => {
    vi.useFakeTimers()
    await mount()
    await click(addFooterMark(), 7)
    await settle()
    expect(cameo()).not.toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(3900)
    })
    expect(cameo()?.getAttribute('data-leaving')).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(200)
    })
    expect(cameo()?.getAttribute('data-leaving')).toBe('true')
    await act(async () => {
      vi.advanceTimersByTime(500)
    })
    expect(cameo()).toBeNull()
    expect(status()).toBe('')
  })

  it('does not count slow clicks or clicks elsewhere', async () => {
    vi.useFakeTimers()
    await mount()
    const mark = addFooterMark()
    for (let i = 0; i < 12; i++) {
      await click(mark)
      await act(async () => {
        vi.advanceTimersByTime(2000)
      })
    }
    await settle()
    expect(cameo()).toBeNull()

    const elsewhere = document.createElement('img')
    elsewhere.className = 'wr-invertocat'
    document.body.appendChild(elsewhere)
    await click(elsewhere, 7)
    await settle()
    expect(cameo()).toBeNull()
  })

  it('stops rapid presses on the logo from selecting the text around it', async () => {
    await mount()
    const mark = addFooterMark()
    const press = (detail: number) => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail })
      mark.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(press(1)).toBe(false)
    expect(press(2)).toBe(true)
    expect(press(3)).toBe(true)
  })

  it('under reduced motion stays still but still says hello', async () => {
    mockReducedMotion(true)
    await mount()
    await click(addFooterMark(), 7)
    await settle()
    expect(cameo()).not.toBeNull()
    expect(frames.pending()).toBe(0)
  })

  it('is also reachable from the keyboard by typing "mona"', async () => {
    await mount()
    for (const key of ['m', 'o', 'n', 'a']) await press(key)
    await settle()
    expect(cameo()).not.toBeNull()
  })

  it('Esc sends her away', async () => {
    await mount()
    await click(addFooterMark(), 7)
    await settle()
    await press('Escape')
    expect(cameo()).toBeNull()
    expect(frames.pending()).toBe(0)
  })
})

describe('new year greeting', () => {
  it('shows once, after a short pause, on Dec 31 / Jan 1 and never again that session', async () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 1, 12, 0), toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    await mount()
    expect(toast()).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(1300)
      await vi.dynamicImportSettled()
    })
    expect(toast()?.textContent).toContain('Happy New Year!')
    expect(status()).toContain('Happy New Year!')
    expect(confettiCanvas()).not.toBeNull()

    await unmount()
    await mount()
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(toast()).toBeNull()
  })

  it('under reduced motion it is a toast only', async () => {
    mockReducedMotion(true)
    vi.useFakeTimers({ now: new Date(2026, 11, 31, 9, 0), toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    await mount()
    await act(async () => {
      vi.advanceTimersByTime(1300)
    })
    expect(toast()?.textContent).toContain("New Year's Eve")
    expect(confettiCanvas()).toBeNull()
  })

  it('does nothing on an ordinary day', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 3, 12, 0), toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    await mount()
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(toast()).toBeNull()
    expect(window.sessionStorage.length).toBe(0)
  })
})

describe('teardown and console', () => {
  it('leaves no canvas, cameo, toast or listeners behind after unmount', async () => {
    const live = new Map<string, number>()
    const track = (target: EventTarget, add: boolean) => {
      const original = (add ? target.addEventListener : target.removeEventListener).bind(target)
      return vi
        .spyOn(target, add ? 'addEventListener' : 'removeEventListener')
        .mockImplementation((type: string, listener: unknown, options?: unknown) => {
          if (['keydown', 'click', 'mousedown', 'resize'].includes(type)) {
            const label = `${target === window ? 'window' : 'document'}:${type}`
            live.set(label, (live.get(label) ?? 0) + (add ? 1 : -1))
          }
          return original(type, listener as EventListener, options as AddEventListenerOptions)
        })
    }
    track(window, true)
    track(window, false)
    track(document, true)
    track(document, false)

    await mount()
    await typeKonami()
    await click(addFooterMark(), 7)
    await act(async () => {
      await vi.dynamicImportSettled()
    })
    await typeKonami()
    expect(confettiCanvas()).not.toBeNull()

    await unmount()
    expect(document.querySelector('canvas')).toBeNull()
    expect(document.querySelector('.wr-mona')).toBeNull()
    expect(toast()).toBeNull()
    expect(frames.pending()).toBe(0)
    expect([...live.entries()].filter(([, balance]) => balance !== 0)).toEqual([])
  })

  it('stays quiet in the console under test', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    await mount()
    expect(info).not.toHaveBeenCalled()
  })
})
