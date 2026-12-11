/**
 * Exercise the panel's writes against throwaway repositories.
 *
 * The panel reaches Git only through the functions in `src/repo.ts`, so this
 * script passes them a real runner and checks the resulting repository state.
 * Run with `pnpm exec tsx scripts/verify-ops.ts`.
 */

import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Git } from '../src/git.ts'
import {
  abortOperation, addReviewComment, applyShelf, blame, checkout, checkoutCommit, cherryPick, commitAll, commitPending, compareDiff,
  compareRefs, continueOperation, createBranch, createShelf, createTag, deleteBranch, deleteRemoteBranch, deleteReviewComment,
  deleteShelf, deleteTag, diffChange, fetchAll, fileHistory, incomingDiff, listShelves, listTags, listWorktrees, merge,
  previewMerge, pull, pullReviewNotes, pullShelves, push, pushBranch, pushReviewNotes, pushShelves, readIncoming, readReviewComments,
  readSnapshot, rebase, renameBranch, repoState, searchCommits, stagePaths, trackRemote, unstagePaths,
} from '../src/repo.ts'

const exec = promisify(execFile)
const failures: string[] = []

/** Git runner over child processes, shaped like the panel's sandboxed runner. */
function runner(cwd: string): Git {
  return async (args, allow = [0]) => {
    try {
      const result = await exec('git', args, {
        cwd,
        maxBuffer: 8 << 20,
        env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' },
      })
      return { stdout: result.stdout, stderr: result.stderr, code: 0 }
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string; code?: number }
      const code = typeof failure.code === 'number' ? failure.code : 1
      if (!allow.includes(code)) throw new Error(`git ${args[0]} failed (${code}): ${failure.stderr ?? ''}`)
      return { stdout: failure.stdout ?? '', stderr: failure.stderr ?? '', code }
    }
  }
}

/**
 * Record one check.
 * @param label - what was verified.
 * @param ok - whether it held.
 * @param detail - observed value when it failed.
 */
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`PASS  ${label}`)
    return
  }
  failures.push(label)
  console.log(`FAIL  ${label}${detail === '' ? '' : ` 鈥?${detail}`}`)
}

/**
 * Run one Git command and return its trimmed output.
 * @param cwd - repository directory.
 * @param args - Git arguments.
 * @returns standard output.
 */
async function git(cwd: string, args: readonly string[]): Promise<string> {
  const result = await exec('git', args, { cwd, env: { ...process.env, LC_ALL: 'C' } })
  return result.stdout.trim()
}

/**
 * Create a repository with one commit.
 * @param root - parent directory.
 * @param name - directory name.
 * @returns the repository path.
 */
async function repo(root: string, name: string): Promise<string> {
  const path = join(root, name)
  await exec('git', ['init', '-b', 'main', path], { env: { ...process.env, LC_ALL: 'C' } })
  await git(path, ['config', 'user.email', 'panel@example.com'])
  await git(path, ['config', 'user.name', 'Panel Test'])
  await writeFile(join(path, 'a.txt'), 'one\n')
  await git(path, ['add', '.'])
  await git(path, ['commit', '-m', 'init'])
  return path
}

