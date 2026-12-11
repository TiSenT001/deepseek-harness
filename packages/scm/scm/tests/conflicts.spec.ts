import { describe, expect, it } from 'vitest'
import type { Git } from '../src/git.ts'
import { readSnapshot, resolveConflict } from '../src/repo.ts'

/**
 * Fake Git runner that answers by command prefix and records every call.
 * @param responses - canned output per command prefix.
 * @param calls - array receiving each command line.
 * @returns the runner.
 */
function runner(
  responses: Record<string, { code?: number; stdout?: string }>,
  calls: string[],
): Git {
  return async (args) => {
    const line = args.join(' ')
    calls.push(line)
    const match = Object.keys(responses).find(prefix => line.startsWith(prefix))
    if (match === undefined) throw new Error(`unexpected git call: ${line}`)
    const { code = 0, stdout = '' } = responses[match]!
    return { code, stdout, stderr: '' }
  }
}

const LIMITS = { maxCommits: 50, maxDiffBytes: 100_000 }

/** Porcelain `u` entry of one unmerged path. */
function unmerged(xy: string, path: string): string {
  return `u ${xy} N... 100644 100644 100644 100644 ${'a'.repeat(40)} ${'b'.repeat(40)} ${'c'.repeat(40)} ${path}\u0000`
}

/** Canned reads that describe a conflicted checkout in a merge. */
function snapshotReads(status: string): Record<string, { code?: number; stdout?: string }> {
  return {
    'rev-parse --show-toplevel': { stdout: '/repo\n' },
    'symbolic-ref --quiet --short HEAD': { stdout: 'main\n' },
    'rev-parse HEAD': { stdout: `${'d'.repeat(40)}\n` },
    'rev-parse --abbrev-ref --symbolic-full-name': { stdout: 'fork/main\n' },
    'rev-parse -q --verify': { stdout: '' },
    'rev-list --left-right --count': { stdout: '0\t0\n' },
    'remote get-url origin': { stdout: 'git@github.com:acme/app.git\n' },
    'for-each-ref': { stdout: '' },
    'branch -a --merged': { stdout: '' },
    'log --all': { stdout: '' },
    'status --porcelain=v2': { stdout: status },
    'merge-base HEAD MERGE_HEAD': { stdout: `${'e'.repeat(40)}\n` },
    [`diff --name-status -M --diff-filter=R -z ${'e'.repeat(40)} HEAD`]: { stdout: '' },
    [`diff --name-status -M --diff-filter=R -z ${'e'.repeat(40)} MERGE_HEAD`]: { stdout: '' },
    'rev-list HEAD..fork/main --max-count=50': { stdout: '' },
  }
}

describe('readSnapshot conflicts', () => {
  it('names the unmerged state of a delete conflict', async () => {
    const calls: string[] = []
    const git = runner(snapshotReads(unmerged('UD', 'a.txt')), calls)
    const snapshot = await readSnapshot(git, LIMITS)
    expect(snapshot).toMatchObject({
      ok: true,
      conflicts: [{ path: 'a.txt', kind: 'deleted-by-them', move: null }],
    })
  })

  it('attaches the rename the other side made of a conflicted path', async () => {
    const calls: string[] = []
    const reads = snapshotReads(unmerged('UU', 'b.txt'))
    reads[`diff --name-status -M --diff-filter=R -z ${'e'.repeat(40)} MERGE_HEAD`] = {
      stdout: 'R090\u0000a.txt\u0000b.txt\u0000',
    }
    const snapshot = await readSnapshot(runner(reads, calls), LIMITS)
    expect(snapshot).toMatchObject({
      ok: true,
      conflicts: [{ path: 'b.txt', kind: 'both-modified', move: { path: 'a.txt', by: 'theirs' } }],
    })
  })

  it('marks a conflicted path as the target of our own rename', async () => {
    const calls: string[] = []
    const reads = snapshotReads(unmerged('UU', 'b.txt'))
    reads[`diff --name-status -M --diff-filter=R -z ${'e'.repeat(40)} HEAD`] = {
      stdout: 'R050\u0000a.txt\u0000b.txt\u0000',
    }
    const snapshot = await readSnapshot(runner(reads, calls), LIMITS)
    expect(snapshot).toMatchObject({
      ok: true,
      conflicts: [{ path: 'b.txt', kind: 'both-modified', move: { path: 'a.txt', by: 'ours' } }],
    })
  })

  it('skips rename detection when nothing is conflicted', async () => {
    const calls: string[] = []
    const reads = snapshotReads('1 .M N... 100644 100644 100644 100644 aaa bbb README.md\u0000')
    const snapshot = await readSnapshot(runner(reads, calls), LIMITS)
    expect(snapshot).toMatchObject({ ok: true, conflicts: [] })
    expect(calls.some(call => call.startsWith('merge-base'))).toBe(false)
  })
})

