/** Wire types of the version-control panel. */

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The request named a string that is not a commit object name. */
    'scm/invalid-commit': Record<string, never>
    /** The request named a string that is not an accepted branch name. */
    'scm/invalid-branch': Record<string, never>
    /** The checked-out branch tracks no upstream. */
    'scm/no-upstream': Record<string, never>
    /** HEAD is detached, so no branch can be pushed. */
    'scm/detached': Record<string, never>
    /** The commit message was empty. */
    'scm/invalid-message': Record<string, never>
    /** The Session has no live Agent, so its directory cannot change. */
    'scm/session-not-live': Record<string, never>
    /** A path was empty or contained NUL. */
    'scm/invalid-path': Record<string, never>
    /** A comparison side was not a revision this panel accepts. */
    'scm/invalid-ref': Record<string, never>
    /** A label name was not accepted. */
    'scm/invalid-tag': Record<string, never>
    /** A shelf name was not accepted. */
    'scm/invalid-shelf': Record<string, never>
    /** A search query was empty or too long. */
    'scm/invalid-query': Record<string, never>
    /** A review comment was empty or too long. */
    'scm/invalid-comment': Record<string, never>
    /** A git write command failed. */
    'scm/git-failed': Record<string, never>
    /** A pasted token was empty or malformed. */
    'scm/invalid-token': Record<string, never>
  }
}

/** One commit in the graph. */
export interface ScmCommit {
  /** Full object name. */
  readonly id: string
  /** Abbreviated object name. */
  readonly short: string
  /** Parent object names, first parent first. */
  readonly parents: readonly string[]
  /** Author display name. */
  readonly author: string
  /** Author email address. */
  readonly email: string
  /** Author time in seconds since the Unix epoch. */
  readonly time: number
  /** First line of the commit message. */
  readonly subject: string
  /** Decorations such as branch names and tags. */
  readonly refs: readonly string[]
}

/** One branch the repository reports. */
export interface ScmBranch {
  /** Short name, without `refs/heads/` or `refs/remotes/`. */
  readonly name: string
  /** Whether the ref lives under `refs/remotes/`. */
  readonly remote: boolean
  /** Full head object name. */
  readonly head: string
  /** Whether this is the checked-out branch. */
  readonly current: boolean
  /** Upstream ref of a local branch, or null. */
  readonly upstream: string | null
  /** Commits ahead of the upstream, when known. */
  readonly ahead: number
  /** Commits behind the upstream, when known. */
  readonly behind: number
  /** Author of the head commit. */
  readonly author: string
  /** Commit time of the head in seconds since the Unix epoch. */
  readonly time: number
  /** Subject of the head commit. */
  readonly subject: string
  /** Whether the branch is already contained in the checked-out branch. */
  readonly merged: boolean
  /** First merge commit that brought the branch into the checked-out branch, when known. */
  readonly mergedAt: string | null
}

/** One shelved change set. */
export interface ScmShelf {
  /** Shelf name, without the ref prefix. */
  readonly name: string
  /** Commit the shelf stores. */
  readonly commit: string
  /** Creation time in seconds since the Unix epoch. */
  readonly time: number
  /** Shelf subject. */
  readonly subject: string
}

/** One blamed line of a file. */
export interface ScmBlameLine {
  /** One-based line number in the blamed revision. */
  readonly line: number
  /** Commit that last changed the line. */
  readonly commit: string
  /** Abbreviated commit object name. */
  readonly short: string
  /** Author of that commit. */
  readonly author: string
  /** Author time in milliseconds. */
  readonly time: number
  /** The line's text. */
  readonly text: string
}

/** Whole-file attribution. */
export interface ScmBlame {
  /** Repository-relative path. */
  readonly path: string
  /** Revision the file was blamed at. */
  readonly revision: string
  /** Lines in order. */
  readonly lines: readonly ScmBlameLine[]
  /** Whether the listing stopped at the configured line limit. */
  readonly truncated: boolean
}

/** One open change request on the code host for a branch. */
export interface ScmBranchPr {
  /** Local branch the change request heads. */
  readonly branch: string
  /** Change request number. */
  readonly number: number
  /** State on the code host. */
  readonly state: 'open' | 'closed' | 'merged'
  /** Rolled-up check state. */
  readonly checks: 'none' | 'pending' | 'success' | 'failure'
  /** Review decision. */
  readonly review: 'approved' | 'changes-requested' | 'review-required' | 'none'
  /** Whether the change request is a draft. */
  readonly draft: boolean
  /** Web URL. */
  readonly url: string
}

