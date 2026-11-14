import { describe, expect, it } from 'vitest'
import type { Git } from '../src/git.ts'
import { dropCommit } from '../src/repo.ts'

const ID = 'a'.repeat(40)
const PARENT = 'b'.repeat(40)

/**
 * Fake Git runner that answers by command prefix and records every call.
 * @param responses - canned output per command prefix.
 * @param calls - array receiving each command line.
 * @returns the runner.
 */
function runner(
  responses: Record<string, { code?: number; stdout?: string; stderr?: string }>,
  calls: string[],
): Git {
  return async (args) => {
    const line = args.join(' ')
    calls.push(line)
    const match = Object.keys(responses).find(prefix => line.startsWith(prefix))
    if (match === undefined) throw new Error(`unexpected git call: ${line}`)
    const { code = 0, stdout = '', stderr = '' } = responses[match]!
    return { code, stdout, stderr }
  }
}

const clean = {
  [`rev-parse --verify --quiet ${ID}^{commit}`]: { stdout: `${ID}\n` },
  [`rev-list --parents -n 1 ${ID}`]: { stdout: `${ID} ${PARENT}\n` },
  'status --porcelain': { stdout: '' },
  [`branch -r --contains ${ID}`]: { stdout: '' },
  [`merge-base --is-ancestor ${ID} HEAD`]: { stdout: '' },
}

describe('dropCommit', () => {
  it('replays later commits onto the parent of the dropped commit', async () => {
    const calls: string[] = []
    const git = runner({ ...clean, [`rebase --onto ${PARENT} ${ID}`]: { stdout: '' } }, calls)
    const result = await dropCommit(git, ID)
    expect(result).toMatchObject({ ok: true, code: 'commit-dropped' })
    expect(calls).toContain(`rebase --onto ${PARENT} ${ID}`)
  })

  it('refuses a dirty worktree before rewriting anything', async () => {
    const calls: string[] = []
    const git = runner({ ...clean, 'status --porcelain': { stdout: ' M a.ts\n' } }, calls)
    const result = await dropCommit(git, ID)
    expect(result).toMatchObject({ ok: false, code: 'worktree-dirty' })
    expect(calls.some(call => call.startsWith('rebase'))).toBe(false)
  })

  it('refuses commits that a remote branch already has', async () => {
    const calls: string[] = []
    const git = runner({ ...clean, [`branch -r --contains ${ID}`]: { stdout: '  origin/main\n' } }, calls)
    const result = await dropCommit(git, ID)
    expect(result).toMatchObject({ ok: false, code: 'commit-pushed' })
    expect(calls.some(call => call.startsWith('rebase'))).toBe(false)
  })

  it('refuses merge commits and the root commit', async () => {
    const merge = await dropCommit(runner({
      ...clean,
      [`rev-list --parents -n 1 ${ID}`]: { stdout: `${ID} ${PARENT} ${'c'.repeat(40)}\n` },
    }, []), ID)
    expect(merge).toMatchObject({ ok: false, code: 'commit-merge' })
    const root = await dropCommit(runner({
      ...clean,
      [`rev-list --parents -n 1 ${ID}`]: { stdout: `${ID}\n` },
    }, []), ID)
    expect(root).toMatchObject({ ok: false, code: 'commit-root' })
  })

  it('refuses commits outside the checked-out branch', async () => {
    const git = runner({ ...clean, [`merge-base --is-ancestor ${ID} HEAD`]: { code: 1 } }, [])
    expect(await dropCommit(git, ID)).toMatchObject({ ok: false, code: 'commit-unreachable' })
  })

  it('reports a stopped rebase as conflicted', async () => {
    const git = runner({
      ...clean,
      [`rebase --onto ${PARENT} ${ID}`]: { code: 1, stderr: 'CONFLICT (content): a.ts\n' },
      'diff --name-only --diff-filter=U': { stdout: 'a.ts\n' },
    }, [])
    const result = await dropCommit(git, ID)
    expect(result).toMatchObject({ ok: false, code: 'conflicted', conflicts: ['a.ts'] })
  })
})
