/** Host Remote of the version-control panel: checkout facts, history, and its writes. */

import { dirname, join } from 'node:path'
import { mkdir, stat } from 'node:fs/promises'
import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-agent'
import type { ForgeReviewRequest } from '@deepseek-ai/dsh-experimental-forge'
import type { Session } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-experimental-forge'
import type {} from '@deepseek-ai/dsh-working-directory'
import type {} from '@deepseek-ai/dsh-workspace'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { ghIn, gitIn } from './git.ts'
import type { Git, GitConfig } from './git.ts'
import { githubLogin, githubRepos, githubStatus } from './github.ts'
import {
  abortOperation, addReviewComment, applyShelf, blame, checkout, checkoutCommit, cherryPick, commitAll, commitPending,
  compareDiff, compareRefs, continueOperation, createBranch, createShelf, createTag, deleteBranch, deleteRemoteBranch,
  deleteReviewComment, deleteShelf, deleteTag, diffChange, fetchAll, fileHistory, incomingDiff, listShelves, listTags,
  listWorktrees, merge, mergeInto, dropCommit, previewMerge, pull, pullReviewNotes, pullShelves, push, pushBranch,
  pushReviewNotes, pushShelves, readCommit,
  readIncoming, readReviewComments, readSnapshot, rebase, renameBranch, repoState, resolveConflict, searchCommits, stagePaths,
  trackRemote, unstagePaths,
} from './repo.ts'
import type {
  ScmAction, ScmBlame, ScmBranchApplication, ScmBranchPr, ScmChangeRequestDetail, ScmCommentAnchor, ScmCommit, ScmCommitDetail, ScmComparison, ScmFileDiff, ScmGithubRepo,
  ScmGithubStatus, ScmIncoming, ScmMergePreview, ScmOperation, ScmPublishResult, ScmReviewComment, ScmShelf, ScmSnapshotResult,
  ScmTag, ScmWorkspaceEntry, ScmWorkspaceList,
} from './types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Remote that serves the version-control panel of the GUI. */
    scmPanel: ScmPanelController
  }
}

/** Executable, process, and read limits of the panel. */
export interface Config {
  /** Git executable name or absolute path. */
  gitCommand: string
  /** Deadline in milliseconds for one Git command. */
  gitTimeoutMs: number
  /** Termination grace period in milliseconds for each process. */
  graceMs: number
  /** Maximum captured bytes per output stream. */
  maxOutputBytes: number
  /** Maximum main-history commits per load; branch heads omitted by the cutoff are appended. */
  maxCommits: number
  /** Bytes of patch text one commit detail carries. */
  maxDiffBytes: number
  /** Lines one blame listing carries. */
  maxBlameLines: number
  /** Milliseconds one code-host answer is reused. */
  prCacheMs: number
  /** Branches whose change requests are looked up. */
  maxTrackedPrs: number
  /** Results one commit search returns. */
  maxSearchResults: number
  /** GitHub CLI executable name or absolute path. */
  ghCommand: string
  /** Repositories one GitHub listing returns. */
  maxGithubRepos: number
}

/** Branch names the operations accept: no option syntax, no revision expressions. */
const BRANCH_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/