/** Where one line comment points inside a changeset. */
export interface ScmCommentAnchor {
  /** Repository-relative path. */
  readonly path: string
  /** Compared side: left is the old file, right is the new one. */
  readonly side: 'L' | 'R'
  /** One-based line number on that side. */
  readonly line: number
}

/** Outcome of publishing review comments to the code host. */
export interface ScmPublishResult {
  /** Whether the host accepted the review. */
  readonly ok: boolean
  /** Stable outcome code. */
  readonly code: string
  /** One-line summary. */
  readonly message: string
  /** Review URL the host returned, when any. */
  readonly url: string | null
  /** Comments the request carried. */
  readonly published: number
}

/** One review comment attached to a changeset. */
export interface ScmReviewComment {
  /** Stable identifier within the commit. */
  readonly id: string
  /** Comment text. */
  readonly body: string
  /** Author recorded when the comment was written. */
  readonly author: string
  /** Time in milliseconds since the Unix epoch. */
  readonly time: number
  /** Line the comment points at, or null for a changeset-level comment. */
  readonly anchor?: ScmCommentAnchor | null
}

/** One label (Git tag) in the repository. */
export interface ScmTag {
  /** Short label name. */
  readonly name: string
  /** Commit the label points at. */
  readonly commit: string
  /** Creation time in seconds since the Unix epoch. */
  readonly time: number
  /** Subject of the labelled commit. */
  readonly subject: string
}

/** Working-tree counts. */
export interface ScmStatus {
  /** Files staged for the next commit. */
  readonly staged: number
  /** Tracked files with unstaged changes. */
  readonly modified: number
  /** Untracked files. */
  readonly untracked: number
  /** Files with unresolved conflicts. */
  readonly conflicts: number
}

/** One pending change of the checkout. */
export interface ScmChange {
  /** Repository-relative path. */
  readonly path: string
  /** Kind of the change. */
  readonly status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflicted'
  /** Whether the index differs from HEAD. */
  readonly staged: boolean
  /** Whether the working tree differs from the index. */
  readonly unstaged: boolean
  /** Previous path of a rename. */
  readonly from: string | null
}

/** Unmerged state of one conflicted path, named the way Git reports it. */
export type ScmConflictKind =
  | 'both-modified'
  | 'both-added'
  | 'added-by-us'
  | 'added-by-them'
  | 'deleted-by-us'
  | 'deleted-by-them'
  | 'both-deleted'

/** Rename one side of the merge made for a conflicted path. */
export interface ScmConflictMove {
  /** Path the conflicted file was moved from. */
  readonly path: string
  /** Side of the merge that made the rename. */
  readonly by: 'ours' | 'theirs'
}

/** One path a merge left unresolved. */
export interface ScmConflict {
  /** Repository-relative path. */
  readonly path: string
  /** Unmerged state of the path. */
  readonly kind: ScmConflictKind
  /** Rename of either side that involves this path, when Git reported one. */
  readonly move: ScmConflictMove | null
}

/** One pending change's comparison. */
export interface ScmFileDiff {
  /** Repository-relative path. */
  readonly path: string
  /** Unified patch of the unstaged or staged side. */
  readonly text: string
  /** Whether the patch was cut at the byte limit. */
  readonly truncated: boolean
  /** Whether the file is untracked, so Git has no patch for it. */
  readonly untracked: boolean
}

/** Checkout facts of the Session's current directory. */
export interface ScmRepo {
  /** Top-level directory of the checkout. */
  readonly root: string
  /** Last path segment of the root. */
  readonly name: string
  /** URL of the `origin` remote, or null. */
  readonly remote: string | null
  /** Checked-out branch, or null while detached. */
  readonly branch: string | null
  /** Whether HEAD is detached. */
  readonly detached: boolean
  /** Upstream ref of the checked-out branch, or null. */
  readonly upstream: string | null
  /** Commits ahead of the upstream. */
  readonly ahead: number
  /** Commits behind the upstream. */
  readonly behind: number
  /** Commit the working copy currently has checked out, when any. */
  readonly head: string | null
  /** In-progress operation the working tree is in. */
  readonly state: 'idle' | 'merging' | 'rebasing' | 'cherry-picking' | 'reverting'
}

/** Loaded view of one checkout. */
export interface ScmSnapshot {
  readonly ok: true
  readonly repo: ScmRepo
  readonly branches: readonly ScmBranch[]
  readonly commits: readonly ScmCommit[]
  readonly status: ScmStatus
  /** The pending changes the status counts. */
  readonly changes: readonly ScmChange[]
  /** Paths the current merge or rebase left unresolved, with their unmerged state. */
  readonly conflicts: readonly ScmConflict[]
  /** Commits the upstream has and the checked-out branch does not. */
  readonly incoming: readonly string[]
  /** Whether the commit list stopped at the configured limit. */
  readonly truncated: boolean
}

