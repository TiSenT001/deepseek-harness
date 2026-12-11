import { describe, expect, it } from 'vitest'
import type { ScmCommit } from '@deepseek-ai/dsh-scm/types'
import { branchPaneOverlays, graphGeometry, laneAtViewportCenter, laneChipLabel, laneTipChip, laneTipChipX, layoutTimeline, timelineDateBands, timelineDateLabel, verticalLaneChars, verticalLaneLabel, verticalTimelineDateBands } from '../src/client/layout.ts'

describe('graphGeometry', () => {
  it('keeps the vertical plot clear of its fixed header and left date axis', () => {
    const geo = graphGeometry({ vertical: true, zoom: 1, lanes: 3, columns: 10 })
    expect(geo.laneW).toBeGreaterThanOrEqual(48)
    expect(geo.padX).toBe(64)
    expect(geo.laneX(0)).toBeGreaterThan(geo.padX - 10)
    expect(geo.padTop).toBe(16)
    expect(geo.timeY(0)).toBe(16 + geo.rowH / 2)
  })

  it('spaces vertical lanes so neighboring header chips do not overlap', () => {
    const geo = graphGeometry({ vertical: true, zoom: 1, lanes: 5, columns: 20 })
    expect(geo.laneX(1) - geo.laneX(0)).toBe(geo.laneW)
    expect(geo.width).toBe(geo.padX + 5 * geo.laneW + 24)
    expect(geo.height).toBe(geo.padTop + 20 * geo.rowH + 16)
  })

  it('reserves horizontal clearance for the fixed right-edge labels', () => {
    const geo = graphGeometry({ vertical: false, zoom: 1, lanes: 4, columns: 30 })
    expect(geo.padX).toBe(24)
    expect(geo.padTop).toBe(16)
    expect(geo.width).toBe(24 * 2 + 30 * geo.colW + 184)
    expect(geo.height).toBe(16 * 2 + 4 * geo.rowH)
    expect(geo.laneY(0)).toBe(16 + geo.rowH / 2)
    expect(geo.timeX(0)).toBe(24)
  })

  it('clamps zoom so rows and lanes never collapse below readable sizes', () => {
    const geo = graphGeometry({ vertical: true, zoom: 0.01, lanes: 1, columns: 1 })
    expect(geo.rowH).toBe(18)
    expect(geo.colW).toBe(10)
    expect(geo.laneW).toBe(48)
  })

  it('scales rows and lanes up with zoom', () => {
    const geo = graphGeometry({ vertical: true, zoom: 1.6, lanes: 1, columns: 1 })
    expect(geo.rowH).toBe(48)
    expect(geo.laneW).toBe(102)
  })

  it('still measures a graph with no lanes or commits loaded', () => {
    const geo = graphGeometry({ vertical: true, zoom: 1, lanes: 0, columns: 0 })
    expect(geo.width).toBeGreaterThan(0)
    expect(geo.height).toBeGreaterThan(0)
    expect(geo.laneX(0)).toBe(geo.padX + geo.laneW / 2)
  })
})

describe('laneAtViewportCenter', () => {
  it('finds the lane at the vertical center of the viewport', () => {
    expect(laneAtViewportCenter({ scrollTop: 90, viewportHeight: 120, lanes: 8, rowH: 30, padTop: 16 })).toBe(4)
  })

  it('clamps overscroll and oversized viewports to the rendered lanes', () => {
    expect(laneAtViewportCenter({ scrollTop: -20, viewportHeight: 30, lanes: 3, rowH: 30, padTop: 16 })).toBe(0)
    expect(laneAtViewportCenter({ scrollTop: 0, viewportHeight: 600, lanes: 3, rowH: 30, padTop: 16 })).toBe(2)
  })

  it('returns no lane for an empty graph', () => {
    expect(laneAtViewportCenter({ scrollTop: 0, viewportHeight: 120, lanes: 0, rowH: 30, padTop: 16 })).toBeNull()
  })
})

