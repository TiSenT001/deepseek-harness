/** Reading a checkout and performing its writes through Git. */

import type {
  ScmBlame, ScmBlameLine, ScmBranch, ScmChange, ScmCommentAnchor, ScmCommit, ScmCommitDetail, ScmComparison, ScmConflict,
  ScmFileChange, ScmFileDiff, ScmIncoming, ScmIncomingCommit, ScmIncomingFile, ScmMergePreview, ScmOperation, ScmRepo,
  ScmReviewComment, ScmShelf, ScmSnapshotResult, ScmStatus, ScmTag,
} from './types.ts'
import type { Git } from './git.ts'
import { firstLine } from './git.ts'

const UNIT = '\x1f'
const TAB = '\t'

/** Limits that bound every read. */
export interface ReadLimits {
  /** Maximum main-history commits; branch heads omitted by the cutoff are appended. */
  readonly maxCommits: number
  /** Bytes of patch text the detail panel may carry. */
  readonly maxDiffBytes: number
}

/**
 * Read the checkout of one directory.
 * @param git - runner bound to that directory.
 * @param limits - commit and patch bounds.
 * @returns the snapshot, or why the directory is not a readable checkout.
 */
export async function readSnapshot(git: Git, limits: ReadLimits): Promise<ScmSnapshotResult> {
  const top = await git(['rev-parse', '--show-toplevel'], [0, 128])
  if (top.code !== 0) return { ok: false, code: 'not-a-checkout', message: 'This directory is not inside a Git checkout' }
  const root = top.stdout.trim()
  const branchOut = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], [0, 1])
  const branch = branchOut.code === 0 ? branchOut.stdout.trim() : null
  const detached = branch === null
  const headOut = await git(['rev-parse', 'HEAD'], [0, 128])
  const head = headOut.code === 0 ? headOut.stdout.trim() : null
  const upstreamOut = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], [0, 128])
  const upstream = upstreamOut.code === 0 ? upstreamOut.stdout.trim() : null
  const counts = upstream === null ? null : parseCounts(await git(['rev-list', '--left-right', '--count', `HEAD...${upstream}`], [0, 128]))
  const remote = await git(['remote', 'get-url', 'origin'], [0, 2])
  const state = await readState(git)
  const listed = parseBranches((await git([
    'for-each-ref',
    `--format=%(refname)${TAB}%(objectname)${TAB}%(upstream:short)${TAB}%(HEAD)${TAB}%(authorname)${TAB}%(committerdate:unix)${TAB}%(subject)`,
    'refs/heads',
    'refs/remotes',
  ], [0, 128])).stdout)
  const mergedOut = await git(['branch', '-a', '--merged', 'HEAD', '--format=%(refname:short)'], [0, 128])
  const mergedNames = new Set(mergedOut.stdout.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0))
  const trackedBranches = (await withTracking(git, listed)).map(branch => ({ ...branch, merged: mergedNames.has(branch.name) }))
  const mergedLocals = trackedBranches.filter(branch => branch.merged && !branch.current && !branch.remote).slice(0, 12)
  const points = await Promise.all(mergedLocals.map(async (branch) => {
    // Newest first, so the last merge commit is the one that first brought the branch in.
    const out = await git(['rev-list', '--ancestry-path', `${branch.name}..HEAD`, '--merges', '--format=%H'], [0, 128])
    const ids = out.stdout.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0)
    return [branch.name, ids.at(-1) ?? null] as const
  }))
  const pointsByName = new Map(points)
  const branches = trackedBranches.map(branch => ({ ...branch, mergedAt: pointsByName.get(branch.name) ?? null }))
  const incoming = upstream === null
    ? []
    : (await git(['rev-list', `HEAD..${upstream}`, `--max-count=${limits.maxCommits}`], [0, 128])).stdout
      .split(/\r?\n/).map(line => line.trim()).filter((line): line is string => line.length > 0)
  const format = `--format=%H${UNIT}%P${UNIT}%an${UNIT}%ae${UNIT}%ct${UNIT}%s${UNIT}%D`
  const history = parseCommits((await git([
    'log', '--all', '--topo-order', '--date-order', `--max-count=${limits.maxCommits}`, format,
  ], [0, 128])).stdout)
  const loaded = new Set(history.map(commit => commit.id))
  const missingHeads = [...new Set(listed.map(branch => branch.head).filter(head => head.length > 0 && !loaded.has(head)))]
  const branchHeads = missingHeads.length === 0 ? [] : parseCommits((await git([
    'log', '--no-walk', '--topo-order', '--date-order', format, ...missingHeads,
  ], [0, 128])).stdout)
  const commits = [...history, ...branchHeads]
  const statusOut = (await git(['status', '--porcelain=v2', '-z', '--branch'], [0, 128])).stdout
  const parsed = parseChanges(statusOut)
  const changes = parsed.changes
  const conflicts = await withMoves(git, parsed.conflicts, state)
  const status = countChanges(changes)
  return {
    ok: true,
    repo: {
      root,
      name: root.split(/[\\/]/).filter(part => part.length > 0).at(-1) ?? root,
      remote: remote.code === 0 ? remote.stdout.trim() : null,
      branch,
      detached,
      upstream,
      ahead: counts?.ahead ?? 0,
      behind: counts?.behind ?? 0,
      head,
      state,
    },
    branches,
    commits,
    status,
    changes,
    conflicts,
    incoming,
    truncated: history.length >= limits.maxCommits,
  }
}

/**
 * Read one commit's metadata, changed files, and patch.
 * @param git - runner bound to the checkout.
 * @param id - commit object name.
 * @param maxDiffBytes - byte bound of the returned patch.
 * @returns the detail.
 */
export async function readCommit(git: Git, id: string, maxDiffBytes: number): Promise<ScmCommitDetail> {
  const meta = (await git(['show', '-s', `--format=%H${UNIT}%an${UNIT}%ae${UNIT}%ct${UNIT}%s`, id], [0, 128])).stdout.trim()
  const [full = id, author = '', email = '', time = '0', subject = ''] = meta.split(UNIT)
  const body = (await git(['show', '-s', '--format=%b', id], [0, 128])).stdout.trim()
  const numstat = (await git(['show', '--numstat', '--format=', '-M', id], [0, 128])).stdout
  const files = parseNumstat(numstat)
  const patchOut = await git(['show', '--format=', '--patch', '--no-color', '--no-ext-diff', '-M', id], [0, 128])
  const carried = truncateUtf8(patchOut.stdout, maxDiffBytes)
  return {
    id: full,
    short: full.slice(0, 7),
    author,
    email,
    time: Number.parseInt(time, 10) * 1000,
    subject,
    body,
    parents: (await git(['show', '-s', '--format=%P', id], [0, 128])).stdout.trim().split(' ').filter(Boolean),
    files,
    patch: carried.text,
    patchTruncated: carried.truncated,
  }
}

/**
 * Fetch every remote and prune deleted refs.
 * @param git - runner bound to the checkout.
 * @returns the outcome.
 */
export async function fetchAll(git: Git): Promise<ScmOperation> {
  return await perform(git, ['fetch', '--all', '--prune'], 'fetched', 'Fetched every remote')
}

/**
 * Fetch every remote, then fast-forward the checked-out branch to a selected remote-tracking branch.
 * @param git - runner bound to the checkout.
 * @param upstream - remote-tracking branch selected by the caller or resolved from the current upstream.
 * @returns the outcome; `diverged` when local and selected histories differ.
 */
export async function pull(git: Git, upstream: string): Promise<ScmOperation> {
  const fetched = await git(['fetch', '--all', '--prune'], [0, 1, 128])
  if (fetched.code !== 0 && fetched.code !== 1) return failure('fetch-failed', fetched.stderr)
  const merged = await git(['merge', '--ff-only', upstream], [0, 1, 128])
  if (merged.code === 0) return success('pulled', `Updated from ${upstream}`, merged.stdout)
  const conflicts = await conflicted(git)
  if (conflicts.length > 0) return { ok: false, code: 'conflicted', message: `Conflicts while updating from ${upstream}`, output: merged.stderr, conflicts }
  return {
    ok: false,
    code: 'diverged',
    message: `Local and ${upstream} history diverged; merge it instead`,
    output: merged.stderr,
    conflicts: [],
  }
}