/** A directory that is not a checkout, or a repository Git refused to read. */
export interface ScmUnavailable {
  readonly ok: false
  /** Stable reason code. */
  readonly code: 'not-a-checkout' | 'git-failed'
  /** User-facing explanation. */
  readonly message: string
}

/** Result of loading a checkout. */
export type ScmSnapshotResult = ScmSnapshot | ScmUnavailable

/** One file a commit changed. */
export interface ScmFileChange {
  readonly path: string
  readonly additions: number
  readonly deletions: number
}

/** Everything the detail panel shows for one commit. */
export interface ScmCommitDetail {
  readonly id: string
  readonly short: string
  readonly author: string
  readonly email: string
  readonly time: number
  readonly subject: string
  readonly body: string
  readonly parents: readonly string[]
  readonly files: readonly ScmFileChange[]
  /** Unified patch text, bounded by `maxDiffBytes`. */
  readonly patch: string
  /** Whether the patch was cut at the configured byte limit. */
  readonly patchTruncated: boolean
}

/** One commit the upstream has and the checked-out branch does not. */
export interface ScmIncomingCommit {
  readonly id: string
  readonly short: string
  readonly author: string
  readonly time: number
  readonly subject: string
}

/** One file the upstream changed relative to the checked-out branch. */
export interface ScmIncomingFile {
  readonly path: string
  readonly status: 'added' | 'modified' | 'deleted' | 'renamed'
  readonly additions: number
  readonly deletions: number
}

/** What a pull would bring into the checked-out branch. */
export interface ScmIncoming {  /** Upstream ref that was compared, or null when the branch tracks nothing. */
  readonly upstream: string | null
  /** Commits the upstream has and HEAD does not. */
  readonly commits: readonly ScmIncomingCommit[]
  /** Files those commits changed. */
  readonly files: readonly ScmIncomingFile[]
}

/** Comparison of two refs. */
export interface ScmComparison {
  /** Left side of the comparison. */
  readonly base: string
  /** Right side of the comparison. */
  readonly head: string
  /** Whether both sides were reduced to their merge base first. */
  readonly mode: 'merge-base' | 'direct'
  /** Commits the head has and the base does not. */
  readonly commits: number
  /** Files the two sides differ in. */
  readonly files: readonly ScmIncomingFile[]
}

/** One place a Session can work: a registered Workspace, a Git worktree, or the repository root. */
export interface ScmWorkspaceEntry {
  /** Absolute directory. */
  readonly path: string
  /** Display name. */
  readonly label: string
  /** Where the entry came from. */
  readonly kind: 'repo' | 'worktree' | 'workspace'
  /** Checked-out branch of a worktree, when known. */
  readonly branch: string | null
  /** Whether this is the Session's current directory. */
  readonly current: boolean
}

/** Places the Session can switch to. */
export interface ScmWorkspaceList {
  /** The Session's current directory. */
  readonly current: string
  readonly entries: readonly ScmWorkspaceEntry[]
}

/** One write the panel can request. */
export type ScmAction =
  | { readonly kind: 'fetch' }
  | {
    readonly kind: 'pull'
    /** Remote-tracking branch to fast-forward from; omit to use the checked-out branch's upstream. */
    readonly source?: string
  }
  | {
    readonly kind: 'push'
    /**
     * Remote-tracking destination that leaves upstream configuration unchanged;
     * omit for Git's configured push behavior and the origin fallback.
     */
    readonly target?: string
  }
  | { readonly kind: 'merge'; readonly source: string }
  | { readonly kind: 'mergeInto'; readonly source: string; readonly target: string }
  | { readonly kind: 'checkout'; readonly branch: string }
  | { readonly kind: 'pushBranch'; readonly branch: string }
  | { readonly kind: 'checkoutCommit'; readonly commit: string }
  | { readonly kind: 'trackRemote'; readonly remote: string }
  | { readonly kind: 'renameBranch'; readonly from: string; readonly to: string }
  | { readonly kind: 'deleteRemoteBranch'; readonly remote: string }
  | { readonly kind: 'rebase'; readonly onto: string }
  | { readonly kind: 'cherryPick'; readonly commit: string }
  | { readonly kind: 'dropCommit'; readonly commit: string }
  | { readonly kind: 'pushShelves' }
  | { readonly kind: 'pullShelves' }
  | { readonly kind: 'pushReviewNotes' }
  | { readonly kind: 'pullReviewNotes' }
  | { readonly kind: 'createBranch'; readonly name: string; readonly from?: string }
  | { readonly kind: 'deleteBranch'; readonly name: string }
  | { readonly kind: 'commitAll'; readonly message: string }
  | { readonly kind: 'stage'; readonly paths: readonly string[] }
  | { readonly kind: 'unstage'; readonly paths: readonly string[] }
  | { readonly kind: 'commitPending'; readonly message: string }
  | { readonly kind: 'createTag'; readonly name: string; readonly target: string; readonly message?: string }
  | { readonly kind: 'deleteTag'; readonly name: string }
  | { readonly kind: 'continueOperation' }
  | { readonly kind: 'abortOperation' }
  | { readonly kind: 'resolveConflict'; readonly path: string; readonly strategy: 'ours' | 'theirs' | 'mark' }