/** Ref spellings the character class alone still admits: range syntax, reflog syntax, suffix traps. */
const REF_FORBIDDEN = /\.\.|@\{|\.lock$|[/.]$/

/**
 * Accept only ref names Git itself would spell.
 * @param value - candidate name from the Client.
 * @returns whether every operation may pass the name to Git.
 */
function isBranchName(value: string): boolean {
  return BRANCH_NAME.test(value) && !REF_FORBIDDEN.test(value)
}

/** Shelf names the operations accept: one ref path segment. */
const SHELF_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/

/**
 * Serves the version-control panel: reads the checkout of the Session's current
 * directory with the Session's permissions and execution world, and performs
 * explicit pulls, pushes, merges, and branch changes. Writes of one repository
 * run one at a time, whichever Session asks for them.
 */
export class ScmPanelController extends TypertRemoteService {
  static inject = ['workingDirectory', 'subprocess', 'sandbox', 'sandboxPolicy', 'agents', 'workspaceRegistry']

  static Config: z<Config> = z.object({
    gitCommand: z.string().default('git'),
    gitTimeoutMs: z.number().default(15_000),
    graceMs: z.number().default(1_000),
    maxOutputBytes: z.number().default(1_048_576),
    maxCommits: z.number().default(300),
    maxDiffBytes: z.number().default(524_288),
    maxBlameLines: z.number().default(5_000),
    prCacheMs: z.number().default(120_000),
    maxTrackedPrs: z.number().default(5),
    maxSearchResults: z.number().default(100),
    ghCommand: z.string().default('gh'),
    maxGithubRepos: z.number().default(50),
  })

  private readonly home: Context
  private readonly config: Config
  /** Tail of the write queue of each repository root. */
  private readonly writes = new Map<string, Promise<unknown>>()
  /** Last code-host answer per repository. */
  private readonly prCache = new Map<string, { at: number; value: readonly ScmBranchPr[] }>()

  /**
   * @param ctx - context providing the directory, subprocess, and sandbox services.
   * @param config - executable, process, and read limits.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'scmPanel')
    if (config.gitCommand.trim().length === 0) throw new Error('scm: gitCommand must not be empty')
    for (const key of ['gitTimeoutMs', 'graceMs', 'maxOutputBytes', 'maxCommits', 'maxDiffBytes', 'maxBlameLines', 'prCacheMs', 'maxTrackedPrs', 'maxSearchResults', 'maxGithubRepos'] as const) {
      if (!Number.isSafeInteger(config[key]) || config[key] <= 0) throw new Error(`scm: ${key} must be a positive integer`)
    }
    this.home = ctx
    this.config = config
  }

  /**
   * Read the checkout of the Session's current directory.
   * @param session - Session whose directory and permissions apply.
   * @param signal - request cancellation.
   * @returns the snapshot, or why the directory is not a readable checkout.
   */
  @Remote
  async snapshot(session: Session, signal: AbortSignal): Promise<ScmSnapshotResult> {
    signal.throwIfAborted()
    return await readSnapshot(this.gitFor(session, signal), { maxCommits: this.config.maxCommits, maxDiffBytes: this.config.maxDiffBytes })
  }

  /**
   * Read one commit of the Session's checkout.
   * @param session - Session whose directory and permissions apply.
   * @param id - commit object name.
   * @param signal - request cancellation.
   * @returns its metadata, files, and patch.
   */
  @Remote
  async commit(session: Session, id: string, signal: AbortSignal): Promise<ScmCommitDetail> {
    signal.throwIfAborted()
    if (!/^[0-9a-fA-F]{4,64}$/.test(id)) throw new RemoteError('scm/invalid-commit', 'Not a commit object name', {})
    return await readCommit(this.gitFor(session, signal), id, this.config.maxDiffBytes)
  }

  /**
   * List the places this Session can work in: its current directory, the
   * repository root, the repository's worktrees, and this installation's
   * registered Workspaces.
   * @param session - Session whose current directory is the first entry.
   * @param signal - request cancellation.
   * @returns the entries.
   */
  @Remote
  async workspaces(session: Session, signal: AbortSignal): Promise<ScmWorkspaceList> {
    signal.throwIfAborted()
    const cwd = this.home.workingDirectory.get(session)
    const git = this.gitFor(session, signal)
    const entries: ScmWorkspaceEntry[] = []
    const seen = new Set<string>()
    const add = (path: string, label: string, kind: ScmWorkspaceEntry['kind'], branch: string | null): void => {
      const key = comparable(path)
      if (seen.has(key)) return
      seen.add(key)
      entries.push({ path, label, kind, branch, current: key === comparable(cwd) })
    }
    add(cwd, baseName(cwd), 'repo', null)
    const top = await git(['rev-parse', '--show-toplevel'], [0, 128])
    if (top.code === 0) {
      const root = top.stdout.trim()
      add(root, baseName(root), 'repo', null)
      for (const tree of await listWorktrees(git)) add(tree.path, baseName(tree.path), 'worktree', tree.branch)
    }
    for (const workspace of this.home.workspaceRegistry.list()) add(workspace.path, workspace.title, 'workspace', null)
    return { current: cwd, entries }
  }

  /**
   * Move this Session to another directory.
   * @param session - Session whose directory changes.
   * @param path - absolute directory to enter.
   * @param signal - request cancellation.
   * @returns the canonical directory the Session committed.
   */
  @Remote
  async switchWorkspace(session: Session, path: string, signal: AbortSignal): Promise<string> {
    signal.throwIfAborted()
    const agent = this.home.agents.get(session.id)
    if (agent === undefined) throw new RemoteError('scm/session-not-live', 'The Session is not running', {})
    return await this.home.workingDirectory.set(agent, path, signal)
  }

  /**
   * Read one pending change's patch.
   * @param session - Session whose directory and permissions apply.
   * @param path - repository-relative path.
   * @param staged - compare the index with HEAD instead of the working tree with the index.
   * @param untracked - whether the file is untracked.
   * @param signal - request cancellation.
   * @returns the comparison.
   */
  @Remote
  async fileDiff(session: Session, path: string, staged: boolean, untracked: boolean, signal: AbortSignal): Promise<ScmFileDiff> {
    signal.throwIfAborted()
    if (path.length === 0 || path.includes('\0')) throw new RemoteError('scm/invalid-path', 'Not a repository path', {})
    return await diffChange(this.gitFor(session, signal), path, staged, untracked, this.config.maxDiffBytes)
  }

  /**
   * Read what a pull would bring into the checked-out branch.
   * @param session - Session whose directory and permissions apply.
   * @param signal - request cancellation.
   * @returns the upstream, its commits, and the files it changed.
   */
  @Remote
  async incoming(session: Session, signal: AbortSignal): Promise<ScmIncoming> {
    signal.throwIfAborted()
    return await readIncoming(this.gitFor(session, signal), this.config.maxCommits)
  }

  /**
   * Read one incoming file's patch against the upstream.
   * @param session - Session whose directory and permissions apply.
   * @param path - repository-relative path.
   * @param signal - request cancellation.
   * @returns the comparison.
   */
  @Remote
  async incomingDiff(session: Session, path: string, signal: AbortSignal): Promise<ScmFileDiff> {
    signal.throwIfAborted()
    if (path.length === 0 || path.includes('\0')) throw new RemoteError('scm/invalid-path', 'Not a repository path', {})
    return await incomingDiff(this.gitFor(session, signal), path, this.config.maxDiffBytes)
  }

  /**
   * Compare two revisions.
   * @param session - Session whose directory and permissions apply.
   * @param base - left side of the comparison.
   * @param head - right side of the comparison.
   * @param mode - compare the trees directly, or reduce both sides to their merge base first.
   * @param signal - request cancellation.
   * @returns the changed files and how many commits the head has beyond the base.
   */
  @Remote
  async compare(
    session: Session,
    base: string,
    head: string,
    mode: 'merge-base' | 'direct',
    signal: AbortSignal,
  ): Promise<ScmComparison> {
    signal.throwIfAborted()
    this.assertRef(base)
    this.assertRef(head)
    return await compareRefs(this.gitFor(session, signal), base, head, mode)
  }

  /**
   * Read one file's patch inside a comparison.
   * @param session - Session whose directory and permissions apply.
   * @param base - left side of the comparison.
   * @param head - right side of the comparison.
   * @param mode - comparison mode.
   * @param path - repository-relative path.
   * @param signal - request cancellation.
   * @returns the comparison of that file.
   */
  @Remote
  async compareFile(
    session: Session,
    base: string,
    head: string,
    mode: 'merge-base' | 'direct',
    path: string,
    ignoreWhitespace: boolean,
    signal: AbortSignal,
  ): Promise<ScmFileDiff> {
    signal.throwIfAborted()
    this.assertRef(base)
    this.assertRef(head)
    if (path.length === 0 || path.includes('\0')) throw new RemoteError('scm/invalid-path', 'Not a repository path', {})
    return await compareDiff(this.gitFor(session, signal), base, head, mode, path, this.config.maxDiffBytes, ignoreWhitespace)
  }

  /**
   * List the repository's labels.
   * @param session - Session whose directory and permissions apply.
   * @param signal - request cancellation.
   * @returns the labels, newest first.
   */
  @Remote
  async tags(session: Session, signal: AbortSignal): Promise<readonly ScmTag[]> {
    signal.throwIfAborted()
    return await listTags(this.gitFor(session, signal))
  }

  /**
   * Attribute every line of one file to the commit that last changed it.
   * @param session - Session whose directory and permissions apply.
   * @param path - repository-relative path.
   * @param revision - revision to blame.
   * @param signal - request cancellation.
   * @returns the attribution.
   */
  @Remote
  async blame(session: Session, path: string, revision: string, signal: AbortSignal): Promise<ScmBlame> {
    signal.throwIfAborted()
    if (path.length === 0 || path.includes('\0')) throw new RemoteError('scm/invalid-path', 'Not a repository path', {})
    this.assertRef(revision)
    return await blame(this.gitFor(session, signal), path, revision, this.config.maxBlameLines)
  }

  /**
   * List the repository's shelves.
   * @param session - Session whose directory and permissions apply.
   * @param signal - request cancellation.
   * @returns the shelves, newest first.
   */
  @Remote
  async shelves(session: Session, signal: AbortSignal): Promise<readonly ScmShelf[]> {
    signal.throwIfAborted()
    return await listShelves(this.gitFor(session, signal))
  }

  /**
   * Store the tracked working-tree changes as a shelf without touching HEAD.
   * @param session - Session whose directory and permissions apply.
   * @param name - shelf name.
   * @param keep - keep the changes in the working tree too; false reverts them.
   * @param signal - request cancellation.
   * @returns the outcome.
   */
  @Remote
  async shelve(session: Session, name: string, keep: boolean, signal: AbortSignal): Promise<ScmOperation> {
    signal.throwIfAborted()
    if (!SHELF_NAME.test(name)) throw new RemoteError('scm/invalid-shelf', 'Not a shelf name', {})
    return await this.serialize(session, signal, async git => await createShelf(git, name, keep))
  }

  /**
   * Apply one shelf to the working tree.
   * @param session - Session whose directory and permissions apply.
   * @param name - shelf name.
   * @param signal - request cancellation.
   * @returns the outcome.
   */
  @Remote
  async unshelve(session: Session, name: string, signal: AbortSignal): Promise<ScmOperation> {
    signal.throwIfAborted()
    if (!SHELF_NAME.test(name)) throw new RemoteError('scm/invalid-shelf', 'Not a shelf name', {})
    return await this.serialize(session, signal, async git => await applyShelf(git, name))
  }

  /**
   * Delete one shelf.
   * @param session - Session whose directory and permissions apply.
   * @param name - shelf name.
   * @param signal - request cancellation.
   * @returns the outcome.
   */
  @Remote
  async removeShelf(session: Session, name: string, signal: AbortSignal): Promise<ScmOperation> {
    signal.throwIfAborted()
    if (!SHELF_NAME.test(name)) throw new RemoteError('scm/invalid-shelf', 'Not a shelf name', {})
    return await this.serialize(session, signal, async git => await deleteShelf(git, name))
  }

  /**
   * Look up the open change requests of the checkout's branches on its code host.
   * @param session - Session whose directory and permissions apply.
   * @param signal - request cancellation.
   * @returns one entry per branch that has a change request; empty without a code host.
   */
  @Remote
  async pullRequests(session: Session, signal: AbortSignal): Promise<readonly ScmBranchPr[]> {
    signal.throwIfAborted()
    const forge = this.home.get('forge')
    if (forge === undefined) return []
    const git = this.gitFor(session, signal)
    const remotes = await git(['remote', '-v'], [0, 128])
    let repository: ReturnType<typeof forge.repositoryFromRemote> | undefined
    for (const line of remotes.stdout.split(/\r?\n/)) {
      const url = line.trim().split(/\s+/)[1]
      if (url === undefined) continue
      repository = forge.repositoryFromRemote(url)
      if (repository !== undefined) break
    }
    if (repository === undefined) return []
    const key = `${repository.host}/${repository.owner}/${repository.name}`
    const cached = this.prCache.get(key)
    if (cached !== undefined && Date.now() - cached.at < this.config.prCacheMs) return cached.value
    const listed = await git(['for-each-ref', '--format=%(refname:short)', 'refs/heads'], [0, 128])
    const branches = listed.stdout.split(/\r?\n/).map(line => line.trim())
      .filter(line => line.length > 0).slice(0, this.config.maxTrackedPrs)
    const found: ScmBranchPr[] = []
    for (const branch of branches) {
      try {
        const refs = await forge.findByHead(repository, branch, signal)
        const ref = refs[0]
        if (ref === undefined) continue
        const snapshot = await forge.fetchChecks(ref, signal)
        if ('code' in snapshot) continue
        found.push({
          branch,
          number: ref.number,
          state: snapshot.state,
          checks: snapshot.checksRollup,
          review: snapshot.reviewDecision,
          draft: snapshot.draft,
          url: snapshot.url,
        })
      } catch (error) {
        if (signal.aborted) throw error
        // An unanswerable branch simply carries no badge.
      }
    }
    this.prCache.set(key, { at: Date.now(), value: found })
    return found
  }

  /**
   * Read the GitHub CLI's sign-in state for the GitHub tab.
   * @param session - Session whose permissions and execution world apply.
   * @param signal - request cancellation.
   * @returns accounts when signed in; `available: false` when the CLI is missing.
   */
  @Remote
  async githubStatus(session: Session, signal: AbortSignal): Promise<ScmGithubStatus> {
    signal.throwIfAborted()
    const gh = this.ghFor(session, signal)
    let available = true
    try {
      await gh(['--version'], [0])
    } catch (error) {
      if (signal.aborted) throw error
      // resolveExecutable or spawn failing means the CLI is absent.
      available = false
    }
    return await githubStatus(gh, available)
  }

  /**
   * Sign the GitHub CLI in with a personal access token.
   * @param session - Session whose permissions and execution world apply.
   * @param token - token text; passed on standard input, never on the command line.
   * @param signal - request cancellation.
   * @returns the resulting sign-in state.
   */
  @Remote
  async githubLogin(session: Session, token: string, signal: AbortSignal): Promise<ScmGithubStatus> {
    signal.throwIfAborted()
    const value = token.trim()
    if (!/^[A-Za-z0-9_-]{20,}$/.test(value)) throw new RemoteError('scm/invalid-token', 'Not a GitHub token', {})
    const gh = this.ghFor(session, signal)
    try {
      await githubLogin(gh, value)
    } catch (error) {
      if (signal.aborted) throw error
      throw new RemoteError('scm/git-failed', error instanceof Error ? error.message : 'gh auth login failed', {})
    }
    return await githubStatus(gh, true)
  }

  /**
   * List the repositories the signed-in GitHub user can see.
   * @param session - Session whose permissions and execution world apply.
   * @param signal - request cancellation.
   * @returns repositories, newest activity first; empty when signed out.
   */
  @Remote
  async githubRepos(session: Session, signal: AbortSignal): Promise<readonly ScmGithubRepo[]> {
    signal.throwIfAborted()
    const status = await this.githubStatus(session, signal)
    if (!status.signedIn) return []
    return await githubRepos(this.ghFor(session, signal), this.config.maxGithubRepos)
  }

  /**
   * Clone one GitHub repository next to the Session's current directory.
   * @param session - Session whose permissions and execution world apply.
   * @param url - HTTPS URL of the repository.
   * @param signal - request cancellation.
   * @returns the path of the new clone.
   */
  @Remote
  async cloneGithubRepo(session: Session, url: string, signal: AbortSignal): Promise<string> {
    signal.throwIfAborted()
    const match = /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<name>[\w.-]+?)(?:\.git)?\/?$/.exec(url)
    const name = match?.groups?.name
    if (name === undefined) throw new RemoteError('scm/invalid-query', 'Not a GitHub HTTPS URL', {})
    const parent = dirname(this.home.workingDirectory.get(session))
    const target = join(parent, name)
    try {
      await stat(target)
      throw new RemoteError('scm/invalid-query', `Directory already exists: ${target}`, {})
    } catch (error) {
      if (error instanceof RemoteError) throw error
      // stat failing with ENOENT means the target directory is free.
    }
    const git = gitIn(this.home, this.gitConfig, session, parent, signal)
    const cloned = await git(['clone', '--progress', url, target], [0, 1, 128])
    if (cloned.code !== 0) throw new RemoteError('scm/git-failed', cloned.stderr.trim().split(/\r?\n/).at(-1) ?? 'clone failed', {})
    return target
  }

  /**
   * Search every commit message in the checkout.
   * @param session - Session whose directory and permissions apply.
   * @param query - fixed text the message must contain.
   * @param signal - request cancellation.
   * @returns matching commits, newest first.
   */
  @Remote
  async searchCommits(session: Session, query: string, signal: AbortSignal): Promise<readonly ScmCommit[]> {
    signal.throwIfAborted()
    const trimmed = query.trim()
    if (trimmed.length === 0 || trimmed.length > 200) throw new RemoteError('scm/invalid-query', 'Not a search query', {})
    return await searchCommits(this.gitFor(session, signal), trimmed, this.config.maxSearchResults)
  }

  /**
   * List the commits that changed one path.
   * @param session - Session whose directory and permissions apply.
   * @param path - repository-relative path.
   * @param signal - request cancellation.
   * @returns the commits, newest first.
   */
  @Remote
  async fileHistory(session: Session, path: string, signal: AbortSignal): Promise<readonly ScmCommit[]> {
    signal.throwIfAborted()
    if (path.length === 0 || path.includes('\0')) throw new RemoteError('scm/invalid-path', 'Not a repository path', {})
    return await fileHistory(this.gitFor(session, signal), path, this.config.maxSearchResults)
  }

  /**
   * Read the review comments attached to one commit.
   * @param session - Session whose directory and permissions apply.
   * @param commit - commit object name.
   * @param signal - request cancellation.
   * @returns the comments.
   */
  @Remote
  async reviewComments(session: Session, commit: string, signal: AbortSignal): Promise<readonly ScmReviewComment[]> {
    signal.throwIfAborted()
    this.assertRef(commit)
    return await readReviewComments(this.gitFor(session, signal), commit)
  }

  /**
   * Append one review comment to a commit.
   * @param session - Session whose directory and permissions apply.
   * @param commit - commit object name.
   * @param body - comment text.
   * @param anchor - optional diff path and line anchor.
   * @param signal - request cancellation.
   * @returns the commit's comments after the write.
   */
  @Remote
  async addReviewComment(
    session: Session,
    commit: string,
    body: string,
    anchor: ScmCommentAnchor | null,
    signal: AbortSignal,
  ): Promise<readonly ScmReviewComment[]> {
    signal.throwIfAborted()
    this.assertRef(commit)
    const text = body.trim()
    if (text.length === 0 || text.length > 4000) throw new RemoteError('scm/invalid-comment', 'Not a comment', {})
    if (anchor !== null && (anchor.path.length === 0 || anchor.path.includes('\0') || anchor.line < 0)) {
      throw new RemoteError('scm/invalid-comment', 'Not a comment anchor', {})
    }
    return await this.serialize(session, signal, async git => await addReviewComment(git, commit, text, anchor))
  }

  /**
   * Remove one review comment from a commit.
   * @param session - Session whose directory and permissions apply.
   * @param commit - commit object name.
   * @param id - comment identifier.
   * @param signal - request cancellation.
   * @returns the commit's comments after the write.
   */
  @Remote
  async deleteReviewComment(
    session: Session,
    commit: string,
    id: string,
    signal: AbortSignal,
  ): Promise<readonly ScmReviewComment[]> {
    signal.throwIfAborted()
    this.assertRef(commit)
    return await this.serialize(session, signal, async git => await deleteReviewComment(git, commit, id))
  }

  /**
   * Publish this commit's line-anchored comments as a code-host review.
   * @param session - Session whose directory and permissions apply.
   * @param commit - commit whose comments are published.
   * @param signal - request cancellation.
   * @returns the publication outcome.
   */
  @Remote
  async publishReview(session: Session, commit: string, signal: AbortSignal): Promise<ScmPublishResult> {
    signal.throwIfAborted()
    this.assertRef(commit)
    const forge = this.home.get('forge')
    if (forge === undefined) return { ok: false, code: 'no-forge', message: 'No code host is mounted', url: null, published: 0 }
    if (forge.submitReview === undefined) {
      return { ok: false, code: 'unsupported', message: 'This code host cannot publish reviews', url: null, published: 0 }
    }
    const git = this.gitFor(session, signal)
    const comments = (await readReviewComments(git, commit)).filter(
      (comment): comment is ScmReviewComment & { anchor: ScmCommentAnchor } =>
        comment.anchor !== undefined && comment.anchor !== null,
    )
    if (comments.length === 0) {
      return { ok: false, code: 'no-anchors', message: 'No line-anchored comments to publish', url: null, published: 0 }
    }
    const remotes = await git(['remote', '-v'], [0, 128])
    let repository: ReturnType<typeof forge.repositoryFromRemote> | undefined
    for (const line of remotes.stdout.split(/\r?\n/)) {
      const url = line.trim().split(/\s+/)[1]
      if (url === undefined) continue
      repository = forge.repositoryFromRemote(url)
      if (repository !== undefined) break
    }
    if (repository === undefined) {
      return { ok: false, code: 'no-repository', message: 'No code host recognizes this checkout', url: null, published: 0 }
    }
    const branchOut = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], [0, 1, 128])
    if (branchOut.code !== 0) return { ok: false, code: 'detached', message: 'HEAD is detached', url: null, published: 0 }
    const branch = branchOut.stdout.trim()
    const refs = await forge.findByHead(repository, branch, signal)
    const ref = refs[0]
    if (ref === undefined) {
      return { ok: false, code: 'no-change-request', message: `No open change request heads ${branch}`, url: null, published: 0 }
    }
    const snapshot = await forge.fetchChecks(ref, signal)
    if ('code' in snapshot) return { ok: false, code: snapshot.code, message: snapshot.message, url: null, published: 0 }
    const request: ForgeReviewRequest = {
      headSha: snapshot.headSha,
      kind: 'review',
      event: 'comment',
      body: '',
      comments: comments.map(comment => ({
        path: comment.anchor.path,
        side: comment.anchor.side,
        startLine: comment.anchor.line,
        endLine: comment.anchor.line,
        body: comment.body,
      })),
    }
    const result = await forge.submitReview(ref, request, signal)
    return result.ok
      ? { ok: true, code: 'published', message: `Published ${comments.length} comment(s)`, url: result.url, published: comments.length }
      : { ok: false, code: result.code, message: result.message, url: null, published: 0 }
  }

  /**
   * Read the change request that heads the checked-out branch.
   * @param session - Session whose directory and permissions apply.
   * @param signal - request cancellation.
   * @returns the detail, or null when no code host or open change request applies.
   */
  @Remote
  async changeRequest(session: Session, signal: AbortSignal): Promise<ScmChangeRequestDetail | null> {
    signal.throwIfAborted()
    const forge = this.home.get('forge')
    if (forge === undefined) return null
    const git = this.gitFor(session, signal)
    const remotes = await git(['remote', '-v'], [0, 128])
    let repository: ReturnType<typeof forge.repositoryFromRemote> | undefined
    for (const line of remotes.stdout.split(/\r?\n/)) {
      const url = line.trim().split(/\s+/)[1]
      if (url === undefined) continue
      repository = forge.repositoryFromRemote(url)
      if (repository !== undefined) break
    }
    if (repository === undefined) return null
    const branchOut = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], [0, 1, 128])
    if (branchOut.code !== 0) return null
    const branch = branchOut.stdout.trim()
    const refs = await forge.findByHead(repository, branch, signal)
    const ref = refs[0]
    if (ref === undefined) return null
    const snapshot = await forge.fetchChecks(ref, signal)
    if ('code' in snapshot) return null
    return {
      number: snapshot.ref.number,
      url: snapshot.url,
      title: snapshot.title,
      state: snapshot.state,
      draft: snapshot.draft,
      author: snapshot.author,
      headBranch: snapshot.headBranch,
      baseBranch: snapshot.baseBranch,
      additions: snapshot.additions,
      deletions: snapshot.deletions,
      mergeability: snapshot.mergeability,
      mergeReady: snapshot.mergeReady,
      reviewDecision: snapshot.reviewDecision,
      checksRollup: snapshot.checksRollup,
      checksTruncated: snapshot.checksTruncated,
      checks: snapshot.checks.map(check => ({ name: check.name, state: check.state, url: check.url ?? null })),
      unresolvedThreads: snapshot.unresolvedThreads,
      updatedAt: snapshot.updatedAt,
    }
  }

  /**
   * Check out a branch into a second working copy under `.dsh/worktrees`.
   * @param session - Session whose directory and permissions apply.
   * @param branch - local branch to check out.
   * @param signal - request cancellation.
   * @returns whether the working copy exists and where.
   */
  @Remote
  async applyBranch(session: Session, branch: string, signal: AbortSignal): Promise<ScmBranchApplication> {
    signal.throwIfAborted()
    this.assertRef(branch)
    const git = this.gitFor(session, signal)
    const rootOut = await git(['rev-parse', '--show-toplevel'], [0, 1, 128])
    if (rootOut.code !== 0) {
      return { ok: false, message: rootOut.stderr.trim() || 'Not a Git work tree', path: '' }
    }
    const root = rootOut.stdout.trim()
    const target = join(root, '.dsh', 'worktrees', branch.replace(/[^A-Za-z0-9._-]+/g, '-'))
    await mkdir(dirname(target), { recursive: true })
    const out = await git(['worktree', 'add', '--no-track', target, branch], [0, 128])
    return out.code === 0
      ? { ok: true, message: target, path: target }
      : { ok: false, message: out.stderr.trim() || out.stdout.trim(), path: '' }
  }

  /**
   * Reject a revision this panel will not pass to Git.
   * @param value - revision text from the Client.
   * @throws `scm/invalid-ref` when it is not a accepted revision form.
   */
  private assertRef(value: string): void {
    // Range syntax and option syntax would reinterpret the comparison arguments.
    const clean = !value.includes('..') && !value.startsWith('-') && !value.includes('\0')
    const accepted = clean && (value === 'HEAD' || /^[0-9a-fA-F]{4,64}$/.test(value) || isBranchName(value))
    if (!accepted) throw new RemoteError('scm/invalid-ref', 'Not a revision', {})
  }

  /**
   * Reject a remote-tracking branch that Git could reinterpret or that names a remote HEAD alias.
   * @param value - remote-tracking branch from the Client.
   * @throws `scm/invalid-branch` when the value is not `remote/branch` with two safe names.
   */
  private assertRemoteTrackingBranch(value: string): void {
    const cut = value.indexOf('/')
    const accepted = cut > 0 && isBranchName(value.slice(0, cut)) && isBranchName(value.slice(cut + 1))
      && value.slice(cut + 1) !== 'HEAD'
    if (!accepted) throw new RemoteError('scm/invalid-branch', 'Not a remote-tracking branch', {})
  }

  /**
   * Compute what merging one revision into the checked-out branch would do.
   * @param session - Session whose directory and permissions apply.
   * @param source - branch or changeset to merge.
   * @param signal - request cancellation.
   * @returns the conflicted files and incoming commit count; `supported: false` when Git cannot preview.
   */
  @Remote
  async preview(session: Session, source: string, signal: AbortSignal): Promise<ScmMergePreview> {
    signal.throwIfAborted()
    this.assertRef(source)
    return await previewMerge(this.gitFor(session, signal), source)
  }

  /**
   * Compute what merging one revision into another branch would do, without switching.
   * @param session - Session whose directory and permissions apply.
   * @param source - branch or changeset to merge.
   * @param target - local branch that would receive the merge.
   * @param signal - request cancellation.
   * @returns the conflicted files and incoming commit count; `supported: false` when Git cannot preview.
   */
  @Remote
  async previewInto(session: Session, source: string, target: string, signal: AbortSignal): Promise<ScmMergePreview> {
    signal.throwIfAborted()
    this.assertRef(source)
    if (!isBranchName(target)) throw new RemoteError('scm/invalid-branch', 'Not a branch name', {})
    return await previewMerge(this.gitFor(session, signal), source, target)
  }

  /**
   * Perform one explicit write in the Session's checkout.
   * @param session - Session whose directory, permissions, and queue apply.
   * @param action - the write to perform.
   * @param signal - request cancellation.
   * @returns the outcome, including unresolved conflicts.
   */
  @Remote
  async act(session: Session, action: ScmAction, signal: AbortSignal): Promise<ScmOperation> {
    signal.throwIfAborted()
    if (action.kind === 'checkout' || action.kind === 'createBranch' || action.kind === 'deleteBranch' || action.kind === 'pushBranch') {
      const name = action.kind === 'checkout' || action.kind === 'pushBranch' ? action.branch : action.name
      if (!isBranchName(name)) throw new RemoteError('scm/invalid-branch', 'Not a branch name', {})
    }
    if (action.kind === 'pull' && action.source !== undefined) this.assertRemoteTrackingBranch(action.source)
    if (action.kind === 'push' && action.target !== undefined) this.assertRemoteTrackingBranch(action.target)
    if (action.kind === 'merge' || action.kind === 'mergeInto') this.assertRef(action.source)
    if (action.kind === 'mergeInto' && !isBranchName(action.target)) {
      throw new RemoteError('scm/invalid-branch', 'Not a branch name', {})
    }
    if (action.kind === 'trackRemote' && !isBranchName(action.remote)) {
      throw new RemoteError('scm/invalid-branch', 'Not a branch name', {})
    }
    if (action.kind === 'createBranch' && action.from !== undefined
      && !/^[0-9a-fA-F]{4,64}$/.test(action.from) && !isBranchName(action.from)) {
      throw new RemoteError('scm/invalid-branch', 'Not a starting revision', {})
    }
    if (action.kind === 'dropCommit' && !/^[0-9a-f]{4,64}$/i.test(action.commit)) {
      throw new RemoteError('scm/invalid-commit', 'Not a commit id', {})
    }
    if (action.kind === 'commitAll' && action.message.trim().length === 0) {
      throw new RemoteError('scm/invalid-message', 'Commit message must not be empty', {})
    }
    if ((action.kind === 'stage' || action.kind === 'unstage')
      && action.paths.some(path => path.length === 0 || path.includes('\0'))) {
      throw new RemoteError('scm/invalid-path', 'Not a repository path', {})
    }
    if (action.kind === 'resolveConflict' && (action.path.length === 0 || action.path.includes('\0'))) {
      throw new RemoteError('scm/invalid-path', 'Not a repository path', {})
    }
    if (action.kind === 'commitPending' && action.message.trim().length === 0) {
      throw new RemoteError('scm/invalid-message', 'Commit message must not be empty', {})
    }
    if ((action.kind === 'createTag' || action.kind === 'deleteTag') && !isBranchName(action.name)) {
      throw new RemoteError('scm/invalid-tag', 'Not a label name', {})
    }
    if (action.kind === 'renameBranch' && (!isBranchName(action.from) || !isBranchName(action.to))) {
      throw new RemoteError('scm/invalid-branch', 'Not a branch name', {})
    }
    if (action.kind === 'deleteRemoteBranch' && !isBranchName(action.remote)) {
      throw new RemoteError('scm/invalid-branch', 'Not a branch name', {})
    }
    if (action.kind === 'createTag') this.assertRef(action.target)
    if (action.kind === 'rebase') this.assertRef(action.onto)
    if (action.kind === 'cherryPick') this.assertRef(action.commit)
    if (action.kind === 'checkoutCommit') this.assertRef(action.commit)
    return await this.serialize(session, signal, async (git) => {
      const result = await this.perform(git, action)
      const head = await git(['rev-parse', 'HEAD'], [0, 128])
      return { ...result, head: head.code === 0 ? head.stdout.trim() : null }
    })
  }

  /**
   * Run the write one action names.
   * @param git - runner bound to the checkout.
   * @param action - the write to perform.
   * @returns its outcome without the resulting HEAD.
   */
  private async perform(git: Git, action: ScmAction): Promise<ScmOperation> {
    switch (action.kind) {
      case 'fetch':
        return await fetchAll(git)
      case 'pull': {
        const upstream = action.source ?? await this.upstreamOf(git)
        return await pull(git, upstream)
      }
      case 'push': {
        const branch = await this.branchOf(git)
        return await push(git, branch, action.target)
      }
      case 'merge':
        return await merge(git, action.source)
      case 'mergeInto':
        return await mergeInto(git, action.source, action.target)
      case 'pushBranch':
        return await pushBranch(git, action.branch)
      case 'checkout':
        return await checkout(git, action.branch)
      case 'checkoutCommit':
        return await checkoutCommit(git, action.commit)
      case 'trackRemote':
        return await trackRemote(git, action.remote)
      case 'renameBranch':
        return await renameBranch(git, action.from, action.to)
      case 'deleteRemoteBranch':
        return await deleteRemoteBranch(git, action.remote)
      case 'rebase':
        return await rebase(git, action.onto)
      case 'cherryPick':
        return await cherryPick(git, action.commit)
      case 'dropCommit':
        return await dropCommit(git, action.commit)
      case 'pushShelves':
        return await pushShelves(git)
      case 'pullShelves':
        return await pullShelves(git)
      case 'pushReviewNotes':
        return await pushReviewNotes(git)
      case 'pullReviewNotes':
        return await pullReviewNotes(git)
      case 'createBranch':
        return await createBranch(git, action.name, action.from)
      case 'deleteBranch':
        return await deleteBranch(git, action.name)
      case 'commitAll':
        return await commitAll(git, action.message)
      case 'stage':
        return await stagePaths(git, action.paths)
      case 'unstage':
        return await unstagePaths(git, action.paths)
      case 'commitPending':
        return await commitPending(git, action.message)
      case 'createTag':
        return await createTag(git, action.name, action.target, action.message)
      case 'deleteTag':
        return await deleteTag(git, action.name)
      case 'continueOperation':
        return await continueOperation(git, await repoState(git))
      case 'abortOperation':
        return await abortOperation(git, await repoState(git))
      case 'resolveConflict':
        return await resolveConflict(git, action.path, action.strategy)
      default: {
        const exhaustive: never = action
        return exhaustive
      }
    }
  }

  /**
   * Runner bound to the Session's current directory.
   * @param session - Session whose directory and policy apply.
   * @param signal - cancellation of every command.
   * @returns the runner.
   */
  private gitFor(session: Session, signal: AbortSignal): Git {
    return gitIn(this.home, this.gitConfig, session, this.home.workingDirectory.get(session), signal)
  }

  /**
   * Bind the GitHub CLI runner to the Session's current directory.
   * @param session - Session whose directory, permissions, and execution world apply.
   * @param signal - cancellation of every command.
   * @returns the runner.
   */
  private ghFor(session: Session, signal: AbortSignal): Git {
    return ghIn(this.home, { ...this.gitConfig, command: this.config.ghCommand }, session, this.home.workingDirectory.get(session), signal)
  }

  /** Resolved Git executable and process limits. */
  private get gitConfig(): GitConfig {
    return {
      command: this.config.gitCommand,
      timeoutMs: this.config.gitTimeoutMs,
      graceMs: this.config.graceMs,
      maxOutputBytes: this.config.maxOutputBytes,
    }
  }

  /**
   * Run one write after every earlier write of the same repository settled.
   * @param session - Session whose directory selects the queue.
   * @param signal - cancellation of the commands.
   * @param operation - the write, given a runner bound to the checkout.
   * @returns its outcome.
   */
  private async serialize<T>(session: Session, signal: AbortSignal, operation: (git: Git) => Promise<T>): Promise<T> {
    const cwd = this.home.workingDirectory.get(session)
    const probe = gitIn(this.home, this.gitConfig, session, cwd, signal)
    const top = await probe(['rev-parse', '--show-toplevel'], [0, 128])
    const key = top.code === 0 ? top.stdout.trim() : cwd
    const previous = this.writes.get(key) ?? Promise.resolve()
    const current = previous.catch(() => undefined).then(() => operation(gitIn(this.home, this.gitConfig, session, cwd, signal)))
    this.writes.set(key, current)
    try {
      return await current
    } finally {
      if (this.writes.get(key) === current) this.writes.delete(key)
    }
  }

  /**
   * Upstream ref of the checked-out branch.
   * @param git - runner bound to the checkout.
   * @returns the ref.
   * @throws `scm/no-upstream` when the branch tracks nothing.
   */
  private async upstreamOf(git: Git): Promise<string> {
    const out = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], [0, 128])
    if (out.code !== 0) throw new RemoteError('scm/no-upstream', 'The checked-out branch tracks no upstream', {})
    return out.stdout.trim()
  }

  /**
   * Name of the checked-out branch.
   * @param git - runner bound to the checkout.
   * @returns the branch name.
   * @throws `scm/detached` on a detached HEAD.
   */
  private async branchOf(git: Git): Promise<string> {
    const out = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], [0, 1])
    if (out.code !== 0) throw new RemoteError('scm/detached', 'HEAD is detached', {})
    return out.stdout.trim()
  }
}

export default ScmPanelController

/**
 * Normalize a path for comparison, case-insensitively on Windows.
 * @param path - native path.
 * @returns the comparable form.
 */
function comparable(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '')
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

/**
 * Last segment of a path.
 * @param path - native path.
 * @returns the display name.
 */
function baseName(path: string): string {
  return path.split(/[\\/]/).filter(part => part.length > 0).at(-1) ?? path
}