/**
 * Push the checked-out branch to an explicit target, or use Git's configured push behavior.
 * An explicit target leaves upstream configuration unchanged; without one, a missing upstream is set to `origin/<branch>`.
 * @param git - runner bound to the checkout.
 * @param branch - checked-out branch name.
 * @param target - `remote/branch` destination; omit for configured push behavior and the origin fallback.
 * @returns the outcome.
 */
export async function push(git: Git, branch: string, target?: string): Promise<ScmOperation> {
  if (target !== undefined) {
    const cut = target.indexOf('/')
    const remote = target.slice(0, cut)
    const remoteBranch = target.slice(cut + 1)
    const out = await git(['push', remote, `refs/heads/${branch}:refs/heads/${remoteBranch}`], [0, 1, 128])
    return out.code === 0
      ? success('pushed', `Pushed ${branch} to ${target}`, out.stdout)
      : failure('push-failed', out.stderr)
  }
  const plain = await git(['push'], [0, 1, 128])
  if (plain.code === 0) return success('pushed', `Pushed ${branch}`, plain.stdout)
  if (/no upstream branch|set-upstream/i.test(plain.stderr)) {
    const setUp = await git(['push', '--set-upstream', 'origin', branch], [0, 1, 128])
    return setUp.code === 0
      ? success('pushed', `Pushed ${branch} and set its upstream`, setUp.stdout)
      : failure('push-failed', setUp.stderr)
  }
  return failure('push-failed', plain.stderr)
}

/**
 * Push one local branch to `origin`, creating its remote side when missing.
 * @param git - runner bound to the checkout.
 * @param branch - local branch to push; need not be checked out.
 * @returns the outcome.
 */
export async function pushBranch(git: Git, branch: string): Promise<ScmOperation> {
  const out = await git(['push', 'origin', `refs/heads/${branch}:refs/heads/${branch}`], [0, 1, 128])
  return out.code === 0
    ? success('pushed', `Pushed ${branch} to origin`, out.stdout)
    : failure('push-failed', out.stderr)
}

/**
 * Merge one revision into the checked-out branch.
 * @param git - runner bound to the checkout.
 * @param source - branch or changeset to merge.
 * @returns the outcome; `conflicted` lists the unresolved paths.
 */
export async function merge(git: Git, source: string): Promise<ScmOperation> {
  const result = await git(['merge', '--no-ff', source, '-m', `Merge branch '${source}'`], [0, 1, 128])
  if (result.code === 0) return success('merged', `Merged ${source}`, result.stdout)
  const conflicts = await conflicted(git)
  if (conflicts.length > 0) return { ok: false, code: 'conflicted', message: `Conflicts merging ${source}`, output: result.stderr, conflicts }
  return failure('merge-failed', result.stderr)
}

/**
 * Switch the checkout to another branch.
 * @param git - runner bound to the checkout.
 * @param branch - branch to check out.
 * @returns the outcome.
 */
export async function checkout(git: Git, branch: string): Promise<ScmOperation> {
  const result = await git(['checkout', branch], [0, 1, 128])
  return result.code === 0
    ? success('checked-out', `Checked out ${branch}`, result.stderr)
    : failure('checkout-failed', result.stderr)
}

/**
 * Create a local branch at a commit or another branch without switching to it.
 * @param git - runner bound to the checkout.
 * @param name - new branch name.
 * @param from - starting revision; defaults to HEAD.
 * @returns the outcome.
 */
export async function createBranch(git: Git, name: string, from?: string): Promise<ScmOperation> {
  const args = from === undefined ? ['branch', name] : ['branch', name, from]
  const result = await git(args, [0, 1, 128])
  const where = from === undefined ? '' : ` at ${from.slice(0, 7)}`
  return result.code === 0
    ? success('branch-created', `Created ${name}${where}`, result.stdout)
    : failure('branch-create-failed', result.stderr)
}

/**
 * Delete a local branch.
 * @param git - runner bound to the checkout.
 * @param name - branch to delete.
 * @returns the outcome.
 */
export async function deleteBranch(git: Git, name: string): Promise<ScmOperation> {
  const result = await git(['branch', '-d', name], [0, 1, 128])
  if (result.code === 0) return success('branch-deleted', `Deleted ${name}`, result.stdout)
  // Unmerged branches need an explicit force; the caller confirms before reaching here.
  const forced = await git(['branch', '-D', name], [0, 1, 128])
  return forced.code === 0
    ? success('branch-deleted', `Deleted ${name} (unmerged)`, forced.stdout)
    : failure('branch-delete-failed', result.stderr)
}

/**
 * Paths with unresolved conflicts.
 * @param git - runner bound to the checkout.
 * @returns the paths, empty when the tree is resolved.
 */
async function conflicted(git: Git): Promise<readonly string[]> {
  const out = await git(['diff', '--name-only', '--diff-filter=U'], [0, 128])
  return out.stdout.split(/\r?\n/).map(line => line.trim()).filter((line): line is string => line.length > 0)
}

/** One checkout Git reports for the repository. */
export interface GitWorktree {
  /** Absolute checkout directory. */
  readonly path: string
  /** Checked-out branch, or null while detached. */
  readonly branch: string | null
}

/**
 * List every worktree of the repository.
 * @param git - runner bound to the checkout.
 * @returns the checkouts, main worktree first.
 */
export async function listWorktrees(git: Git): Promise<readonly GitWorktree[]> {
  const out = await git(['worktree', 'list', '--porcelain'], [0, 128])
  const trees: GitWorktree[] = []
  let path: string | null = null
  let branch: string | null = null
  const flush = (): void => {
    if (path !== null) trees.push({ path, branch })
    path = null
    branch = null
  }
  for (const line of out.stdout.split(/\r?\n/)) {
    if (line.trim().length === 0) {
      flush()
      continue
    }
    if (line.startsWith('worktree ')) path = line.slice('worktree '.length).trim()
    else if (line.startsWith('branch refs/heads/')) branch = line.slice('branch refs/heads/'.length).trim()
    else if (line === 'detached') branch = null
  }
  flush()
  return trees
}

/**
 * Remove one commit from the checked-out branch, replaying its descendants on its parent.
 *
 * Guards keep the rewrite predictable: the worktree must be clean, the commit must
 * be an ordinary commit on the current branch, and no remote branch may contain it.
 * @param git - runner bound to the checkout.
 * @param commit - full commit id to drop.
 * @returns the outcome; a stopped rebase reports `conflicted` so the user can continue or abort.
 */
export async function dropCommit(git: Git, commit: string): Promise<ScmOperation> {
  const resolved = await git(['rev-parse', '--verify', '--quiet', `${commit}^{commit}`], [0, 1, 128])
  if (resolved.code !== 0) return failure('commit-missing', `No commit ${commit}`)
  const id = resolved.stdout.trim()
  const [parent, ...additionalParents] = (await git(['rev-list', '--parents', '-n', '1', id], [0, 128]))
    .stdout.trim().split(/\s+/).slice(1)
  if (parent === undefined) return failure('commit-root', 'The root commit cannot be dropped')
  if (additionalParents.length > 0) return failure('commit-merge', 'Merge commits cannot be dropped')
  const status = await git(['status', '--porcelain'], [0, 128])
  if (status.stdout.trim().length > 0) return failure('worktree-dirty', 'Commit or stash local changes first')
  const published = await git(['branch', '-r', '--contains', id], [0, 128])
  if (published.stdout.trim().length > 0) return failure('commit-pushed', 'This commit is already on a remote branch')
  const ancestor = await git(['merge-base', '--is-ancestor', id, 'HEAD'], [0, 1, 128])
  if (ancestor.code !== 0) return failure('commit-unreachable', 'This commit is not on the checked-out branch')
  const rewound = await git(['rebase', '--onto', parent, id], [0, 1, 128])
  if (rewound.code !== 0) {
    const conflicts = await conflicted(git)
    return {
      ok: false,
      code: 'conflicted',
      message: `Dropping ${id.slice(0, 7)} stopped on conflicts`,
      output: rewound.stderr.trim(),
      conflicts,
    }
  }
  return success('commit-dropped', `Dropped ${id.slice(0, 7)}`, rewound.stdout)
}