describe('laneChipLabel', () => {
  it('keeps labels that fit', () => {
    expect(laneChipLabel('main', 64)).toBe('main')
  })

  it('truncates long labels with an ellipsis', () => {
    const label = laneChipLabel('feature/very-long-branch-name', 64)
    expect(label.endsWith('…')).toBe(true)
    expect(label.length).toBeLessThan('feature/very-long-branch-name'.length)
  })

  it('always shows at least four characters', () => {
    expect(laneChipLabel('abcdefgh', 48)).toBe('abc…')
  })
})

describe('laneTipChip', () => {
  it('shows the branch name and abbreviated head together', () => {
    const chip = laneTipChip('main', '1234567890123456789012345678901234567890')
    expect(chip.text).toBe('main · 1234567')
    expect(chip.width).toBe(156)
  })

  it('truncates the branch name without dropping the head', () => {
    const chip = laneTipChip('feature/a-very-long-branch-name-that-keeps-going', '1234567890123456789012345678901234567890')
    expect(chip.text).toContain('…')
    expect(chip.text.endsWith(' · 1234567')).toBe(true)
    expect(chip.width).toBeLessThanOrEqual(220)
  })
})

describe('laneTipChipX', () => {
  it('sits just right of the node while there is room', () => {
    expect(laneTipChipX(100, 120, 600)).toBe(109)
  })

  it('pulls a chip left instead of overflowing the graph edge', () => {
    expect(laneTipChipX(520, 120, 600)).toBe(471)
  })

  it('never places a chip past the left margin', () => {
    expect(laneTipChipX(4, 900, 600)).toBe(12)
  })
})

describe('branchPaneOverlays', () => {
  it('keeps the branch pane inline while the row still fits it', () => {
    expect(branchPaneOverlays(1200)).toBe(false)
    expect(branchPaneOverlays(760)).toBe(false)
  })

  it('floats the branch pane once the graph would be squeezed', () => {
    expect(branchPaneOverlays(759)).toBe(true)
    expect(branchPaneOverlays(420)).toBe(true)
  })

  it('stays inline before the first measurement', () => {
    expect(branchPaneOverlays(0)).toBe(false)
  })
})

describe('timelineDateBands', () => {
  it('groups consecutive commit columns by local day and alternates their backgrounds', () => {
    const nodes = [
      { commit: { ...commit('a', []), time: new Date(2026, 0, 2, 12).getTime() }, x: 0, y: 0 },
      { commit: { ...commit('b', []), time: new Date(2026, 0, 2, 8).getTime() }, x: 1, y: 0 },
      { commit: { ...commit('c', []), time: new Date(2026, 0, 1, 20).getTime() }, x: 2, y: 0 },
    ]
    const bands = timelineDateBands(nodes, 26, 24)
    expect(bands.map(band => band.key)).toEqual(['2026-01-02', '2026-01-01'])
    expect(bands.map(band => band.tone)).toEqual([0, 1])
    expect(bands[0]).toMatchObject({ x: 11, width: 52 })
    expect(bands[1]).toMatchObject({ x: 63, width: 26 })
  })

  it('aligns vertical day bands with commit rows and alternates their backgrounds', () => {
    const nodes = [
      { commit: { ...commit('a', []), time: new Date(2026, 0, 2, 12).getTime() }, x: 0, y: 0 },
      { commit: { ...commit('b', []), time: new Date(2026, 0, 2, 8).getTime() }, x: 1, y: 0 },
      { commit: { ...commit('c', []), time: new Date(2026, 0, 1, 20).getTime() }, x: 2, y: 0 },
    ]
    const bands = verticalTimelineDateBands(nodes, 30, 16)
    expect(bands.map(band => band.key)).toEqual(['2026-01-02', '2026-01-01'])
    expect(bands.map(band => band.tone)).toEqual([0, 1])
    expect(bands[0]).toMatchObject({ y: 16, height: 60 })
    expect(bands[1]).toMatchObject({ y: 76, height: 30 })
  })

  it('returns no bands without plotted commits', () => {
    expect(timelineDateBands([], 26, 24)).toEqual([])
    expect(verticalTimelineDateBands([], 30, 16)).toEqual([])
  })

  it('shortens date labels before they can cross into an adjacent band', () => {
    const band = { key: '2026-01-02', label: '2026/01/02' }
    expect(timelineDateLabel({ ...band, width: 66 })).toBe('2026/01/02')
    expect(timelineDateLabel({ ...band, width: 65 })).toBe('01-02')
    expect(timelineDateLabel({ ...band, width: 40 })).toBe('02')
    expect(timelineDateLabel({ ...band, width: 25 })).toBe('')
  })

  it('accounts for full-width characters in localized date labels', () => {
    const band = { key: '2026-01-02', label: '2026年1月2日', width: 66 }
    expect(timelineDateLabel(band)).toBe('01-02')
  })

  it('fits typical branch names in the vertical header', () => {
    expect(verticalLaneChars()).toBe(24)
    expect(verticalLaneLabel('master')).toBe('master')
    expect(verticalLaneLabel('feat/refactor-pack')).toBe('feat/refactor-pack')
    expect(verticalLaneLabel('fork/feat/json-dep-graph')).toBe('fork/feat/json-dep-graph')
  })

  it('keeps long branch names distinguishable in the vertical header', () => {
    const warmup = verticalLaneLabel('master-obsidian-graph-warmup')
    const follow = verticalLaneLabel('master-obsidian-graph-camera-follow')
    expect(warmup).not.toBe(follow)
    expect(warmup).toBe('master-obsidian-graph-w…')
    expect(follow).toBe('master-obsidian-graph-c…')
  })
})

