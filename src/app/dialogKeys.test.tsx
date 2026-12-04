// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { trapDialogTabKeyDown } from './dialogKeys.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Fixture() {
  return (
    <dialog open onKeyDown={trapDialogTabKeyDown}>
      <button id="first" type="button">First</button>
      <button id="last" type="button">Last</button>
    </dialog>
  )
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Fixture />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function pressTab(id: string, shiftKey = false) {
  const button = host.querySelector<HTMLButtonElement>(`#${id}`)!
  button.focus()
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
  act(() => button.dispatchEvent(event))
  return event.defaultPrevented
}

describe('modal dialog Tab boundaries', () => {
  it('wraps forward from the last focusable control to the first', () => {
    expect(pressTab('last')).toBe(true)
    expect(document.activeElement?.id).toBe('first')
  })

  it('wraps backward from the first focusable control to the last', () => {
    expect(pressTab('first', true)).toBe(true)
    expect(document.activeElement?.id).toBe('last')
  })
})
