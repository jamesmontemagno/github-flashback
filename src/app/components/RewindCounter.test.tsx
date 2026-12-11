import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RewindCounter } from './RewindCounter.tsx'

describe('RewindCounter', () => {
  it('shows the rewinding date for the progress and hides itself from assistive tech', () => {
    const start = renderToStaticMarkup(<RewindCounter fraction={0} year={2025} />)
    expect(start).toContain('aria-hidden="true"')
    expect(start).toContain('DEC 31')
    expect(start).toContain('2025')
    expect(renderToStaticMarkup(<RewindCounter fraction={1} year={2025} />)).toContain('JAN 01')
  })
})