/**
 * Read the conflicted paths from a `merge-tree --write-tree --name-only` report.
 * @param stdout - the command output.
 * @returns conflicted paths in report order.
 */
function mergeTreeConflicts(stdout: string): readonly string[] {
  const rest = stdout.split(/\r?\n/).slice(1)
  const blank = rest.findIndex(line => line.trim().length === 0)
  return (blank === -1 ? rest : rest.slice(0, blank)).map(line => line.trim()).filter(line => line.length > 0)
}

/**
 * Compute what merging one revision into another would do, without touching any working tree.
 * @param git - runner bound to the checkout.
 * @param source - branch or changeset to merge.
 * @param target - branch that would receive the merge; defaults to the checkout.
 * @returns the conflicted files and how many commits the source brings.
 */
export async function previewMerge(git: Git, source: string, target = 'HEAD'): Promise<ScmMergePreview> {
  const counted = await git(['rev-list', '--count', `${target}..${source}`], [0, 128])
  const commits = Number.parseInt(counted.stdout.trim(), 10) || 0
  // 129: this Git predates `merge-tree --write-tree` (2.38), so no preview exists.
  const out = await git(['merge-tree', '--write-tree', '--name-only', target, source], [0, 1, 128, 129])
  if (out.code === 128 || out.code === 129) return { supported: false, conflicts: [], commits }
  return { supported: true, conflicts: mergeTreeConflicts(out.stdout), commits }
}

/**
 * Merge one revision into another branch that is not checked out.
 *
 * Git cannot move another branch without a working tree, so the merge commit is
 * built from `merge-tree` and published with a compare-and-swap `update-ref`.
 * The checkout, its index, and its working tree stay untouched.
 * @param git - runner bound to the checkout.
 * @param source - branch or changeset whose commits are merged in.
 * @param target - local branch that receives the merge.
 * @returns the outcome; `conflicted` lists the paths that blocked the merge.
 */
export async function mergeInto(git: Git, source: string, target: string): Promise<ScmOperation> {
  if (source === target) return failure('merge-same-branch', 'Source and target are the same branch')
  const exists = await git(['rev-parse', '--verify', '--quiet', `refs/heads/${target}`], [0, 1, 128])
  if (exists.code !== 0) return failure('merge-target-missing', `No local branch named ${target}`)
  // Moving a checked-out branch would leave its index and working tree behind the ref.
  const worktrees = await git(['worktree', 'list', '--porcelain'], [0, 128])
  if (worktrees.stdout.split(/\r?\n/).some(line => line.trim() === `branch refs/heads/${target}`)) {
    return failure('merge-target-checked-out', `${target} is checked out; switch to another branch first`)
  }
  const ahead = await git(['rev-list', '--count', `${target}..${source}`], [0, 128])
  if (ahead.code !== 0) return failure('merge-failed', ahead.stderr)
  if ((Number.parseInt(ahead.stdout.trim(), 10) || 0) === 0) {
    return success('merge-noop', `${target} already contains ${source}`, '')
  }
  const merged = await git(['merge-tree', '--write-tree', '--name-only', target, source], [0, 1, 128, 129])
  if (merged.code === 128 || merged.code === 129) {
    return failure('merge-unsupported', 'Merging into another branch needs Git 2.38 or newer')
  }
  if (merged.code !== 0) {
    return {
      ok: false,
      code: 'conflicted',
      message: `Conflicts merging ${source} into ${target}`,
      output: merged.stdout.trim(),
      conflicts: mergeTreeConflicts(merged.stdout),
    }
  }
  const tree = merged.stdout.split(/\r?\n/)[0]?.trim() ?? ''
  if (!/^[0-9a-f]{40,64}$/i.test(tree)) return failure('merge-failed', merged.stdout)
  const previous = await git(['rev-parse', '--verify', target], [0, 128])
  if (previous.code !== 0) return failure('merge-failed', previous.stderr)
  const created = await git(
    ['commit-tree', tree, '-p', target, '-p', source, '-m', `Merge branch '${source}' into ${target}`],
    [0, 128],
  )
  if (created.code !== 0) return failure('merge-failed', created.stderr)
  const moved = await git(
    ['update-ref', `refs/heads/${target}`, created.stdout.trim(), previous.stdout.trim()],
    [0, 128],
  )
  if (moved.code !== 0) return failure('merge-failed', moved.stderr)
  return success('merged-into', `Merged ${source} into ${target}`, created.stdout)
}

/**
 * Read what a pull would bring into the checked-out branch.
 * @param git - runner bound to the checkout.
 * @param maxCommits - commit bound of the listing.
 * @returns the upstream, its commits, and the changed files.
 */
export async function readIncoming(git: Git, maxCommits: number): Promise<ScmIncoming> {
  const up = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], [0, 128])
  if (up.code !== 0) return { upstream: null, commits: [], files: [] }
  const upstream = up.stdout.trim()
  const log = (await git([
    'log', `--max-count=${maxCommits}`, `--format=%H${UNIT}%an${UNIT}%ct${UNIT}%s`, `HEAD..${upstream}`,
  ], [0, 128])).stdout
  const commits: ScmIncomingCommit[] = []
  for (const line of log.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [id = '', author = '', time = '0', subject = ''] = line.split(UNIT)
    commits.push({ id, short: id.slice(0, 7), author, time: Number.parseInt(time, 10) * 1000, subject })
  }
  const files = await diffFiles(git, `HEAD...${upstream}`)
  return { upstream, commits, files }
}

/**
 * List the files one Git diff range changed.
 * @param git - runner bound to the checkout.
 * @param range - revision range such as `HEAD...origin/main`.
 * @returns the files with their counts and kinds.
 */
async function diffFiles(git: Git, range: string): Promise<readonly ScmIncomingFile[]> {
  const counts = new Map<string, { additions: number; deletions: number }>()
  const numstat = (await git(['diff', '--numstat', '-M', range], [0, 128])).stdout
  for (const line of numstat.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [add = '', del = '', ...rest] = line.split(TAB)
    const path = rest.join(TAB)
    if (path.length === 0) continue
    counts.set(path, { additions: Number.parseInt(add, 10) || 0, deletions: Number.parseInt(del, 10) || 0 })
  }
  const files: ScmIncomingFile[] = []
  const status = (await git(['diff', '--name-status', '-M', range], [0, 128])).stdout
  for (const line of status.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [code = '', ...paths] = line.split(TAB)
    const kind = code[0]
    const path = kind === 'R' || kind === 'C' ? paths[1] ?? paths[0] ?? '' : paths[0] ?? ''
    if (path.length === 0) continue
    const count = counts.get(path) ?? { additions: 0, deletions: 0 }
    files.push({
      path,
      status: kind === 'A' ? 'added' : kind === 'D' ? 'deleted' : kind === 'R' || kind === 'C' ? 'renamed' : 'modified',
      additions: count.additions,
      deletions: count.deletions,
    })
  }
  return files
}

/**
 * Compare two refs.
 * @param git - runner bound to the checkout.
 * @param base - left side.
 * @param head - right side.
 * @param mode - compare the two trees directly, or reduce both to their merge base first.
 * @returns the comparison.
 */
export async function compareRefs(
  git: Git,
  base: string,
  head: string,
  mode: ScmComparison['mode'],
): Promise<ScmComparison> {
  const range = mode === 'merge-base' ? `${base}...${head}` : `${base}..${head}`
  const counted = await git(['rev-list', '--count', `${base}..${head}`], [0, 128])
  const commits = Number.parseInt(counted.stdout.trim(), 10) || 0
  const files = await diffFiles(git, range)
  return { base, head, mode, commits, files }
}

/**
 * Read one file's patch inside a comparison.
 * @param git - runner bound to the checkout.
 * @param base - left side.
 * @param head - right side.
 * @param mode - comparison mode.
 * @param path - repository-relative path.
 * @param maxBytes - byte bound of the returned patch.
 * @returns the comparison of that file.
 */
