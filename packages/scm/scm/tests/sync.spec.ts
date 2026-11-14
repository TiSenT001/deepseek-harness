import { describe, expect, it } from 'vitest'
import type { Git } from '../src/git.ts'
import { pull, push } from '../src/repo.ts'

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

describe('pull', () => {
  it('fetches and fast-forwards from the explicit source', async () => {
    const calls: string[] = []
    const git = runner({
      'fetch --all --prune': { stdout: 'fetched\n' },
      'merge --ff-only fork/feature': { stdout: 'fast-forward\n' },
    }, calls)
    const result = await pull(git, 'fork/feature')
    expect(result).toMatchObject({ ok: true, code: 'pulled', message: 'Updated from fork/feature' })
    expect(calls).toEqual(['fetch --all --prune', 'merge --ff-only fork/feature'])
  })
})

describe('push', () => {
  it('pushes the current branch to the explicit target without setting an upstream', async () => {
    const calls: string[] = []
    const git = runner({
      'push upstream refs/heads/local:refs/heads/feature/topic': { stdout: 'pushed\n' },
    }, calls)
    const result = await push(git, 'local', 'upstream/feature/topic')
    expect(result).toMatchObject({ ok: true, code: 'pushed', message: 'Pushed local to upstream/feature/topic' })
    expect(calls).toEqual(['push upstream refs/heads/local:refs/heads/feature/topic'])
  })

  it('keeps the configured default push behavior without a target', async () => {
    const calls: string[] = []
    const git = runner({ push: { stdout: 'pushed\n' } }, calls)
    const result = await push(git, 'main')
    expect(result).toMatchObject({ ok: true, code: 'pushed', message: 'Pushed main' })
    expect(calls).toEqual(['push'])
  })

  it('keeps the origin same-name fallback when the default push has no upstream', async () => {
    const calls: string[] = []
    const git = runner({
      'push --set-upstream origin main': { stdout: 'upstream set\n' },
      push: { code: 1, stderr: 'no upstream branch\n' },
    }, calls)
    const result = await push(git, 'main')
    expect(result).toMatchObject({ ok: true, code: 'pushed', message: 'Pushed main and set its upstream' })
    expect(calls).toEqual(['push', 'push --set-upstream origin main'])
  })

  it('reports an explicit target failure without falling back to another push', async () => {
    const calls: string[] = []
    const git = runner({
      'push origin refs/heads/main:refs/heads/release': { code: 1, stderr: 'rejected\n' },
    }, calls)
    const result = await push(git, 'main', 'origin/release')
    expect(result).toMatchObject({ ok: false, code: 'push-failed', output: 'rejected' })
    expect(calls).toEqual(['push origin refs/heads/main:refs/heads/release'])
  })

  it('reports a default push failure without changing the upstream', async () => {
    const calls: string[] = []
    const git = runner({ push: { code: 1, stderr: 'authentication failed\n' } }, calls)
    const result = await push(git, 'main')
    expect(result).toMatchObject({ ok: false, code: 'push-failed', output: 'authentication failed' })
    expect(calls).toEqual(['push'])
  })
})