const root = await mkdtemp(join(tmpdir(), 'dsh-scm-'))
try {
  const main = await repo(root, 'main')
  const gitMain = runner(main)

  // Branch creation at HEAD.
  const created = await createBranch(gitMain, 'feature')
  check('createBranch reports success', created.ok, created.message)
  check('createBranch wrote refs/heads/feature', await git(main, ['rev-parse', 'feature']) === await git(main, ['rev-parse', 'HEAD']))

  // Work on the feature branch.
  await git(main, ['checkout', 'feature'])
  await writeFile(join(main, 'b.txt'), 'two\n')
  await git(main, ['add', '.'])
  await git(main, ['commit', '-m', 'feature work'])
  const featureHead = await git(main, ['rev-parse', 'HEAD'])

  // Diverging work on main, then a real merge.
  await git(main, ['checkout', 'main'])
  await writeFile(join(main, 'c.txt'), 'three\n')
  await git(main, ['add', '.'])
  await git(main, ['commit', '-m', 'main work'])
  const beforeMerge = await git(main, ['rev-parse', 'HEAD'])
  const merged = await merge(gitMain, 'feature')
  check('merge reports success', merged.ok, merged.message)
  const afterMerge = await git(main, ['rev-parse', 'HEAD'])
  check('merge created a commit', beforeMerge !== afterMerge)
  const parents = (await git(main, ['rev-list', '--parents', '-n', '1', 'HEAD'])).split(' ')
  check('merge commit has two parents', parents.length === 3, parents.join(' '))
  check('merge kept the feature file', (await git(main, ['show', 'HEAD:b.txt'])) === 'two')

  // Branch from another branch, by name.
  const fromBranch = await createBranch(gitMain, 'topic', 'feature')
  check('createBranch from a branch reports success', fromBranch.ok, fromBranch.message)
  check('branch-from-branch points at the feature head', await git(main, ['rev-parse', 'topic']) === featureHead)

  // Branch from a commit id.
  const fromCommit = await createBranch(gitMain, 'fromsha', featureHead)
  check('createBranch from a commit reports success', fromCommit.ok, fromCommit.message)
  check('branch-from-commit points at that commit', await git(main, ['rev-parse', 'fromsha']) === featureHead)

  const deleted = await deleteBranch(gitMain, 'fromsha')
  check('deleteBranch reports success', deleted.ok, deleted.message)

  // Remote: push, then a teammate's commit, then fetch and pull.
  const origin = join(root, 'origin.git')
  await exec('git', ['init', '--bare', origin], { env: { ...process.env, LC_ALL: 'C' } })
  await git(main, ['remote', 'add', 'origin', origin])
  const pushed = await push(gitMain, 'main')
  check('push reports success', pushed.ok, pushed.message)
  check('push created the remote branch', await git(origin, ['rev-parse', 'main']) === afterMerge)

  // Remote-only branch becomes a local tracking branch.
  await git(main, ['push', 'origin', 'feature:remote-only'])
  const tracked = await trackRemote(gitMain, 'origin/remote-only')
  check('trackRemote reports success', tracked.ok, tracked.message)
  check('trackRemote switched to the local branch', await git(main, ['rev-parse', '--abbrev-ref', 'HEAD']) === 'remote-only')
  check('trackRemote set the upstream', await git(main, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']) === 'origin/remote-only')
  await git(main, ['checkout', 'main'])

  const teammate = await exec('git', ['clone', '-b', 'main', origin, join(root, 'teammate')], { env: { ...process.env, LC_ALL: 'C' } })
  void teammate
  const mate = join(root, 'teammate')
  await git(mate, ['config', 'user.email', 'mate@example.com'])
  await git(mate, ['config', 'user.name', 'Teammate'])
  await writeFile(join(mate, 'd.txt'), 'four\n')
  await git(mate, ['add', '.'])
  await git(mate, ['commit', '-m', 'teammate work'])
  await git(mate, ['push', 'origin', 'main'])
  const mateHead = await git(mate, ['rev-parse', 'HEAD'])

  const fetched = await fetchAll(gitMain)
  check('fetch reports success', fetched.ok, fetched.message)
  check('fetch advanced origin/main', await git(main, ['rev-parse', 'origin/main']) === mateHead)

  const incoming = await readIncoming(gitMain, 100)
  check('readIncoming names the upstream', incoming.upstream === 'origin/main', String(incoming.upstream))
  check('readIncoming lists the teammate commit', incoming.commits.some(commit => commit.id === mateHead))
  check('readIncoming lists the changed file', incoming.files.some(file => file.path === 'd.txt' && file.status === 'added'))
  const incomingPatch = await incomingDiff(gitMain, 'd.txt', 100_000)
  check('incomingDiff shows the incoming change', incomingPatch.text.includes('four'), incomingPatch.text.slice(0, 60))

  const comparison = await compareRefs(gitMain, 'HEAD', 'origin/main', 'merge-base')
  check('compareRefs lists the incoming file', comparison.files.some(file => file.path === 'd.txt' && file.status === 'added'))
  check('compareRefs counts the incoming commit', comparison.commits === 1, String(comparison.commits))
  const direct = await compareRefs(gitMain, 'HEAD', 'origin/main', 'direct')
  check('compareRefs direct mode reports files', direct.files.length >= 1)
  const comparedPatch = await compareDiff(gitMain, 'HEAD', 'origin/main', 'merge-base', 'd.txt', 100_000)
  check('compareDiff shows the compared file', comparedPatch.text.includes('four'))

  const pulled = await pull(gitMain, 'origin/main')
  check('pull reports success', pulled.ok, pulled.message)
  check('pull advanced HEAD to the teammate commit', await git(main, ['rev-parse', 'HEAD']) === mateHead)
  check('pull materialized the teammate file', (await git(main, ['show', 'HEAD:d.txt'])) === 'four')

  // Checkout moves HEAD back to main and the file disappears.
  await git(main, ['checkout', 'feature'])
  const switched = await checkout(gitMain, 'main')
  check('checkout reports success', switched.ok, switched.message)
  check('checkout moved HEAD', await git(main, ['rev-parse', '--abbrev-ref', 'HEAD']) === 'main')

  // Worktree listing feeds the workspace switcher.
  await git(main, ['worktree', 'add', join(root, 'wt'), '-b', 'wt-branch'])
  const worktrees = await listWorktrees(gitMain)
  check('listWorktrees reports the main checkout', worktrees.some(tree => tree.path.replace(/\\/g, '/').endsWith('/main')))
  check('listWorktrees names the worktree branch', worktrees.some(tree => tree.branch === 'wt-branch'))

  // Commit-all stages and commits.
  await writeFile(join(main, 'e.txt'), 'five\n')
  const committed = await commitAll(gitMain, 'panel commit')
  check('commitAll reports success', committed.ok, committed.message)
  check('commitAll created the commit', (await git(main, ['log', '-1', '--format=%s'])) === 'panel commit')
  check('commitAll staged the new file', (await git(main, ['show', 'HEAD:e.txt'])) === 'five')

  // Pending changes: list, diff, stage, unstage, and check in.
  await writeFile(join(main, 'f.txt'), 'six\n')
  await writeFile(join(main, 'e.txt'), 'five changed\n')
  const limits = { maxCommits: 100, maxDiffBytes: 100_000 }
  const pending = await readSnapshot(gitMain, limits)
  check('snapshot lists the pending changes', pending.ok && pending.changes.length === 2, pending.ok ? String(pending.changes.length) : 'unreadable')
  check('snapshot kinds the untracked file', pending.ok && pending.changes.some(change => change.path === 'f.txt' && change.status === 'untracked'))
  check('snapshot kinds the modified file', pending.ok && pending.changes.some(change => change.path === 'e.txt' && change.status === 'modified'))

  const patch = await diffChange(gitMain, 'e.txt', false, false, 100_000)
  check('diffChange returns the working-tree patch', patch.text.includes('five changed'), patch.text.slice(0, 60))

  const staged = await stagePaths(gitMain, ['f.txt'])
  check('stagePaths reports success', staged.ok, staged.message)
  const afterStage = await readSnapshot(gitMain, limits)
  check('stagePaths marks the file staged', afterStage.ok && afterStage.changes.find(change => change.path === 'f.txt')?.staged === true)

  const unstaged = await unstagePaths(gitMain, ['f.txt'])
  check('unstagePaths reports success', unstaged.ok, unstaged.message)
  const afterUnstage = await readSnapshot(gitMain, limits)
  check('unstagePaths clears the staged mark', afterUnstage.ok && afterUnstage.changes.find(change => change.path === 'f.txt')?.staged === false)

  await stagePaths(gitMain, ['f.txt', 'e.txt'])
  const checkedIn = await commitPending(gitMain, 'pending commit')
  check('commitPending reports success', checkedIn.ok, checkedIn.message)
  check('commitPending committed the new file', (await git(main, ['show', 'HEAD:f.txt'])) === 'six')
  check('commitPending committed the modification', (await git(main, ['show', 'HEAD:e.txt'])) === 'five changed')

  // Labels and merge tracking.
  const headForTag = await git(main, ['rev-parse', 'HEAD'])
  const tagged = await createTag(gitMain, 'v1', headForTag)
  check('createTag reports success', tagged.ok, tagged.message)
  check('listTags lists the label', (await listTags(gitMain)).some(tag => tag.name === 'v1' && tag.commit === headForTag))
  const annotated = await createTag(gitMain, 'v2', headForTag, 'release')
  check('createTag annotates', annotated.ok, annotated.message)
  check('listTags peels annotated labels', (await listTags(gitMain)).some(tag => tag.name === 'v2' && tag.commit === headForTag))
  const removedTag = await deleteTag(gitMain, 'v1')
  check('deleteTag reports success', removedTag.ok, removedTag.message)
  check('deleteTag removes the label', !(await listTags(gitMain)).some(tag => tag.name === 'v1'))

  const mergedSnapshot = await readSnapshot(gitMain, limits)
  check('snapshot marks merged branches', mergedSnapshot.ok && mergedSnapshot.branches.find(branch => branch.name === 'feature')?.merged === true)
  check('snapshot names the merge point', mergedSnapshot.ok && mergedSnapshot.branches.find(branch => branch.name === 'feature')?.mergedAt === afterMerge)
  await git(main, ['checkout', '-b', 'unmerged'])
  await writeFile(join(main, 'g.txt'), 'seven\n')
  await git(main, ['add', '.'])
  await git(main, ['commit', '-m', 'unmerged'])
  await git(main, ['checkout', 'main'])
  const unmergedSnapshot = await readSnapshot(gitMain, limits)
  check('snapshot marks unmerged branches', unmergedSnapshot.ok && unmergedSnapshot.branches.find(branch => branch.name === 'unmerged')?.merged === false)
  check('snapshot leaves unmerged merge point empty', unmergedSnapshot.ok && unmergedSnapshot.branches.find(branch => branch.name === 'unmerged')?.mergedAt === null)

  // Blame, branch rename, and remote branch deletion.
  const blamed = await blame(gitMain, 'e.txt', 'HEAD', 1_000)
  check('blame attributes the lines', blamed.lines.length > 0)
  check('blame numbers lines from one', blamed.lines[0]?.line === 1)
  check('blame names the commits and authors', blamed.lines.every(line => line.commit.length === 40 && line.author.length > 0))

  const searched = await searchCommits(gitMain, 'panel commit', 10)
  check('searchCommits finds the commit', searched.some(commit => commit.subject === 'panel commit'))
  const history = await fileHistory(gitMain, 'e.txt', 10)
  check('fileHistory lists the commits touching the path', history.length >= 2, String(history.length))

  await createBranch(gitMain, 'tmp-rename')
  const renamed = await renameBranch(gitMain, 'tmp-rename', 'tmp-renamed')
  check('renameBranch reports success', renamed.ok, renamed.message)
  check('renameBranch moved the ref', (await git(main, ['branch', '--list', 'tmp-renamed'])).includes('tmp-renamed'))

  await git(main, ['push', 'origin', 'feature:to-delete'])
  const removedRemote = await deleteRemoteBranch(gitMain, 'origin/to-delete')
  check('deleteRemoteBranch reports success', removedRemote.ok, removedRemote.message)
  check('deleteRemoteBranch removed the remote ref', (await git(main, ['ls-remote', '--heads', 'origin', 'to-delete'])).trim() === '')

  // Push one local branch without switching to it.
  await createBranch(gitMain, 'to-push')
  const pushedBranch = await pushBranch(gitMain, 'to-push')
  check('pushBranch reports success', pushedBranch.ok, pushedBranch.message)
  check('pushBranch created the remote ref', (await git(main, ['ls-remote', '--heads', 'origin', 'to-push'])).includes('refs/heads/to-push'))
  await deleteRemoteBranch(gitMain, 'origin/to-push')
  await deleteBranch(gitMain, 'to-push')

  // Shelves: snapshot the tree, restore it, then drop the shelf.
  await writeFile(join(main, 'shelf.txt'), 'shelved\n')
  const shelved = await createShelf(gitMain, 's1', false)
  check('createShelf reports success', shelved.ok, shelved.message)
  check('createShelf removed the change from the tree', (await git(main, ['status', '--porcelain', '--', 'shelf.txt'])) === '')
  check('listShelves lists the shelf', (await listShelves(gitMain)).some(shelf => shelf.name === 's1'))
  const applied = await applyShelf(gitMain, 's1')
  check('applyShelf reports success', applied.ok, applied.message)
  const restored = await readFile(join(main, 'shelf.txt'), 'utf8').catch(() => '')
  check('applyShelf restored the file', restored.replace(/\r\n/g, '\n') === 'shelved\n', JSON.stringify(restored))
  const dropped = await deleteShelf(gitMain, 's1')
  check('deleteShelf reports success', dropped.ok, dropped.message)
  check('deleteShelf removes the shelf', !(await listShelves(gitMain)).some(shelf => shelf.name === 's1'))
  await rm(join(main, 'shelf.txt'), { force: true })

  // Shelves: keeping the changes in the tree still writes the shelf.
  await writeFile(join(main, 'shelf-keep.txt'), 'kept\n')
  const kept = await createShelf(gitMain, 's1-keep', true)
  check('createShelf keep reports success', kept.ok, kept.message)
  check('createShelf keep leaves the change in the tree', (await git(main, ['status', '--porcelain', '--', 'shelf-keep.txt'])).includes('shelf-keep.txt'))
  check('createShelf keep lists the shelf', (await listShelves(gitMain)).some(shelf => shelf.name === 's1-keep'))
  await deleteShelf(gitMain, 's1-keep')
  await git(main, ['restore', '--staged', '--', 'shelf-keep.txt']).catch(() => {})
  await rm(join(main, 'shelf-keep.txt'), { force: true })

  // Shelves cross the remote: push one, drop it locally, fetch it back.
  await writeFile(join(main, 'shelf2.txt'), 'pushed shelf\n')
  const shelvedTwo = await createShelf(gitMain, 's2', false)
  check('createShelf for syncing reports success', shelvedTwo.ok, shelvedTwo.message)
  const pushedShelves = await pushShelves(gitMain)
  check('pushShelves reports success', pushedShelves.ok, pushedShelves.message)
  check('pushShelves uploaded the shelf ref', (await git(main, ['ls-remote', '--refs', 'origin', 'refs/dsh-shelves/*'])).includes('refs/dsh-shelves/s2'))
  await deleteShelf(gitMain, 's2')
  const pulledShelves = await pullShelves(gitMain)
  check('pullShelves reports success', pulledShelves.ok, pulledShelves.message)
  check('pullShelves restored the shelf', (await listShelves(gitMain)).some(shelf => shelf.name === 's2'))
  await deleteShelf(gitMain, 's2')

  // Rebase and cherry-pick on a linear history.
  const linear = await repo(root, 'linear')
  const gitLinear = runner(linear)
  await git(linear, ['checkout', '-b', 'topic'])
  await writeFile(join(linear, 't.txt'), 'topic\n')
  await git(linear, ['add', '.'])
  await git(linear, ['commit', '-m', 'topic change'])
  await git(linear, ['checkout', 'main'])
  await writeFile(join(linear, 'm.txt'), 'main\n')
  await git(linear, ['add', '.'])
  await git(linear, ['commit', '-m', 'main change'])
  const mainHead = await git(linear, ['rev-parse', 'HEAD'])
  await git(linear, ['checkout', 'topic'])
  const rebased = await rebase(gitLinear, 'main')
  check('rebase reports success', rebased.ok, rebased.message)
  check('rebase replayed onto main', await git(linear, ['rev-parse', 'HEAD~1']) === mainHead)
  const pickedFrom = await git(linear, ['rev-parse', 'HEAD'])
  await git(linear, ['checkout', 'main'])
  const picked = await cherryPick(gitLinear, pickedFrom)
  check('cherryPick reports success', picked.ok, picked.message)
  check('cherryPick replayed the change', (await git(linear, ['show', 'HEAD:t.txt'])) === 'topic')

  const linearHead = await git(linear, ['rev-parse', 'HEAD'])
  const snapped = await readSnapshot(gitLinear, { maxCommits: 50, maxDiffBytes: 100_000 })
  check('snapshot reports the working-copy commit', snapped.ok && snapped.repo.head === linearHead)
  const parent = await git(linear, ['rev-parse', 'HEAD~1'])
  const moved = await checkoutCommit(gitLinear, parent)
  check('checkoutCommit reports success', moved.ok, moved.message)
  check('checkoutCommit moved HEAD to the commit', await git(linear, ['rev-parse', 'HEAD']) === parent)
  check('checkoutCommit detaches HEAD', await git(linear, ['rev-parse', '--abbrev-ref', 'HEAD']) === 'HEAD')

  // Review comments ride in a notes ref.
  const added = await addReviewComment(gitLinear, 'HEAD', 'looks good', null)
  check('addReviewComment stores the comment', added.length === 1 && added[0]?.body === 'looks good')
  check('readReviewComments reads the note', (await readReviewComments(gitLinear, 'HEAD')).length === 1)
  const removedComment = await deleteReviewComment(gitLinear, 'HEAD', added[0]?.id ?? '')
  check('deleteReviewComment removes the comment', removedComment.length === 0)
  check('deleteReviewComment empties the notes ref', (await git(linear, ['notes', '--ref=dsh-reviews', 'list'])).trim() === '')

  const anchored = await addReviewComment(gitLinear, 'HEAD', 'line note', { path: 't.txt', side: 'R', line: 1 })
  check('addReviewComment stores the line anchor', anchored[0]?.anchor?.path === 't.txt' && anchored[0]?.anchor?.line === 1)
  await deleteReviewComment(gitLinear, 'HEAD', anchored[0]?.id ?? '')

  const linearOrigin = join(root, 'linear-origin.git')
  await exec('git', ['init', '--bare', linearOrigin], { env: { ...process.env, LC_ALL: 'C' } })
  await git(linear, ['remote', 'add', 'origin', linearOrigin])
  await git(linear, ['push', '-u', 'origin', 'topic'])
  await addReviewComment(gitLinear, 'HEAD', 'note sync', null)
  const pushedNotes = await pushReviewNotes(gitLinear)
  check('pushReviewNotes reports success', pushedNotes.ok, pushedNotes.message)
  check('pushReviewNotes uploaded the ref', (await git(linear, ['ls-remote', '--refs', 'origin', 'refs/notes/dsh-reviews'])).includes('refs/notes/dsh-reviews'))
  await git(linear, ['update-ref', '-d', 'refs/notes/dsh-reviews'])
  const pulledNotes = await pullReviewNotes(gitLinear)
  check('pullReviewNotes reports success', pulledNotes.ok, pulledNotes.message)
  check('pullReviewNotes restored the comment', (await readReviewComments(gitLinear, 'HEAD')).length === 1)

  // Preview, abort, and continue around a conflicting merge.
  const conflict = await repo(root, 'conflict')
  const gitConflict = runner(conflict)
  await createBranch(gitConflict, 'feature')
  await git(conflict, ['checkout', 'feature'])
  await writeFile(join(conflict, 'a.txt'), 'feature\n')
  await git(conflict, ['commit', '-am', 'feature'])
  await git(conflict, ['checkout', 'main'])
  await writeFile(join(conflict, 'a.txt'), 'main\n')
  await git(conflict, ['commit', '-am', 'main'])

  const preview = await previewMerge(gitConflict, 'feature')
  check('preview reports the merge as supported', preview.supported)
  check('preview names the conflicting file', preview.conflicts.includes('a.txt'), preview.conflicts.join(','))
  check('preview counts the incoming commit', preview.commits === 1, String(preview.commits))

  const conflicted = await merge(gitConflict, 'feature')
  check('merge reports conflicts', !conflicted.ok && conflicted.code === 'conflicted', conflicted.code)
  check('merge leaves the checkout merging', await repoState(gitConflict) === 'merging')

  const aborted = await abortOperation(gitConflict, 'merging')
  check('abortOperation reports success', aborted.ok, aborted.message)
  check('abortOperation restores the checkout', await repoState(gitConflict) === 'idle')
  check('abortOperation restored the main side', (await git(conflict, ['show', 'HEAD:a.txt'])) === 'main')

  await merge(gitConflict, 'feature')
  await writeFile(join(conflict, 'a.txt'), 'resolved\n')
  await git(conflict, ['add', 'a.txt'])
  const continued = await continueOperation(gitConflict, 'merging')
  check('continueOperation reports success', continued.ok, continued.message)
  check('continueOperation ended the merge', await repoState(gitConflict) === 'idle')
  check('continueOperation kept both parents', (await git(conflict, ['rev-list', '--parents', '-n', '1', 'HEAD'])).split(' ').length === 3)
  check('continueOperation kept the resolution', (await git(conflict, ['show', 'HEAD:a.txt'])) === 'resolved')
} finally {
  await rm(root, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`)
  process.exit(1)
}
console.log('\nall checks passed')