export async function compareDiff(
  git: Git,
  base: string,
  head: string,
  mode: ScmComparison['mode'],
  path: string,
  maxBytes: number,
  ignoreWhitespace = false,
): Promise<ScmFileDiff> {
  const range = mode === 'merge-base' ? `${base}...${head}` : `${base}..${head}`
  const out = await git(['diff', '--no-color', '--no-ext-diff', '-M', ...(ignoreWhitespace ? ['-w'] : []), range, '--', path], [0, 128])
  const carried = truncateUtf8(out.stdout, maxBytes)
  return { path, text: carried.text, truncated: carried.truncated, untracked: false }
}

/**
 * Read one incoming file's patch against the upstream.
 * @param git - runner bound to the checkout.
 * @param path - repository-relative path.
 * @param maxBytes - byte bound of the returned patch.
 * @returns the comparison.
 */
export async function incomingDiff(git: Git, path: string, maxBytes: number): Promise<ScmFileDiff> {
  const up = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], [0, 128])
  if (up.code !== 0) return { path, text: '', truncated: false, untracked: false }
  const upstream = up.stdout.trim()
  const out = await git(['diff', '--no-color', '--no-ext-diff', '-M', `HEAD...${upstream}`, '--', path], [0, 128])
  const carried = truncateUtf8(out.stdout, maxBytes)
  return { path, text: carried.text, truncated: carried.truncated, untracked: false }
}

/**
 * Create a local branch that tracks a remote-tracking branch, and switch to it.
 * @param git - runner bound to the checkout.
 * @param remote - remote-tracking ref such as `origin/feature`.
 * @returns the outcome.
 */
export async function trackRemote(git: Git, remote: string): Promise<ScmOperation> {
  const cut = remote.indexOf('/')
  const local = cut === -1 ? remote : remote.slice(cut + 1)
  const out = await git(['checkout', '-b', local, '--track', remote], [0, 1, 128])
  return out.code === 0
    ? success('tracked', `Tracking ${remote} as ${local}`, out.stderr)
    : failure('track-failed', out.stderr)
}

/**
 * Attribute every line of one file to the commit that last changed it.
 * @param git - runner bound to the checkout.
 * @param path - repository-relative path.
 * @param revision - revision to blame.
 * @param maxLines - line bound of the listing.
 * @returns the attribution.
 */
export async function blame(git: Git, path: string, revision: string, maxLines: number): Promise<ScmBlame> {
  // --porcelain prints one commit's metadata only at its first sighting, so the
  // output stays far below --line-porcelain (which repeats it per line group)
  // and fits the runner's output bound for realistically sized files.
  const out = await git(['blame', '--porcelain', revision, '--', path], [0, 128])
  return parseBlame(out.stdout, path, revision, maxLines)
}

/**
 * Parse `git blame --porcelain` output. Every attributed line is one header of
 * `sha original-line final-line [group-size]` plus one tab-prefixed content
 * record; a commit's `author`/`author-time` block appears only the first time
 * that commit is seen, so later headers of an already-seen commit carry no
 * metadata and the collected block is reused.
 * @param stdout - porcelain text to parse.
 * @param path - blamed repository-relative path.
 * @param revision - blamed revision, echoed into the result.
 * @param maxLines - line bound of the listing.
 * @returns the parsed attribution.
 */
export function parseBlame(stdout: string, path: string, revision: string, maxLines: number): ScmBlame {
  /** Commit metadata, filled at each commit's first sighting. */
  const metas = new Map<string, { author: string; time: number }>()
  const lines: ScmBlameLine[] = []
  let commit = ''
  let author = ''
  let time = 0
  let number = 0
  for (const raw of stdout.split(/\r?\n/)) {
    if (raw.startsWith('\t')) {
      if (commit !== '' && !metas.has(commit)) metas.set(commit, { author, time })
      const meta = metas.get(commit)
      lines.push({
        line: number,
        commit,
        short: commit.slice(0, 7),
        author: meta?.author ?? '',
        time: (meta?.time ?? 0) * 1000,
        text: raw.slice(1),
      })
      number += 1
      if (lines.length >= maxLines) return { path, revision, lines, truncated: true }
      continue
    }
    const header = /^([0-9a-f]{40}) \d+ (\d+)/.exec(raw)
    if (header !== null) {
      commit = header[1] ?? ''
      number = Number.parseInt(header[2] ?? '0', 10)
      author = ''
      time = 0
      continue
    }
    if (raw.startsWith('author ')) author = raw.slice('author '.length)
    else if (raw.startsWith('author-time ')) time = Number.parseInt(raw.slice('author-time '.length), 10) || 0
  }
  return { path, revision, lines, truncated: false }
}

/**
 * Rename one local branch.
 * @param git - runner bound to the checkout.
 * @param from - current name.
 * @param to - new name.
 * @returns the outcome.
 */
export async function renameBranch(git: Git, from: string, to: string): Promise<ScmOperation> {
  const out = await git(['branch', '-m', from, to], [0, 1, 128])
  return out.code === 0
    ? success('branch-renamed', `Renamed ${from} to ${to}`, out.stdout)
    : failure('branch-rename-failed', out.stderr)
}

/**
 * Delete a branch on its remote.
 * @param git - runner bound to the checkout.
 * @param remote - remote-tracking ref such as `origin/feature`.
 * @returns the outcome.
 */
export async function deleteRemoteBranch(git: Git, remote: string): Promise<ScmOperation> {
  const cut = remote.indexOf('/')
  if (cut === -1) return failure('branch-delete-failed', 'Not a remote-tracking branch')
  const remoteName = remote.slice(0, cut)
  const branchName = remote.slice(cut + 1)
  const out = await git(['push', remoteName, '--delete', branchName], [0, 1, 128])
  return out.code === 0
    ? success('branch-deleted', `Deleted ${remote} on the remote`, out.stdout)
    : failure('branch-delete-failed', out.stderr)
}

/**
 * List every shelf of the repository.
 * @param git - runner bound to the checkout.
 * @returns the shelves, newest first.
 */
