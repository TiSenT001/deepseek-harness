import { describe, expect, it } from 'vitest'
import { toUnifiedRows } from '../src/client/DiffView.tsx'

const PATCH = [
  'diff --git a/src/a.ts b/src/a.ts',
  'index 1111111..2222222 100644',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -3,3 +3,3 @@ const x = 1',
  ' keep',
  '-old line',
  '+new line',
  ' tail',
].join('\n')

describe('toUnifiedRows', () => {
  it('numbers context and added lines from the hunk header', () => {
    const rows = toUnifiedRows(PATCH)
    const lines = rows.filter(row => row.kind === 'line')
    expect(lines.map(row => row.kind === 'line' ? [row.text, row.oldNo, row.newNo] : [])).toEqual([
      [' keep', 3, 3],
      ['-old line', 4, null],
      ['+new line', null, 4],
      [' tail', 5, 5],
    ])
  })

  it('keeps the hunk header and the new file path as header rows', () => {
    const rows = toUnifiedRows(PATCH)
    const headers = rows.filter(row => row.kind === 'header').map(row => row.text)
    expect(headers).toContain('src/a.ts')
    expect(headers).toContain('@@ -3,3 +3,3 @@ const x = 1')
    // --- / +++ / index lines are redundant with the diff header and stay out.
    expect(headers.some(text => text.startsWith('---') || text.startsWith('+++') || text.startsWith('index'))).toBe(false)
  })

  it('tracks the file of every line for line-comment anchors', () => {
    const rows = toUnifiedRows(PATCH)
    for (const row of rows) {
      if (row.kind === 'line') expect(row.file).toBe('src/a.ts')
    }
  })

  it('numbers added lines across hunks without resetting to zero', () => {
    const patch = [
      'diff --git a/f b/f',
      '@@ -1,1 +1,1 @@',
      '-a',
      '+b',
      '@@ -9,1 +9,1 @@',
      '-c',
      '+d',
    ].join('\n')
    const rows = toUnifiedRows(patch)
    const lines = rows.filter(row => row.kind === 'line')
    expect(lines.map(row => row.kind === 'line' ? [row.oldNo, row.newNo] : [])).toEqual([
      [1, null],
      [null, 1],
      [9, null],
      [null, 9],
    ])
  })

  it('surfaces rename and mode metadata instead of dropping it', () => {
    const patch = [
      'diff --git a/old.txt b/new.txt',
      'similarity index 92%',
      'rename from old.txt',
      'rename to new.txt',
      'old mode 100644',
      'new mode 100755',
    ].join('\n')
    const headers = toUnifiedRows(patch).filter(row => row.kind === 'header').map(row => row.text)
    expect(headers).toEqual(['new.txt', 'similarity index 92%', 'rename from old.txt', 'rename to new.txt', 'old mode 100644', 'new mode 100755'])
  })

  it('surfaces the binary notice instead of rendering an empty patch', () => {
    const patch = ['diff --git a/bin.dat b/bin.dat', 'index 111..222 100644', 'Binary files a/bin.dat and b/bin.dat differ'].join('\n')
    const rows = toUnifiedRows(patch)
    expect(rows.some(row => row.kind === 'header' && row.text === 'Binary files a/bin.dat and b/bin.dat differ')).toBe(true)
  })

  it('skips the no-newline marker without shifting line numbers', () => {
    const patch = [
      'diff --git a/f b/f',
      '@@ -1,2 +1,2 @@',
      '-a',
      '\\ No newline at end of file',
      '+b',
      '\\ No newline at end of file',
      ' tail',
    ].join('\n')
    const lines = toUnifiedRows(patch).filter(row => row.kind === 'line')
    expect(lines.map(row => row.kind === 'line' ? [row.text, row.oldNo, row.newNo] : [])).toEqual([
      ['-a', 1, null],
      ['+b', null, 1],
      [' tail', 2, 2],
    ])
  })

  it('parses paths containing spaces from the diff header', () => {
    const patch = ['diff --git a/my dir/a file.ts b/my dir/a file.ts', '@@ -1,1 +1,1 @@', '-x', '+y'].join('\n')
    const rows = toUnifiedRows(patch)
    const header = rows.find(row => row.kind === 'header')
    expect(header?.text).toBe('my dir/a file.ts')
    const line = rows.find(row => row.kind === 'line')
    expect(line?.kind === 'line' && line.file).toBe('my dir/a file.ts')
  })

  it('returns no rows for an empty patch', () => {
    expect(toUnifiedRows('')).toEqual([])
  })
})
