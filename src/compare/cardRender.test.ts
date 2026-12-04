import { describe, expect, it } from 'vitest'
import { imageSizes } from '../render/index.ts'
import { allStatsGroups, compareCardDims, compareCardRows } from './cardRender.ts'
import { person, stat } from './testing.ts'
import { compareVerdict } from './verdict.ts'

describe('all-stats compare card', () => {
  it('shows every row with data on either side and drops empty sections', () => {
    const verdict = compareVerdict(person({ login: 'mona', yoy: null }), person({ login: 'hubot', yoy: null }))
    expect(allStatsGroups(verdict).map((g) => g.group)).toEqual(['output', 'collab', 'rhythm', 'style'])
    const ids = compareCardRows('all-stats', verdict).map((r) => r.id)
    expect(ids).toEqual(verdict.rows.filter((r) => r.a.available || r.b.available).map((r) => r.id))
    expect(ids).not.toContain('yoy')
    expect(ids.length).toBeGreaterThan(compareCardRows('square', verdict).length)
  })

  it('keeps a row when only one side has it, including the Copilot section', () => {
    const verdict = compareVerdict(
      person({ login: 'mona', yoy: 0.2, copilot: { detected: true, codingAgentPrs: stat(4), codingAgentPrsMerged: stat(3) } }),
      person({ login: 'hubot', yoy: null }),
    )
    const groups = allStatsGroups(verdict)
    expect(groups.find((g) => g.group === 'style')?.rows.map((r) => r.id)).toContain('yoy')
    expect(groups.find((g) => g.group === 'copilot')?.rows.map((r) => r.id)).toEqual(['copilot-agent-prs', 'copilot-coauthored'])
  })

  it('grows taller with more rows while the fixed sizes keep their dimensions', () => {
    const fewer = compareVerdict(person({ yoy: null }), person({ yoy: null }))
    const more = compareVerdict(person({ yoy: 0.2, copilot: { detected: true, codingAgentPrs: stat(4) } }), person({ yoy: null }))
    const short = compareCardDims('all-stats', fewer)
    const long = compareCardDims('all-stats', more)
    expect(short.width).toBe(1080)
    expect(short.height).toBeGreaterThan(short.width * 2)
    expect(long.height).toBeGreaterThan(short.height)
    expect(compareCardDims('square', more)).toEqual({ width: imageSizes.square.width, height: imageSizes.square.height })
    expect(compareCardDims('landscape', more)).toEqual({ width: imageSizes.landscape.width, height: imageSizes.landscape.height })
  })
})