describe('readSnapshot branch heads', () => {
  const a = 'a'.repeat(40)
  const b = 'b'.repeat(40)
  const c = 'c'.repeat(40)
  const row = (id: string, parent: string, author: string): string =>
    [id, parent, author, `${author.toLowerCase()}@example.com`, '1794000000', `subject ${id.slice(0, 1)}`, ''].join('\x1f')

  it('appends branch heads omitted by the main-history cutoff', async () => {
    const calls: string[] = []
    const reads = snapshotReads('')
    reads['for-each-ref'] = { stdout: [
      `refs/heads/main\t${a}\t\t*\tAda\t1794000000\tcurrent`,
      `refs/remotes/fork/old\t${c}\t\t\tOld\t1794000000\told`,
    ].join('\n') }
    reads['log --all'] = { stdout: [row(a, b, 'Ada'), row(b, '', 'Ada')].join('\n') }
    reads['log --no-walk'] = { stdout: row(c, b, 'Old') }
    reads['rev-list HEAD..fork/main'] = { stdout: '' }
    const snapshot = await readSnapshot(runner(reads, calls), { maxCommits: 2, maxDiffBytes: 100_000 })
    if (!snapshot.ok) throw new Error('snapshot must be readable')
    expect(snapshot.commits.map(commit => commit.id)).toEqual([a, b, c])
    expect(snapshot.commits[2]).toMatchObject({ author: 'Old', parents: [b] })
    expect(snapshot.truncated).toBe(true)
    expect(calls.some(call => call.startsWith('log --no-walk --topo-order --date-order'))).toBe(true)
  })

  it('does not query branch heads already present in the main history', async () => {
    const calls: string[] = []
    const reads = snapshotReads('')
    reads['for-each-ref'] = { stdout: `refs/heads/main\t${a}\t\t*\tAda\t1794000000\tcurrent` }
    reads['log --all'] = { stdout: row(a, '', 'Ada') }
    const snapshot = await readSnapshot(runner(reads, calls), LIMITS)
    if (!snapshot.ok) throw new Error('snapshot must be readable')
    expect(snapshot.commits.map(commit => commit.id)).toEqual([a])
    expect(calls.some(call => call.startsWith('log --no-walk'))).toBe(false)
  })
})

describe('resolveConflict', () => {
  it('checks out the incoming side when it kept the file', async () => {
    const calls: string[] = []
    const git = runner({
      'ls-files -u': { stdout: '100644 aaa 2\ta.txt\u0000100644 bbb 3\ta.txt\u0000' },
      'checkout --theirs': { stdout: '' },
      'add --': { stdout: '' },
    }, calls)
    const result = await resolveConflict(git, 'a.txt', 'theirs')
    expect(result).toMatchObject({ ok: true, code: 'conflict-resolved' })
    expect(calls).toContain('checkout --theirs -- a.txt')
    expect(calls).toContain('add -- a.txt')
  })

  it('records the deletion when the incoming side deleted the file', async () => {
    const calls: string[] = []
    const git = runner({
      'ls-files -u': { stdout: '100644 aaa 1\ta.txt\u0000100644 bbb 2\ta.txt\u0000' },
      'rm -f': { stdout: '' },
    }, calls)
    const result = await resolveConflict(git, 'a.txt', 'theirs')
    expect(result).toMatchObject({ ok: true })
    expect(calls).toContain('rm -f -- a.txt')
    expect(calls.some(call => call.startsWith('checkout'))).toBe(false)
  })

  it('records the deletion when this side deleted the file', async () => {
    const calls: string[] = []
    const git = runner({
      'ls-files -u': { stdout: '100644 aaa 1\ta.txt\u0000100644 bbb 3\ta.txt\u0000' },
      'rm -f': { stdout: '' },
    }, calls)
    const result = await resolveConflict(git, 'a.txt', 'ours')
    expect(result).toMatchObject({ ok: true })
    expect(calls).toContain('rm -f -- a.txt')
  })

  it('keeps the incoming file when this side deleted it', async () => {
    const calls: string[] = []
    const git = runner({
      'ls-files -u': { stdout: '100644 aaa 1\ta.txt\u0000100644 bbb 3\ta.txt\u0000' },
      'checkout --theirs': { stdout: '' },
      'add --': { stdout: '' },
    }, calls)
    const result = await resolveConflict(git, 'a.txt', 'theirs')
    expect(result).toMatchObject({ ok: true })
    expect(calls).toContain('checkout --theirs -- a.txt')
  })

  it('stages hand-edited content without checking out a side', async () => {
    const calls: string[] = []
    const git = runner({
      'ls-files -u': { stdout: '100644 aaa 2\ta.txt\u0000100644 bbb 3\ta.txt\u0000' },
      'add --': { stdout: '' },
    }, calls)
    const result = await resolveConflict(git, 'a.txt', 'mark')
    expect(result).toMatchObject({ ok: true })
    expect(calls).not.toContain('checkout --ours -- a.txt')
    expect(calls).toContain('add -- a.txt')
  })

  it('records the deletion on mark when neither side kept the file', async () => {
    const calls: string[] = []
    const git = runner({
      'ls-files -u': { stdout: '100644 aaa 1\ta.txt\u0000' },
      'rm -f': { stdout: '' },
    }, calls)
    const result = await resolveConflict(git, 'a.txt', 'mark')
    expect(result).toMatchObject({ ok: true })
    expect(calls).toContain('rm -f -- a.txt')
  })

  it('reports a refused deletion', async () => {
    const calls: string[] = []
    const git = runner({
      'ls-files -u': { stdout: '100644 aaa 1\ta.txt\u0000100644 bbb 3\ta.txt\u0000' },
      'rm -f': { code: 1 },
    }, calls)
    const result = await resolveConflict(git, 'a.txt', 'ours')
    expect(result).toMatchObject({ ok: false, code: 'resolve-failed' })
  })
})
