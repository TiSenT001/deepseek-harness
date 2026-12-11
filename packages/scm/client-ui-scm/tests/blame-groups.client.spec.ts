import { describe, expect, it } from 'vitest'
import { blameGroups } from '../src/client/layout.ts'
import type { ScmBlame, ScmBlameLine } from '@deepseek-ai/dsh-scm/types'

function line(lineNumber: number, commit: string, author = 'Ada'): ScmBlameLine {
  return { line: lineNumber, commit, short: commit.slice(0, 7), author, time: 1_700_000_000_000, text: `line ${lineNumber}` }
}

function blameOf(lines: readonly ScmBlameLine[]): ScmBlame {
  return { path: 'src/a.ts', revision: 'HEAD', lines, truncated: false }
}

describe('blameGroups', () => {
  it('collapses consecutive lines of one commit into a single group', () => {
    const groups = blameGroups(blameOf([line(1, 'aaaa'), line(2, 'aaaa'), line(3, 'aaaa')]))
    expect(groups).toHaveLength(1)
    expect(groups[0]?.lines.map(entry => entry.line)).toEqual([1, 2, 3])
  })

  it('keeps interleaved commits in separate groups, file order preserved', () => {
    const groups = blameGroups(blameOf([line(1, 'aaaa'), line(2, 'bbbb'), line(3, 'aaaa')]))
    expect(groups.map(group => group.commit)).toEqual(['aaaa', 'bbbb', 'aaaa'])
    expect(groups.map(group => group.lines.length)).toEqual([1, 1, 1])
  })

  it('takes the group identity from its first line', () => {
    const groups = blameGroups(blameOf([line(4, 'bbbb', 'Grace'), line(5, 'bbbb')]))
    expect(groups[0]?.short).toBe('bbbb')
    expect(groups[0]?.author).toBe('Grace')
    expect(groups[0]?.time).toBe(1_700_000_000_000)
  })

  it('returns no groups for an empty listing', () => {
    expect(blameGroups(blameOf([]))).toEqual([])
  })
})
