import { describe, expect, it } from 'vitest'
import type { Git } from '../src/git.ts'
import { mergeInto, previewMerge } from '../src/repo.ts'

const TREE = '1'.repeat(40)
const COMMIT = '2'.repeat(40)
const OLD = '3'.repeat(40)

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

const WORKTREES = 'worktree /repo\nHEAD abcdef\nbranch refs/heads/idle\n'

describe('mergeInto', () => {
  it('builds a merge commit and swaps the target branch', async () => {
    const calls: string[] = []
    const git = runner({
      'rev-parse --verify --quiet refs/heads/main': { stdout: '' },
      'worktree list --porcelain': { stdout: WORKTREES },
      'rev-list --count main..feature': { stdout: '2\n' },
      'merge-tree --write-tree --name-only main feature': { stdout: `${TREE}\n` },
      'rev-parse --verify main': { stdout: `${OLD}\n` },
      'commit-tree': { stdout: `${COMMIT}\n` },
      'update-ref refs/heads/main': { stdout: '' },
    }, calls)
    const result = await mergeInto(git, 'feature', 'main')
    expect(result).toMatchObject({ ok: true, code: 'merged-into' })
    expect(calls).toContain(`update-ref refs/heads/main ${COMMIT} ${OLD}`)
    expect(calls).toContain(`commit-tree ${TREE} -p main -p feature -m Merge branch 'feature' into main`)
  })

  it('reports conflicted paths and leaves the target alone', async () => {
    const calls: string[] = []
    const git = runner({
      'rev-parse --verify --quiet refs/heads/main': { stdout: '' },
      'worktree list --porcelain': { stdout: WORKTREES },
      'rev-list --count main..feature': { stdout: '1\n' },
      'merge-tree --write-tree --name-only main feature': {
        code: 1,
        stdout: `${TREE}\na.ts\nsrc/b.ts\n\nCONFLICT (content): b.ts\n`,
      },
    }, calls)
    const result = await mergeInto(git, 'feature', 'main')
    expect(result).toMatchObject({ ok: false, code: 'conflicted', conflicts: ['a.ts', 'src/b.ts'] })
    expect(calls.some(call => call.startsWith('commit-tree') || call.startsWith('update-ref'))).toBe(false)
  })

  it('does nothing when the target already contains the source', async () => {
    const calls: string[] = []
    const git = runner({
      'rev-parse --verify --quiet refs/heads/main': { stdout: '' },
      'worktree list --porcelain': { stdout: WORKTREES },
      'rev-list --count main..feature': { stdout: '0\n' },
    }, calls)
    const result = await mergeInto(git, 'feature', 'main')
    expect(result).toMatchObject({ ok: true, code: 'merge-noop' })
    expect(calls.some(call => call.startsWith('merge-tree'))).toBe(false)
  })

  it('refuses to move a branch that some worktree has checked out', async () => {
    const calls: string[] = []
    const git = runner({
      'rev-parse --verify --quiet refs/heads/main': { stdout: '' },
      'worktree list --porcelain': { stdout: 'worktree /repo\nHEAD abcdef\nbranch refs/heads/main\n' },
    }, calls)
    const result = await mergeInto(git, 'feature', 'main')
    expect(result).toMatchObject({ ok: false, code: 'merge-target-checked-out' })
    expect(calls.some(call => call.startsWith('merge-tree'))).toBe(false)
  })

  it('refuses to merge a branch into itself', async () => {
    const calls: string[] = []
    const result = await mergeInto(runner({}, calls), 'main', 'main')
    expect(result).toMatchObject({ ok: false, code: 'merge-same-branch' })
    expect(calls).toHaveLength(0)
  })

  it('reports a missing local target branch', async () => {
    const calls: string[] = []
    const git = runner({ 'rev-parse --verify --quiet refs/heads/gone': { code: 1 } }, calls)
    const result = await mergeInto(git, 'feature', 'gone')
    expect(result).toMatchObject({ ok: false, code: 'merge-target-missing' })
  })
})

describe('previewMerge', () => {
  it('previews into the given target branch instead of HEAD', async () => {
    const calls: string[] = []
    const git = runner({
      'rev-list --count main..feature': { stdout: '3\n' },
      'merge-tree --write-tree --name-only main feature': { stdout: `${TREE}\n` },
    }, calls)
    const preview = await previewMerge(git, 'feature', 'main')
    expect(preview).toMatchObject({ supported: true, commits: 3, conflicts: [] })
    expect(calls).toContain('merge-tree --write-tree --name-only main feature')
  })
})
