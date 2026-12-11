import { describe, expect, it } from 'vitest'
import { parseBlame } from '../src/repo.ts'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

/** Porcelain fixture: metadata only at each commit's first sighting. */
const SAMPLE = [
  `${A} 1 1 2`,
  'author Ada',
  'author-mail <ada@example.com>',
  'author-time 1700000000',
  'author-tz +0800',
  'committer Ada',
  'committer-mail <ada@example.com>',
  'committer-time 1700000000',
  'committer-tz +0800',
  'summary first',
  'boundary',
  'filename f.ts',
  '\tline one',
  `${A} 2 2`,
  '\tline two',
  `${B} 3 3`,
  'author Grace',
  'author-mail <grace@example.com>',
  'author-time 1700000100',
  'author-tz +0800',
  'committer Grace',
  'committer-mail <grace@example.com>',
  'committer-time 1700000100',
  'committer-tz +0800',
  'summary second',
  'previous cccccccccccccccccccccccccccccccccccccccc f-old.ts',
  'filename f.ts',
  '\tline three',
  `${A} 4 4`,
  '\tline four',
  '',
].join('\n')

describe('parseBlame', () => {
  it('attributes every line and reuses commit metadata across groups', () => {
    const blame = parseBlame(SAMPLE, 'f.ts', 'HEAD', 100)
    expect(blame.lines.map(line => [line.line, line.commit, line.author, line.text])).toEqual([
      [1, A, 'Ada', 'line one'],
      [2, A, 'Ada', 'line two'],
      [3, B, 'Grace', 'line three'],
      [4, A, 'Ada', 'line four'],
    ])
    expect(blame.lines[0]?.time).toBe(1_700_000_000_000)
    expect(blame.lines[0]?.short).toBe(A.slice(0, 7))
    expect(blame.truncated).toBe(false)
    expect(blame.path).toBe('f.ts')
    expect(blame.revision).toBe('HEAD')
  })

  it('truncates at the line bound', () => {
    const blame = parseBlame(SAMPLE, 'f.ts', 'HEAD', 2)
    expect(blame.lines).toHaveLength(2)
    expect(blame.truncated).toBe(true)
  })

  it('parses an empty listing', () => {
    const blame = parseBlame('', 'f.ts', 'HEAD', 100)
    expect(blame.lines).toEqual([])
    expect(blame.truncated).toBe(false)
  })
})