/** One signed-in GitHub CLI account. */
export interface ScmGithubAccount {
  /** GitHub login name. */
  readonly login: string
  /** Host the account is signed in to. */
  readonly host: string
}

/** Sign-in state of the GitHub CLI on this machine. */
export interface ScmGithubStatus {
  /** Whether the `gh` executable is installed. */
  readonly available: boolean
  /** Whether at least one account is signed in. */
  readonly signedIn: boolean
  /** Signed-in accounts. */
  readonly accounts: readonly ScmGithubAccount[]
}

/** One repository the signed-in GitHub user can see. */
export interface ScmGithubRepo {
  /** `owner/name`. */
  readonly name: string
  /** HTTPS URL of the repository. */
  readonly url: string
  /** Whether the repository is private. */
  readonly private: boolean
  /** Default branch, when known. */
  readonly branch: string | null
  /** Last update time in milliseconds. */
  readonly updatedAt: number
}

/** What a merge would do, computed without touching the working tree. */
export interface ScmMergePreview {
  /** Whether this Git supports `merge-tree`; false falls back to no preview. */
  readonly supported: boolean
  /** Files the merge would leave conflicted. */
  readonly conflicts: readonly string[]
  /** Commits the source revision brings in. */
  readonly commits: number
}

/** Outcome of one write. */
export interface ScmOperation {
  readonly ok: boolean
  /** Stable outcome code, such as `conflicted` or `diverged`. */
  readonly code: string
  /** One-line summary for the toast. */
  readonly message: string
  /** Bounded command output for the details disclosure. */
  readonly output: string
  /** Files with unresolved conflicts after the write. */
  readonly conflicts: readonly string[]
  /** HEAD after the write, so the panel can highlight the new tip. */
  readonly head?: string | null
}
/** One check run on a change request's head commit. */
export interface ScmChangeRequestCheck {
  /** Check name as the host shows it. */
  readonly name: string
  /** Normalized state. */
  readonly state: 'pending' | 'success' | 'failure' | 'neutral' | 'skipped' | 'cancelled'
  /** Details URL, when the host exposes one. */
  readonly url: string | null
}

/** Detail of the change request that heads the checked-out branch. */
export interface ScmChangeRequestDetail {
  /** Host-assigned number. */
  readonly number: number
  /** Web page. */
  readonly url: string
  /** Title as the author wrote it. */
  readonly title: string
  /** Lifecycle state. */
  readonly state: 'open' | 'closed' | 'merged'
  /** Whether the author marked it as a draft. */
  readonly draft: boolean
  /** Author login, or null when the host hides it. */
  readonly author: string | null
  /** Branch carrying the proposed commits. */
  readonly headBranch: string
  /** Branch it merges into. */
  readonly baseBranch: string
  /** Lines added. */
  readonly additions: number
  /** Lines deleted. */
  readonly deletions: number
  /** Merge conflict status. */
  readonly mergeability: 'mergeable' | 'conflicting' | 'unknown'
  /** Whether the host would merge it now for the signed-in user. */
  readonly mergeReady: boolean
  /** Aggregate review outcome. */
  readonly reviewDecision: 'approved' | 'changes-requested' | 'review-required' | 'none'
  /** Combined check outcome. */
  readonly checksRollup: 'pending' | 'success' | 'failure' | 'neutral' | 'skipped' | 'cancelled' | 'none'
  /** Whether more checks exist than the list carries. */
  readonly checksTruncated: boolean
  /** Checks on the head commit. */
  readonly checks: readonly ScmChangeRequestCheck[]
  /** Unresolved review threads. */
  readonly unresolvedThreads: number
  /** ISO 8601 time of the host's last update. */
  readonly updatedAt: string
}
/** Outcome of applying a branch to a new working copy. */
export interface ScmBranchApplication {
  /** Whether the working copy exists. */
  readonly ok: boolean
  /** Failure reason, or the new path on success. */
  readonly message: string
  /** Absolute path of the new working copy, empty on failure. */
  readonly path: string
}