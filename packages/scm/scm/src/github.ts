/** GitHub sign-in and repository listing through the GitHub CLI (`gh`). */

import type { Git } from './git.ts'
import type { ScmGithubAccount, ScmGithubRepo, ScmGithubStatus } from './types.ts'

/** Pattern matching `gh auth status`'s "Logged in to HOST account LOGIN" lines. */
const LOGIN_LINE = /Logged in to (?<host>\S+) account (?<login>\S+)/g

/**
 * Read the GitHub CLI's sign-in state.
 * @param gh - runner bound to the GitHub CLI.
 * @param available - whether the `gh` executable resolved at all.
 * @returns accounts when signed in; `available: false` reports the missing CLI.
 */
export async function githubStatus(gh: Git, available: boolean): Promise<ScmGithubStatus> {
  if (!available) return { available: false, signedIn: false, accounts: [] }
  const out = await gh(['auth', 'status'], [0, 1, 4])
  if (out.code !== 0) return { available: true, signedIn: false, accounts: [] }
  const accounts: ScmGithubAccount[] = []
  // gh prints the status to stdout; older versions used stderr, so scan both.
  for (const match of `${out.stdout}\n${out.stderr}`.matchAll(LOGIN_LINE)) {
    const login = match.groups?.login
    const host = match.groups?.host
    if (login !== undefined && host !== undefined) accounts.push({ login, host })
  }
  return { available: true, signedIn: accounts.length > 0, accounts }
}

/**
 * Sign the GitHub CLI in with a personal access token read from standard input.
 * @param gh - runner bound to the GitHub CLI.
 * @param token - the token; never placed on the command line.
 * @returns nothing; a rejected token throws with the CLI's diagnostic.
 */
export async function githubLogin(gh: Git, token: string): Promise<void> {
  await gh(['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--with-token'], [0], token)
}

/**
 * List repositories the signed-in GitHub user can see, newest activity first.
 * @param gh - runner bound to the GitHub CLI.
 * @param limit - maximum number of repositories returned.
 * @returns the repositories.
 */
export async function githubRepos(gh: Git, limit: number): Promise<readonly ScmGithubRepo[]> {
  const out = await gh(
    ['repo', 'list', '--limit', String(limit), '--json', 'nameWithOwner,url,isPrivate,defaultBranchRef,updatedAt'],
    [0, 1, 4],
  )
  if (out.code !== 0) return []
  try {
    const rows = JSON.parse(out.stdout) as readonly {
      nameWithOwner?: unknown
      url?: unknown
      isPrivate?: unknown
      defaultBranchRef?: unknown
      updatedAt?: unknown
    }[]
    if (!Array.isArray(rows)) return []
    return rows.flatMap((row) => {
      if (typeof row.nameWithOwner !== 'string' || typeof row.url !== 'string') return []
      const branch = typeof row.defaultBranchRef === 'object' && row.defaultBranchRef !== null
        && typeof (row.defaultBranchRef as { name?: unknown }).name === 'string'
        ? (row.defaultBranchRef as { name: string }).name
        : null
      return [{
        name: row.nameWithOwner,
        url: row.url,
        private: row.isPrivate === true,
        branch,
        updatedAt: typeof row.updatedAt === 'string' ? Date.parse(row.updatedAt) : 0,
      }]
    })
  } catch {
    // gh printed something that is not the JSON list; report an empty list rather than guess.
    return []
  }
}
