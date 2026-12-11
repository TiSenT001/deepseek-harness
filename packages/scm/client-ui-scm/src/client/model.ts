/** Snapshot-derived lane model of the version-control graph. */

import type { ScmSnapshot } from '@deepseek-ai/dsh-scm/types'
import type { BranchExplorerLane } from './BranchExplorer.tsx'

/** Local branches the graph shows at most. */
export const MAX_LOCAL = 10
/** Remote-tracking branches the graph shows at most. */
export const MAX_REMOTE = 6

/** One graph lane: a local branch or a remote-tracking branch. */
export type Lane = BranchExplorerLane

/**
 * Build the graph lanes: the current branch first, then the focused branch, then recent locals, then tracked remotes.
 * @param snapshot - loaded checkout.
 * @param focus - branch the user focused, or null.
 * @returns the lanes in row order.
 */
export function buildLanes(snapshot: ScmSnapshot, focus: string | null): readonly Lane[] {
  const locals = snapshot.branches.filter(branch => !branch.remote)
  const current = locals.find(branch => branch.current)
  const focused = focus === null ? undefined : locals.find(branch => branch.name === focus)
  const rest = locals
    .filter(branch => !branch.current && branch.name !== focus)
    .sort((left, right) => right.time - left.time)
  const chosen = [...(current === undefined ? [] : [current]), ...(focused === undefined ? [] : [focused]), ...rest].slice(0, MAX_LOCAL)
  const covered = new Set(chosen.map(branch => branch.name))
  const tracked = new Set(chosen.map(branch => branch.upstream).filter((name): name is string => name !== null))
  const remotes = snapshot.branches
    .filter(branch => branch.remote)
    .sort((left, right) => Number(tracked.has(right.name)) - Number(tracked.has(left.name)) || right.time - left.time)
    .filter(branch => tracked.has(branch.name) || !covered.has(shortName(branch.name)))
    .slice(0, MAX_REMOTE)
  const lanes: Lane[] = []
  for (const branch of chosen) {
    lanes.push({
      key: `local:${branch.name}`,
      label: branch.name,
      head: branch.head,
      remote: false,
      current: branch.current,
      branch,
      ahead: branch.ahead,
      behind: branch.behind,
    })
  }
  for (const branch of remotes) {
    lanes.push({
      key: `remote:${branch.name}`,
      label: branch.name,
      head: branch.head,
      remote: true,
      current: false,
      branch,
      ahead: 0,
      behind: 0,
    })
  }
  return lanes
}

/**
 * Strip the remote name from a remote-tracking branch name.
 * @param name - branch name such as `origin/main`.
 * @returns the trailing branch name.
 */
export function shortName(name: string): string {
  const cut = name.indexOf('/')
  return cut === -1 ? name : name.slice(cut + 1)
}

/**
 * Collect the authors of the loaded commits, most recently active first.
 * @param snapshot - loaded checkout.
 * @returns up to six authors.
 */
export function collectAuthors(snapshot: ScmSnapshot): readonly { name: string; email: string; time: number; count: number }[] {
  // Keyed by display name: one person commonly commits under several addresses.
  const byName = new Map<string, { name: string; email: string; time: number; count: number }>()
  for (const commit of snapshot.commits) {
    const known = byName.get(commit.author)
    if (known === undefined) {
      byName.set(commit.author, { name: commit.author, email: commit.email, time: commit.time, count: 1 })
    } else {
      known.count += 1
      if (commit.time > known.time) {
        known.time = commit.time
        known.email = commit.email
      }
    }
  }
  return [...byName.values()].sort((left, right) => right.count - left.count || right.time - left.time).slice(0, 6)
}
/**
 * Candidate sources or destinations for one sync action.
 * @param repo - loaded repository state.
 * @param current - checked-out branch name, or an empty string when detached.
 * @param remoteBranches - remote-tracking branches the graph knows.
 * @param kind - pull or push.
 * @returns unique ref names, the configured upstream first.
 */
export function syncTargets(
  repo: { readonly upstream: string | null },
  current: string,
  remoteBranches: readonly { readonly name: string }[],
  kind: 'pull' | 'push',
): readonly string[] {
  const fallback = repo.upstream ?? (kind === 'push' && current.length > 0 ? `origin/${current}` : null)
  return [...new Set([
    ...(fallback === null ? [] : [fallback]),
    ...remoteBranches.map(branch => branch.name),
  ])]
}
/**
 * Whether the open tab shows a patch with hunks, so the change-jump buttons apply.
 * @param tab - open tab.
 * @param diff - pending-change diff, when one is open.
 * @param incomingFileDiff - incoming file diff, when one is open.
 * @param compareFileDiff - comparison file diff, when one is open.
 * @param detail - selected commit detail, when one is open.
 * @returns whether a patch with hunks is on screen.
 */
export function hasPatchChanges(args: {
  readonly tab: 'pending' | 'incoming' | 'compare' | 'tags' | 'blame' | 'changesets' | 'shelves' | 'commit' | 'prs' | 'github'
  readonly diff: { readonly untracked: boolean } | null
  readonly incomingFileDiff: unknown | null
  readonly compareFileDiff: unknown | null
  readonly detail: { readonly patch: string } | null
}): boolean {
  return (args.tab === 'pending' && args.diff !== null && !args.diff.untracked)
    || (args.tab === 'incoming' && args.incomingFileDiff !== null)
    || (args.tab === 'compare' && args.compareFileDiff !== null)
    || (args.tab === 'commit' && args.detail !== null && /^@@/m.test(args.detail.patch))
}