function commit(id: string, parents: string[]): ScmCommit {
  return {
    id,
    short: id.slice(0, 7),
    parents,
    author: 'A',
    email: 'a@example.com',
    time: 0,
    subject: id,
    refs: [],
  }
}

describe('layoutTimeline merge edges', () => {
  it('separates the merge parent and retains the side-branch parent link', () => {
    const layout = layoutTimeline(
      [
        commit('merge', ['main1', 'side1']),
        commit('side1', ['base']),
        commit('main1', ['base']),
        commit('base', []),
      ],
      [{ key: 'local:main', head: 'merge' }],
    )
    const merges = layout.edges.filter(edge => edge.merge)
    expect(merges).toHaveLength(1)
    expect(merges[0]).toMatchObject({ fromX: 0, fromY: 0, toX: 1, toY: 1 })
    expect(layout.edges.find(edge => !edge.merge && edge.fromY !== edge.toY))
      .toMatchObject({ fromX: 1, fromY: 1, toX: 3, toY: 0 })
    expect(layout.lanes).toBe(2)
    expect(layout.edges.filter(edge => !edge.merge)).toHaveLength(3)
  })

  it('keeps a listed side branch on its own lane when its head is merged', () => {
    const layout = layoutTimeline(
      [
        commit('merge', ['main1', 'side1']),
        commit('side1', ['base']),
        commit('main1', ['base']),
        commit('base', []),
      ],
      [
        { key: 'local:main', head: 'merge' },
        { key: 'local:side', head: 'side1' },
      ],
    )
    expect(layout.nodes.find(node => node.commit.id === 'side1')).toMatchObject({ y: 1 })
    expect(layout.edges.find(edge => edge.merge)).toMatchObject({ fromY: 0, toY: 1 })
    expect(layout.lanes).toBe(2)
  })

  it('keeps an unplaced merge parent on the merge row', () => {
    const layout = layoutTimeline(
      [commit('merge', ['main1', 'unknown'])],
      [{ key: 'local:main', head: 'merge' }],
    )
    expect(layout.edges.find(edge => edge.merge)).toMatchObject({ fromX: 0, toX: 1, toY: 0 })
  })

  it('hides merge commits and links their history through the first parent', () => {
    const layout = layoutTimeline(
      [
        commit('merge', ['main1', 'side1']),
        commit('side1', ['base']),
        commit('main1', ['base']),
        commit('base', []),
      ],
      [{ key: 'local:main', head: 'merge' }],
      { hideMerges: true },
    )
    expect(layout.nodes.map(node => node.commit.id)).toEqual(['side1', 'main1', 'base'])
    expect(layout.columns).toBe(3)
    expect(layout.edges.some(edge => edge.merge)).toBe(false)
    expect(layout.edges).toHaveLength(2)
  })
})