export async function listShelves(git: Git): Promise<readonly ScmShelf[]> {
  const out = await git([
    'for-each-ref',
    `--format=%(refname:short)${TAB}%(objectname)${TAB}%(creatordate:unix)${TAB}%(subject)`,
    'refs/dsh-shelves',
  ], [0, 128])
  const shelves: ScmShelf[] = []
  for (const line of out.stdout.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [ref = '', commit = '', time = '0', subject = ''] = line.split(TAB)
    shelves.push({
      name: ref.replace(/^dsh-shelves\//, ''),
      commit,
      time: Number.parseInt(time, 10) * 1000,
      subject,
    })
  }
  return shelves.sort((left, right) => right.time - left.time)
}

/**
 * Store the tracked working-tree changes as a shelf commit without touching HEAD.
 * @param git - runner bound to the checkout.
 * @param name - shelf name under `refs/dsh-shelves/`.
 * @param keep - keep the changes in the working tree too; false reverts them (Plastic's Keep versus Undo choice).
 * @returns the outcome; a kept stash entry is reported when dropping it fails.
 */
export async function createShelf(git: Git, name: string, keep: boolean): Promise<ScmOperation> {
  const pushed = await git(['stash', 'push', '--include-untracked', '-m', name], [0, 1, 128])
  if (pushed.code !== 0) {
    if (/no local changes/i.test(`${pushed.stdout}${pushed.stderr}`)) {
      return failure('nothing-to-shelve', 'No local changes to shelve')
    }
    return failure('shelf-failed', pushed.stderr)
  }
  const resolved = await git(['rev-parse', 'stash@{0}'], [0, 128])
  const commit = resolved.stdout.trim()
  const out = await git(['update-ref', `refs/dsh-shelves/${name}`, commit], [0, 128])
  if (out.code !== 0) {
    // The stash still holds the changes; keeping it keeps the working-tree edits recoverable.
    return failure('shelf-failed', out.stderr.length > 0 ? out.stderr : 'The shelf ref was not written; the stash entry was kept')
  }
  if (keep) {
    const applied = await git(['stash', 'apply', 'stash@{0}'], [0, 1, 128])
    if (applied.code !== 0) {
      return failure('shelf-failed', `Shelved as ${name}, but restoring the working tree failed: ${firstLine(applied.stderr)}`)
    }
  }
  const dropped = await git(['stash', 'drop', 'stash@{0}'], [0, 128])
  if (dropped.code !== 0) {
    return success('shelved', `Shelved as ${name}, but its stash entry could not be dropped`, commit)
  }
  return success('shelved', `Shelved as ${name}`, commit)
}

/**
 * Apply one shelf to the working tree, keeping the shelf.
 * @param git - runner bound to the checkout.
 * @param name - shelf name.
 * @returns the outcome.
 */
export async function applyShelf(git: Git, name: string): Promise<ScmOperation> {
  const ref = `refs/dsh-shelves/${name}`
  const resolved = await git(['rev-parse', '--verify', ref], [0, 128])
  if (resolved.code !== 0) return failure('shelf-missing', 'No such shelf')
  const out = await git(['stash', 'apply', resolved.stdout.trim()], [0, 1, 128])
  if (out.code === 0) return success('unshelved', `Applied shelf ${name}`, out.stdout)
  const conflicts = await conflicted(git)
  if (conflicts.length > 0) {
    return { ok: false, code: 'conflicted', message: `Conflicts applying ${name}`, output: out.stderr, conflicts }
  }
  return failure('unshelve-failed', out.stderr)
}

/**
 * Delete one shelf.
 * @param git - runner bound to the checkout.
 * @param name - shelf name.
 * @returns the outcome.
 */
export async function deleteShelf(git: Git, name: string): Promise<ScmOperation> {
  const out = await git(['update-ref', '-d', `refs/dsh-shelves/${name}`], [0, 128])
  return out.code === 0
    ? success('shelf-deleted', `Deleted shelf ${name}`, out.stdout)
    : failure('shelf-delete-failed', out.stderr)
}

/**
 * Push every shelf to the origin remote.
 * @param git - runner bound to the checkout.
 * @returns the outcome.
 */
export async function pushShelves(git: Git): Promise<ScmOperation> {
  const shelves = await listShelves(git)
  if (shelves.length === 0) return success('shelves-pushed', 'No shelves to push', '')
  const out = await git(['push', 'origin', 'refs/dsh-shelves/*:refs/dsh-shelves/*'], [0, 1, 128])
  return out.code === 0
    ? success('shelves-pushed', `Pushed ${shelves.length} shelf(s)`, out.stdout)
    : failure('shelves-push-failed', out.stderr)
}

/**
 * Fetch every shelf from the origin remote.
 * @param git - runner bound to the checkout.
 * @returns the outcome.
 */
export async function pullShelves(git: Git): Promise<ScmOperation> {
  const out = await git(['fetch', 'origin', 'refs/dsh-shelves/*:refs/dsh-shelves/*'], [0, 1, 128])
  if (out.code !== 0) return failure('shelves-pull-failed', out.stderr)
  const shelves = await listShelves(git)
  return success('shelves-pulled', `Fetched shelves (${shelves.length})`, out.stdout)
}

/**
 * Search every commit message in the repository.
 * @param git - runner bound to the checkout.
 * @param query - fixed text the message must contain, ignoring case.
 * @param max - result bound.
 * @returns matching commits, newest first.
 */
export async function searchCommits(git: Git, query: string, max: number): Promise<readonly ScmCommit[]> {
  const out = await git([
    'log', '--all', '--regexp-ignore-case', '--fixed-strings', `--grep=${query}`,
    `--max-count=${max}`, `--format=%H${UNIT}%P${UNIT}%an${UNIT}%ae${UNIT}%ct${UNIT}%s${UNIT}%D`,
  ], [0, 128])
  return parseCommits(out.stdout)
}

/**
 * List the commits that changed one path.
 * @param git - runner bound to the checkout.
 * @param path - repository-relative path.
 * @param max - result bound.
 * @returns the commits, newest first.
 */
export async function fileHistory(git: Git, path: string, max: number): Promise<readonly ScmCommit[]> {
  const out = await git([
    'log', '--follow', `--max-count=${max}`,
    `--format=%H${UNIT}%P${UNIT}%an${UNIT}%ae${UNIT}%ct${UNIT}%s${UNIT}%D`, '--', path,
  ], [0, 128])
  return parseCommits(out.stdout)
}

/**
 * Check out one commit into a detached working copy.
 * @param git - runner bound to the checkout.
 * @param commit - commit object name.
 * @returns the outcome.
 */
export async function checkoutCommit(git: Git, commit: string): Promise<ScmOperation> {
  const out = await git(['checkout', '--detach', commit], [0, 1, 128])
  return out.code === 0
    ? success('checked-out', `Working copy moved to ${commit.slice(0, 7)}`, out.stderr)
    : failure('checkout-failed', out.stderr)
}

/**
 * Rebase the checked-out branch onto another revision.
 * @param git - runner bound to the checkout.
 * @param onto - revision to replay onto.
 * @returns the outcome; `conflicted` lists the unresolved paths.
 */
export async function rebase(git: Git, onto: string): Promise<ScmOperation> {
  const out = await git(['rebase', onto], [0, 1, 128])
  if (out.code === 0) return success('rebased', `Rebased onto ${onto}`, out.stdout)
  const conflicts = await conflicted(git)
  if (conflicts.length > 0) {
    return { ok: false, code: 'conflicted', message: `Conflicts rebasing onto ${onto}`, output: out.stderr, conflicts }
  }
  return failure('rebase-failed', out.stderr)
}

/**
 * Apply one commit onto the checked-out branch.
 * @param git - runner bound to the checkout.
 * @param commit - commit to pick.
 * @returns the outcome; `conflicted` lists the unresolved paths.
 */
export async function cherryPick(git: Git, commit: string): Promise<ScmOperation> {
  const out = await git(['cherry-pick', commit], [0, 1, 128])
  if (out.code === 0) return success('cherry-picked', `Picked ${commit.slice(0, 7)}`, out.stdout)
  const conflicts = await conflicted(git)
  if (conflicts.length > 0) {
    return { ok: false, code: 'conflicted', message: `Conflicts picking ${commit.slice(0, 7)}`, output: out.stderr, conflicts }
  }
  return failure('cherry-pick-failed', out.stderr)
}

/** Notes ref holding changeset review comments. */
const REVIEW_NOTES = 'refs/notes/dsh-reviews'

/**
 * Read the review comments attached to one commit.
 * @param git - runner bound to the checkout.
 * @param commit - commit object name.
 * @returns the comments; empty when the commit carries none.
 */
export async function readReviewComments(git: Git, commit: string): Promise<readonly ScmReviewComment[]> {
  const out = await git(['notes', `--ref=${REVIEW_NOTES}`, 'show', commit], [0, 1, 128])
  if (out.code !== 0) return []
  try {
    const parsed: unknown = JSON.parse(out.stdout)
    return Array.isArray(parsed) ? parsed.filter(isReviewComment) : []
  } catch {
    return []
  }
}

/**
 * Append one review comment to a commit.
 * @param git - runner bound to the checkout.
 * @param commit - commit object name.
 * @param body - comment text.
 * @param anchor - optional diff path and line anchor.
 * @returns the commit's comments after the write.
 * @throws when Git refuses to write the notes ref.
 */
export async function addReviewComment(
  git: Git,
  commit: string,
  body: string,
  anchor: ScmCommentAnchor | null,
): Promise<readonly ScmReviewComment[]> {
  const existing = await readReviewComments(git, commit)
  const named = await git(['config', 'user.name'], [0, 1, 128])
  const comment: ScmReviewComment = {
    id: `${Date.now().toString(36)}-${existing.length}`,
    body,
    author: named.code === 0 && named.stdout.trim().length > 0 ? named.stdout.trim() : 'unknown',
    time: Date.now(),
    anchor,
  }
  const next = [...existing, comment]
  const out = await git(['notes', `--ref=${REVIEW_NOTES}`, 'add', '-f', '-m', JSON.stringify(next), commit], [0, 1, 128])
  if (out.code !== 0) throw new Error(firstLine(out.stderr))
  return next
}

/**
 * Remove one review comment from a commit.
 * @param git - runner bound to the checkout.
 * @param commit - commit object name.
 * @param id - comment identifier.
 * @returns the commit's comments after the write.
 * @throws when Git refuses to write the notes ref.
 */
export async function deleteReviewComment(git: Git, commit: string, id: string): Promise<readonly ScmReviewComment[]> {
  const existing = await readReviewComments(git, commit)
  const next = existing.filter(comment => comment.id !== id)
  if (next.length === existing.length) return existing
  const args = next.length === 0
    ? ['notes', `--ref=${REVIEW_NOTES}`, 'remove', commit]
    : ['notes', `--ref=${REVIEW_NOTES}`, 'add', '-f', '-m', JSON.stringify(next), commit]
  const out = await git(args, [0, 1, 128])
  if (out.code !== 0) throw new Error(firstLine(out.stderr))
  return next
}

/**
 * Narrow one parsed note entry to a review comment.
 * @param value - parsed JSON value.
 * @returns whether the value is a review comment.
 */
function isReviewComment(value: unknown): value is ScmReviewComment {
  if (typeof value !== 'object' || value === null) return false
  if (!('id' in value) || typeof value.id !== 'string') return false
  if (!('body' in value) || typeof value.body !== 'string') return false
  if (!('author' in value) || typeof value.author !== 'string') return false
  if (!('time' in value) || typeof value.time !== 'number') return false
  if (!('anchor' in value) || value.anchor === null) return true
  const anchor = value.anchor
  if (typeof anchor !== 'object' || anchor === null) return false
  if (!('path' in anchor) || typeof anchor.path !== 'string') return false
  if (!('side' in anchor) || (anchor.side !== 'L' && anchor.side !== 'R')) return false
  if (!('line' in anchor) || typeof anchor.line !== 'number') return false
  return true
}

/**
 * Push the review-comment notes to the origin remote.
 * @param git - runner bound to the checkout.
 * @returns the outcome.
 */
export async function pushReviewNotes(git: Git): Promise<ScmOperation> {
  const listed = await git(['notes', `--ref=${REVIEW_NOTES}`, 'list'], [0, 1, 128])
  if (listed.code !== 0 || listed.stdout.trim().length === 0) {
    return success('notes-pushed', 'No review comments to push', '')
  }
  const out = await git(['push', 'origin', `${REVIEW_NOTES}:${REVIEW_NOTES}`], [0, 1, 128])
  return out.code === 0
    ? success('notes-pushed', 'Pushed review comments', out.stdout)
    : failure('notes-push-failed', out.stderr)
}

/**
 * Fetch the review-comment notes from the origin remote.
 * @param git - runner bound to the checkout.
 * @returns the outcome.
 */
export async function pullReviewNotes(git: Git): Promise<ScmOperation> {
  const out = await git(['fetch', 'origin', `+${REVIEW_NOTES}:${REVIEW_NOTES}`], [0, 1, 128])
  return out.code === 0
    ? success('notes-pulled', 'Fetched review comments', out.stdout)
    : failure('notes-pull-failed', out.stderr)
}

/**
 * List every label (tag) in the repository.
 * @param git - runner bound to the checkout.
 * @returns the labels, newest first.
 */
export async function listTags(git: Git): Promise<readonly ScmTag[]> {
  const out = await git([
    'for-each-ref',
    `--format=%(refname:short)${TAB}%(objectname)${TAB}%(*objectname)${TAB}%(creatordate:unix)${TAB}%(subject)`,
    'refs/tags',
  ], [0, 128])
  const tags: ScmTag[] = []
  for (const line of out.stdout.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [name = '', object = '', peeled = '', time = '0', subject = ''] = line.split(TAB)
    tags.push({
      name,
      commit: peeled.length > 0 ? peeled : object,
      time: Number.parseInt(time, 10) * 1000,
      subject,
    })
  }
  return tags.sort((left, right) => right.time - left.time)
}

/**
 * Create a lightweight or annotated label.
 * @param git - runner bound to the checkout.
 * @param name - label name.
 * @param target - commit or branch the label points at.
 * @param message - annotation; a non-empty message creates an annotated tag.
 * @returns the outcome.
 */
export async function createTag(git: Git, name: string, target: string, message?: string): Promise<ScmOperation> {
  const args = message === undefined || message.length === 0
    ? ['tag', name, target]
    : ['tag', '-a', name, target, '-m', message]
  const out = await git(args, [0, 128])
  return out.code === 0
    ? success('tagged', `Labelled ${target.slice(0, 7)} as ${name}`, out.stdout)
    : failure('tag-failed', out.stderr)
}

/**
 * Delete one label.
 * @param git - runner bound to the checkout.
 * @param name - label name.
 * @returns the outcome.
 */
export async function deleteTag(git: Git, name: string): Promise<ScmOperation> {
  const out = await git(['tag', '-d', name], [0, 1, 128])
  return out.code === 0
    ? success('tag-deleted', `Deleted label ${name}`, out.stdout)
    : failure('tag-delete-failed', out.stderr)
}

/**
 * Stage the named paths, including deletions.
 * @param git - runner bound to the checkout.
 * @param paths - repository-relative paths.
 * @returns the outcome.
 */
export async function stagePaths(git: Git, paths: readonly string[]): Promise<ScmOperation> {
  if (paths.length === 0) return failure('nothing-selected', 'No paths selected')
  const out = await git(['add', '--all', '--', ...paths], [0, 1, 128])
  return out.code === 0
    ? success('staged', `Staged ${paths.length} file(s)`, out.stdout)
    : failure('stage-failed', out.stderr)
}

/**
 * Remove the named paths from the index.
 * @param git - runner bound to the checkout.
 * @param paths - repository-relative paths.
 * @returns the outcome.
 */
export async function unstagePaths(git: Git, paths: readonly string[]): Promise<ScmOperation> {
  if (paths.length === 0) return failure('nothing-selected', 'No paths selected')
  const out = await git(['restore', '--staged', '--', ...paths], [0, 1, 128])
  if (out.code === 0) return success('unstaged', `Unstaged ${paths.length} file(s)`, out.stdout)
  const reset = await git(['reset', '--quiet', '--', ...paths], [0, 1, 128])
  return reset.code === 0
    ? success('unstaged', `Unstaged ${paths.length} file(s)`, reset.stdout)
    : failure('unstage-failed', reset.stderr.length > 0 ? reset.stderr : out.stderr)
}

/**
 * Commit exactly what the index holds, without staging anything else.
 * @param git - runner bound to the checkout.
 * @param message - commit message.
 * @returns the outcome.
 */
export async function commitPending(git: Git, message: string): Promise<ScmOperation> {
  const out = await git(['commit', '-m', message], [0, 1, 128])
  if (out.code === 0) return success('committed', 'Committed', out.stdout)
  const nothing = /nothing to commit|no changes added/i.test(`${out.stdout}${out.stderr}`)
  return {
    ok: false,
    code: nothing ? 'nothing-to-commit' : 'commit-failed',
    message: firstLine(out.stderr.length > 0 ? out.stderr : out.stdout),
    output: `${out.stdout}${out.stderr}`.trim(),
    conflicts: [],
  }
}

/**
 * Read one pending change's patch.
 * @param git - runner bound to the checkout.
 * @param path - repository-relative path.
 * @param staged - compare the index with HEAD instead of the working tree with the index.
 * @param untracked - whether the file is untracked, which Git has no patch for.
 * @param maxBytes - byte bound of the returned patch.
 * @returns the comparison.
 */
export async function diffChange(
  git: Git,
  path: string,
  staged: boolean,
  untracked: boolean,
  maxBytes: number,
): Promise<ScmFileDiff> {
  if (untracked) return { path, text: '', truncated: false, untracked: true }
  const args = staged
    ? ['diff', '--cached', '--no-color', '--no-ext-diff', '-M', '--', path]
    : ['diff', '--no-color', '--no-ext-diff', '-M', '--', path]
  const out = await git(args, [0, 128])
  const carried = truncateUtf8(out.stdout, maxBytes)
  return { path, text: carried.text, truncated: carried.truncated, untracked: false }
}

/**
 * Stage every change and commit it.
 * @param git - runner bound to the checkout.
 * @param message - commit message.
 * @returns the outcome.
 */
export async function commitAll(git: Git, message: string): Promise<ScmOperation> {
  const added = await git(['add', '--all'], [0, 128])
  if (added.code !== 0) return failure('add-failed', added.stderr)
  const commit = await git(['commit', '-m', message], [0, 1, 128])
  if (commit.code === 0) return success('committed', 'Committed', commit.stdout)
  const nothing = /nothing to commit|no changes added/i.test(`${commit.stdout}${commit.stderr}`)
  return {
    ok: false,
    code: nothing ? 'nothing-to-commit' : 'commit-failed',
    message: firstLine(commit.stderr.length > 0 ? commit.stderr : commit.stdout),
    output: `${commit.stdout}${commit.stderr}`.trim(),
    conflicts: [],
  }
}

/**
 * Continue the merge, rebase, cherry-pick, or revert the checkout is in.
 * @param git - runner bound to the checkout.
 * @param state - operation the checkout reported.
 * @returns the outcome.
 */
export async function continueOperation(git: Git, state: ScmRepo['state']): Promise<ScmOperation> {
  if (state === 'idle') return failure('no-operation', 'No operation in progress')
  const args = state === 'merging'
    ? ['commit', '--no-edit']
    : [state === 'rebasing' ? 'rebase' : state === 'cherry-picking' ? 'cherry-pick' : 'revert', '--continue']
  const out = await git(args, [0, 1, 128])
  if (out.code === 0) return success('continued', 'Continued the operation', out.stdout)
  return failure('continue-failed', out.stderr.length > 0 ? out.stderr : out.stdout)
}

/**
 * Abort the merge, rebase, cherry-pick, or revert the checkout is in.
 * @param git - runner bound to the checkout.
 * @param state - operation the checkout reported.
 * @returns the outcome.
 */
export async function abortOperation(git: Git, state: ScmRepo['state']): Promise<ScmOperation> {
  if (state === 'idle') return failure('no-operation', 'No operation in progress')
  const name = state === 'merging' ? 'merge' : state === 'rebasing' ? 'rebase' : state === 'cherry-picking' ? 'cherry-pick' : 'revert'
  const out = await git([name, '--abort'], [0, 1, 128])
  if (out.code === 0) return success('aborted', `Aborted the ${name}`, out.stdout)
  return failure('abort-failed', out.stderr.length > 0 ? out.stderr : out.stdout)
}

/**
 * Run a write that reports its own success summary.
 * @param git - runner bound to the checkout.
 * @param args - Git arguments of the write.
 * @param code - success code.
 * @param message - success summary.
 * @returns the outcome.
 */
async function perform(git: Git, args: readonly string[], code: string, message: string): Promise<ScmOperation> {
  const result = await git(args, [0, 1, 128])
  return result.code === 0
    ? success(code, message, result.stdout)
    : failure('git-failed', result.stderr)
}

/**
 * Resolve one conflicted path: take one side wholesale, or stage hand-edited content as-is.
 *
 * A side that deleted the file has no content to check out, so taking it records the deletion.
 * @param git - runner bound to the checkout.
 * @param path - conflicted repository path.
 * @param strategy - `ours`/`theirs` take that side; `mark` stages the working-tree content.
 * @returns the outcome.
 */
export async function resolveConflict(git: Git, path: string, strategy: 'ours' | 'theirs' | 'mark'): Promise<ScmOperation> {
  const stages = await unmergedStages(git, path)
  const kept = strategy === 'ours' ? stages.has(2) : strategy === 'theirs' ? stages.has(3) : stages.has(2) || stages.has(3)
  if (!kept) {
    const removed = await git(['rm', '-f', '--', path], [0, 1, 128])
    return removed.code === 0
      ? success('conflict-resolved', `Resolved ${path} by deletion`, removed.stdout)
      : failure('resolve-failed', removed.stderr)
  }
  if (strategy !== 'mark') {
    const picked = await git(['checkout', `--${strategy}`, '--', path], [0, 1, 128])
    if (picked.code !== 0) return failure('resolve-failed', picked.stderr)
  }
  const added = await git(['add', '--', path], [0, 1, 128])
  return added.code === 0
    ? success('conflict-resolved', `Resolved ${path}${strategy === 'mark' ? '' : ` using ${strategy}`}`, added.stdout)
    : failure('resolve-failed', added.stderr)
}

/**
 * Read the index stages an unmerged path carries.
 * @param git - runner bound to the checkout.
 * @param path - conflicted repository path.
 * @returns the stage numbers, where 2 is ours and 3 is theirs.
 */
async function unmergedStages(git: Git, path: string): Promise<ReadonlySet<number>> {
  const out = await git(['ls-files', '-u', '-z', '--', path], [0, 128])
  const stages = new Set<number>()
  for (const entry of out.stdout.split('\0')) {
    const cut = entry.indexOf('\t')
    if (cut === -1) continue
    const stage = Number.parseInt(entry.slice(0, cut).split(' ')[2] ?? '', 10)
    if (Number.isInteger(stage)) stages.add(stage)
  }
  return stages
}

/**
 * Build a successful outcome.
 * @param code - outcome code.
 * @param message - summary.
 * @param output - command output.
 * @returns the outcome.
 */
function success(code: string, message: string, output: string): ScmOperation {
  return { ok: true, code, message, output: output.trim(), conflicts: [] }
}

/**
 * Build a failed outcome from a Git stream.
 * @param code - outcome code.
 * @param stderr - failed command's diagnostic stream.
 * @returns the outcome.
 */
function failure(code: string, stderr: string): ScmOperation {
  return { ok: false, code, message: firstLine(stderr), output: stderr.trim(), conflicts: [] }
}

/**
 * Bound patch text to a byte budget without splitting a code point.
 * @param text - full patch text.
 * @param maxBytes - byte bound of the carried text.
 * @returns the carried text and whether the full text exceeded the bound.
 */
function truncateUtf8(text: string, maxBytes: number): { text: string; truncated: boolean } {
  const bytes = Buffer.from(text, 'utf8')
  if (bytes.byteLength <= maxBytes) return { text, truncated: false }
  // Dangling bytes of a cut multi-byte sequence decode as U+FFFD at the tail.
  return { text: bytes.subarray(0, maxBytes).toString('utf8'), truncated: true }
}

/**
 * Parse `--left-right --count` output.
 * @param out - command output.
 * @returns ahead and behind counts.
 */
function parseCounts(out: { stdout: string }): { ahead: number; behind: number } | null {
  const [left, right] = out.stdout.trim().split(/\s+/)
  if (left === undefined || right === undefined) return null
  return { ahead: Number.parseInt(left, 10) || 0, behind: Number.parseInt(right, 10) || 0 }
}

/**
 * Parse `for-each-ref` rows of local and remote branches.
 * @param out - command output.
 * @returns the branches, locals first.
 */
function parseBranches(out: string): readonly ScmBranch[] {
  const branches: ScmBranch[] = []
  for (const line of out.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [ref = '', head = '', upstream = '', marker = '', author = '', time = '0', subject = ''] = line.split(TAB)
    const remote = ref.startsWith('refs/remotes/')
    if (remote && ref.endsWith('/HEAD')) continue
    const name = ref.replace(/^refs\/heads\//, '').replace(/^refs\/remotes\//, '')
    branches.push({
      name,
      remote,
      head,
      current: marker.trim() === '*',
      upstream: upstream === '' ? null : upstream,
      ahead: 0,
      behind: 0,
      author,
      time: Number.parseInt(time, 10) * 1000,
      subject,
      merged: false,
      mergedAt: null,
    })
  }
  return branches.sort((left, right) => Number(left.remote) - Number(right.remote) || left.name.localeCompare(right.name))
}

/**
 * Fill each local branch's distance to its upstream.
 * @param git - runner bound to the checkout.
 * @param branches - listed branches.
 * @returns the branches with ahead and behind counts.
 */
async function withTracking(git: Git, branches: readonly ScmBranch[]): Promise<readonly ScmBranch[]> {
  const tracked = branches.filter(branch => !branch.remote && branch.upstream !== null).slice(0, 12)
  if (tracked.length === 0) return branches
  const counts = await Promise.all(tracked.map(async (branch) => {
    const out = await git(['rev-list', '--left-right', '--count', `${branch.name}...${branch.upstream}`], [0, 128])
    const [ahead = '', behind = ''] = out.stdout.trim().split(/\s+/)
    return [branch.name, { ahead: Number.parseInt(ahead, 10) || 0, behind: Number.parseInt(behind, 10) || 0 }] as const
  }))
  const byName = new Map(counts)
  return branches.map((branch) => {
    const count = byName.get(branch.name)
    return count === undefined ? branch : { ...branch, ...count }
  })
}

/**
 * Parse the bounded `log` output.
 * @param out - command output.
 * @returns the commits in the order Git printed them.
 */
function parseCommits(out: string): readonly ScmCommit[] {
  const commits: ScmCommit[] = []
  for (const line of out.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [id = '', parents = '', author = '', email = '', time = '0', subject = '', decoration = ''] = line.split(UNIT)
    commits.push({
      id,
      short: id.slice(0, 7),
      parents: parents.split(' ').filter(part => part.length > 0),
      author,
      email,
      time: Number.parseInt(time, 10) * 1000,
      subject,
      refs: parseDecorations(decoration),
    })
  }
  return commits
}

/**
 * Split a `%D` decoration list into individual names.
 * @param decoration - decorated refs from `log`.
 * @returns ref names without the `HEAD ->` arrow.
 */
function parseDecorations(decoration: string): readonly string[] {
  return decoration.split(',').map(part => part.trim()).filter(part => part.length > 0)
    .map(part => part.replace(/^HEAD -> /, ''))
}

/**
 * Parse `status --porcelain=v2 -z` entries.
 * @param out - NUL-separated command output.
 * @returns the pending changes sorted by path, and the unmerged paths with their state.
 */
function parseChanges(out: string): { changes: readonly ScmChange[]; conflicts: readonly ScmConflict[] } {
  const parts = out.split('\0')
  const changes: ScmChange[] = []
  const conflicts: ScmConflict[] = []
  for (let index = 0; index < parts.length; index += 1) {
    const entry = parts[index]
    if (entry === undefined || entry.length === 0) continue
    if (entry.startsWith('# ')) continue
    const kind = entry[0]
    if (kind === '?') {
      changes.push({ path: entry.slice(2), status: 'untracked', staged: false, unstaged: true, from: null })
      continue
    }
    if (kind === 'u') {
      const fields = entry.split(' ')
      const path = fields.slice(10).join(' ')
      if (path.length === 0) continue
      changes.push({ path, status: 'conflicted', staged: false, unstaged: true, from: null })
      conflicts.push({ path, kind: conflictKind(fields[1] ?? 'UU'), move: null })
      continue
    }
    if (kind !== '1' && kind !== '2') continue
    const fields = entry.split(' ')
    const xy = fields[1] ?? '..'
    const path = fields.slice(kind === '1' ? 8 : 9).join(' ')
    let from: string | null = null
    if (kind === '2') {
      const original = parts[index + 1]
      if (original !== undefined && original.length > 0) from = original
      index += 1
    }
    if (path.length === 0) continue
    const x = xy[0] ?? '.'
    const y = xy[1] ?? '.'
    changes.push({
      path,
      status: statusOf(x, y),
      staged: x !== '.' && x !== ' ',
      unstaged: y !== '.' && y !== ' ',
      from,
    })
  }
  return {
    changes: changes.sort((left, right) => left.path.localeCompare(right.path)),
    conflicts: conflicts.sort((left, right) => left.path.localeCompare(right.path)),
  }
}

/**
 * Unmerged state of one porcelain `u` entry.
 * @param xy - unmerged XY pair.
 * @returns the conflict kind; `UU` is the fallback for pairs Git does not document.
 */
function conflictKind(xy: string): ScmConflict['kind'] {
  switch (xy) {
    case 'AA': return 'both-added'
    case 'AU': return 'added-by-us'
    case 'UA': return 'added-by-them'
    case 'DU': return 'deleted-by-us'
    case 'UD': return 'deleted-by-them'
    case 'DD': return 'both-deleted'
    default: return 'both-modified'
  }
}

/**
 * Attach the rename either side made for a conflicted path.
 *
 * A path either side renamed keeps its conflict at the new name, so the origin comes from comparing
 * that side with the merge base. Detection only runs for a merge with conflicts, because a rebase or
 * cherry-pick has no merge base to compare.
 * @param git - runner bound to the checkout.
 * @param conflicts - parsed unmerged paths.
 * @param state - operation the checkout is in.
 * @returns the conflicts, each carrying its rename when one was detected.
 */
async function withMoves(
  git: Git,
  conflicts: readonly ScmConflict[],
  state: ScmRepo['state'],
): Promise<readonly ScmConflict[]> {
  if (state !== 'merging' || conflicts.length === 0) return conflicts
  const base = await git(['merge-base', 'HEAD', 'MERGE_HEAD'], [0, 128])
  if (base.code !== 0) return conflicts
  const sides = [
    { by: 'ours' as const, pairs: await renames(git, base.stdout.trim(), 'HEAD') },
    { by: 'theirs' as const, pairs: await renames(git, base.stdout.trim(), 'MERGE_HEAD') },
  ]
  return conflicts.map((conflict) => {
    for (const side of sides) {
      const source = [...side.pairs].find(([, to]) => to === conflict.path)?.[0]
      if (source !== undefined) return { ...conflict, move: { path: source, by: side.by } }
    }
    return conflict
  })
}

/**
 * Read the renames between the merge base and one side.
 * @param git - runner bound to the checkout.
 * @param base - merge base revision.
 * @param side - revision of one side of the merge.
 * @returns the path each rename started from mapped to its destination.
 */
async function renames(git: Git, base: string, side: string): Promise<ReadonlyMap<string, string>> {
  const out = await git(['diff', '--name-status', '-M', '--diff-filter=R', '-z', base, side], [0, 128])
  const entries = out.stdout.split('\0').filter(entry => entry.length > 0)
  const pairs = new Map<string, string>()
  for (let index = 0; index + 2 < entries.length; index += 3) {
    const from = entries[index + 1]
    const to = entries[index + 2]
    if (from !== undefined && to !== undefined) pairs.set(from, to)
  }
  return pairs
}

/**
 * Kind of one porcelain XY pair.
 * @param x - index status.
 * @param y - worktree status.
 * @returns the change kind.
 */
function statusOf(x: string, y: string): ScmChange['status'] {
  const code = y !== '.' && y !== ' ' ? y : x
  switch (code) {
    case 'A': return 'added'
    case 'D': return 'deleted'
    case 'R': return 'renamed'
    case 'C': return 'added'
    case 'U': return 'conflicted'
    default: return 'modified'
  }
}

/**
 * Count pending changes by kind.
 * @param changes - parsed changes.
 * @returns the counts the status strip shows.
 */
function countChanges(changes: readonly ScmChange[]): ScmStatus {
  let staged = 0
  let modified = 0
  let untracked = 0
  let conflicts = 0
  for (const change of changes) {
    if (change.status === 'untracked') {
      untracked += 1
      continue
    }
    if (change.status === 'conflicted') {
      conflicts += 1
      continue
    }
    if (change.staged) staged += 1
    if (change.unstaged) modified += 1
  }
  return { staged, modified, untracked, conflicts }
}

/**
 * Read which multi-step operation the checkout is in.
 * @param git - runner bound to the checkout.
 * @returns the state.
 */
export async function repoState(git: Git): Promise<ScmRepo['state']> {
  return await readState(git)
}

/**
 * Read which multi-step operation the checkout is in.
 * @param git - runner bound to the checkout.
 * @returns the state.
 */
async function readState(git: Git): Promise<ScmRepo['state']> {
  const probe = async (ref: string): Promise<boolean> => (await git(['rev-parse', '-q', '--verify', ref], [0, 1, 128])).code === 0
  if (await probe('MERGE_HEAD')) return 'merging'
  if (await probe('REBASE_HEAD')) return 'rebasing'
  if (await probe('CHERRY_PICK_HEAD')) return 'cherry-picking'
  if (await probe('REVERT_HEAD')) return 'reverting'
  return 'idle'
}

/**
 * Parse `show --numstat` rows.
 * @param out - command output.
 * @returns the changed files; binary files carry zero counts.
 */
function parseNumstat(out: string): readonly ScmFileChange[] {
  const files: ScmFileChange[] = []
  for (const line of out.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [added = '', deleted = '', ...rest] = line.split(TAB)
    const path = rest.join(TAB)
    if (path.length === 0) continue
    files.push({
      path,
      additions: Number.parseInt(added, 10) || 0,
      deletions: Number.parseInt(deleted, 10) || 0,
    })
  }
  return files
}
