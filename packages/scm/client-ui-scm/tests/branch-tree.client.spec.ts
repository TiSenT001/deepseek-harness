import { describe, expect, it } from 'vitest'
import { branchTreeRows } from '../src/client/layout.ts'
import type { BranchTreeLeaf } from '../src/client/layout.ts'

function leaf(label: string, remote = false): BranchTreeLeaf {
  return { key: `${remote ? 'remote' : 'local'}:${label}`, label, remote }
}

describe('branchTreeRows', () => {
  it('lists flat branches under one scope row, local first, grouping remotes by name', () => {
    const rows = branchTreeRows([leaf('main'), leaf('dev'), leaf('origin/main', true)], [])
    expect(rows.map(row => `${row.kind}:${row.label}:${row.depth}`)).toEqual([
      'folder:local:0',
      'branch:main:1',
      'branch:dev:1',
      'folder:remote:0',
      'folder:origin:1',
      'branch:origin/main:2',
    ])
  })

  it('groups slash-separated names into folders', () => {
    const rows = branchTreeRows([leaf('feature/a'), leaf('feature/b'), leaf('feature/deep/c')], [])
    expect(rows.map(row => `${row.kind}:${row.label}:${row.depth}`)).toEqual([
      'folder:local:0',
      'folder:feature:1',
      'branch:feature/a:2',
      'branch:feature/b:2',
      'folder:deep:2',
      'branch:feature/deep/c:3',
    ])
  })

  it('hides the subtree of a collapsed folder but keeps its row', () => {
    const rows = branchTreeRows([leaf('feature/a'), leaf('feature/b'), leaf('main')], ['folder:local:feature'])
    expect(rows.map(row => row.label)).toEqual(['local', 'feature', 'main'])
    expect(rows.find(row => row.label === 'feature')?.collapsed).toBe(true)
  })

  it('collapsing a scope hides every branch of that scope', () => {
    const rows = branchTreeRows([leaf('main'), leaf('origin/main', true)], ['scope:remote'])
    expect(rows.map(row => row.label)).toEqual(['local', 'main', 'remote'])
  })

  it('counts the branches inside each folder', () => {
    const rows = branchTreeRows([leaf('feature/a'), leaf('feature/deep/b'), leaf('main')], [])
    expect(rows.find(row => row.label === 'feature')?.count).toBe(2)
    expect(rows.find(row => row.label === 'local')?.count).toBe(3)
    expect(rows.find(row => row.label === 'main')?.count).toBe(0)
  })

  it('keeps the caller order so the current branch stays first', () => {
    const rows = branchTreeRows([leaf('zeta'), leaf('alpha')], [])
    expect(rows.filter(row => row.kind === 'branch').map(row => row.label)).toEqual(['zeta', 'alpha'])
  })

  it('returns nothing for no branches', () => {
    expect(branchTreeRows([], [])).toEqual([])
  })
})
