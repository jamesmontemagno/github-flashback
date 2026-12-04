// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onRadioGroupKeyDown, radioTabIndex } from './radioGroup.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const outer = vi.fn()

function Group() {
  const [value, setValue] = useState('b')
  return (
    <div onKeyDown={outer}>
      <div role="radiogroup" aria-label="Pick" onKeyDown={onRadioGroupKeyDown}>
        {['a', 'b', 'c', 'd'].map((id) => (
          <button key={id} type="button" role="radio" id={id} aria-checked={value === id} tabIndex={radioTabIndex(value === id)} disabled={id === 'c'} onClick={() => setValue(id)}>
            {id}
          </button>
        ))}
      </div>
    </div>
  )
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Group />))
  outer.mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const press = (id: string, key: string) => {
  const el = host.querySelector<HTMLElement>(`#${id}`)!
  el.focus()
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

const checked = () => host.querySelector('[aria-checked="true"]')?.id

describe('radio group keyboard model', () => {
  it('makes only the selected radio a tab stop', () => {
    const stops = Array.from(host.querySelectorAll('button')).filter((b) => b.tabIndex === 0)
    expect(stops.map((b) => b.id)).toEqual(['b'])
  })

  it('moves focus and selection with arrows, skipping disabled radios and wrapping', () => {
    press('b', 'ArrowRight')
    expect(checked()).toBe('d')
    expect(document.activeElement?.id).toBe('d')
    press('d', 'ArrowRight')
    expect(checked()).toBe('a')
    press('a', 'ArrowLeft')
    expect(checked()).toBe('d')
    press('d', 'ArrowUp')
    expect(checked()).toBe('b')
    press('b', 'ArrowDown')
    expect(checked()).toBe('d')
  })

  it('jumps with Home and End', () => {
    press('b', 'End')
    expect(checked()).toBe('d')
    press('d', 'Home')
    expect(checked()).toBe('a')
  })

  it('keeps handled keys from reaching ancestor key handlers and ignores others', () => {
    press('b', 'ArrowRight')
    expect(outer).not.toHaveBeenCalled()
    press('d', 'Tab')
    press('d', 'a')
    expect(outer).toHaveBeenCalledTimes(2)
    expect(checked()).toBe('d')
  })
})
