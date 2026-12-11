# Version control

English | [中文](scm.zh.md)

Version control exposes the Session's current Git checkout through `ctx.scmPanel` and the browser Version control view. The [Host package README](../../packages/scm/scm/README.md) owns installation, configuration, and workflow limits; [`types.ts`](../../packages/scm/scm/src/types.ts) owns the complete wire field definitions. The [browser package README](../../packages/scm/client-ui-scm/README.md) owns presentation and interaction.

<a id="checkout-data"></a>
## Checkout data

A snapshot identifies the checkout root, current branch and upstream, ahead and behind counts, in-progress operation, branches, bounded commit history, pending changes, conflicts, and incoming upstream commits. Branch records carry head authorship, upstream tracking, merge containment, and optional code-host change-request state. Commit details add changed files and bounded patch text.

Workspace listing and switching use the Session's live Agent and workspace registry. Blame, file history, revision comparison, labels, shelves, review comments, and code-host repository listings use their own bounded request and result types.

<a id="repository-writes"></a>
## Repository writes

Staging, check-in, fetch, pull, push, merge, rebase, cherry-pick, branch changes, conflict resolution, shelves, and review-note synchronization are explicit operations. Writes of one repository run one at a time across Sessions. Pull fast-forwards the checked-out branch and reports diverged history instead of creating an implicit merge; push sends committed history and leaves pending changes local.

A pull or push can name a remote-tracking branch for that operation without changing the configured upstream. Merge previews report conflicts before the write, and conflict results retain each path's unmerged state and any rename reported by Git.

<a id="code-host-integration"></a>
## Code-host integration

Change-request badges and review publishing use the optional forge integration and the GitHub CLI. Review comments can point to one old-side or new-side diff line. Publication requires an applicable open change request and rejects lines outside its diff.

<a id="errors"></a>
## Errors

Remote failures use typed `scm/*` error details for invalid refs, paths, messages, credentials, missing upstreams, detached checkouts, inactive Sessions, and Git write failures. Callers receive a rejected operation rather than a partial success result.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxscmpanel--scmpanelcontroller"></a>

### `ctx.scmPanel` — `ScmPanelController`

Serves the version-control panel: reads the checkout of the Session's current directory with the Session's permissions and execution world, and performs explicit pulls, pushes, merges, and branch changes. Writes of one repository run one at a time, whichever Session asks for them.

```ts cordis-catalog
/**
 * Read the checkout of the Session's current directory.
 * @param session - Session whose directory and permissions apply.
 * @param signal - request cancellation.
 * @returns the snapshot, or why the directory is not a readable checkout.
 */
@Remote async snapshot(session: Session, signal: AbortSignal): Promise<ScmSnapshotResult>

/**
 * Read one commit of the Session's checkout.
 * @param session - Session whose directory and permissions apply.
 * @param id - commit object name.
 * @param signal - request cancellation.
 * @returns its metadata, files, and patch.
 */
@Remote async commit(session: Session, id: string, signal: AbortSignal): Promise<ScmCommitDetail>

/**
 * List the places this Session can work in: its current directory, the
 * repository root, the repository's worktrees, and this installation's
 * registered Workspaces.
 * @param session - Session whose current directory is the first entry.
 * @param signal - request cancellation.
 * @returns the entries.
 */
@Remote async workspaces(session: Session, signal: AbortSignal): Promise<ScmWorkspaceList>

/**
 * Move this Session to another directory.
 * @param session - Session whose directory changes.
 * @param path - absolute directory to enter.
 * @param signal - request cancellation.
 * @returns the canonical directory the Session committed.
 */
@Remote async switchWorkspace(session: Session, path: string, signal: AbortSignal): Promise<string>

/**
 * Read one pending change's patch.
 * @param session - Session whose directory and permissions apply.
 * @param path - repository-relative path.
 * @param staged - compare the index with HEAD instead of the working tree with the index.
 * @param untracked - whether the file is untracked.
 * @param signal - request cancellation.
 * @returns the comparison.
 */
@Remote async fileDiff(session: Session, path: string, staged: boolean, untracked: boolean, signal: AbortSignal): Promise<ScmFileDiff>

/**
 * Read what a pull would bring into the checked-out branch.
 * @param session - Session whose directory and permissions apply.
 * @param signal - request cancellation.
 * @returns the upstream, its commits, and the files it changed.
 */
@Remote async incoming(session: Session, signal: AbortSignal): Promise<ScmIncoming>

/**
 * Read one incoming file's patch against the upstream.
 * @param session - Session whose directory and permissions apply.
 * @param path - repository-relative path.
 * @param signal - request cancellation.
 * @returns the comparison.
 */
@Remote async incomingDiff(session: Session, path: string, signal: AbortSignal): Promise<ScmFileDiff>

/**
 * Compare two revisions.
 * @param session - Session whose directory and permissions apply.
 * @param base - left side of the comparison.
 * @param head - right side of the comparison.
 * @param mode - compare the trees directly, or reduce both sides to their merge base first.
 * @param signal - request cancellation.
 * @returns the changed files and how many commits the head has beyond the base.
 */
@Remote async compare( session: Session, base: string, head: string, mode: 'merge-base' | 'direct', signal: AbortSignal, ): Promise<ScmComparison>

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
@Remote async compareFile( session: Session, base: string, head: string, mode: 'merge-base' | 'direct', path: string, signal: AbortSignal, ): Promise<ScmFileDiff>

/**
 * List the repository's labels.
 * @param session - Session whose directory and permissions apply.
 * @param signal - request cancellation.
 * @returns the labels, newest first.
 */
@Remote async tags(session: Session, signal: AbortSignal): Promise<readonly ScmTag[]>

/**
 * Attribute every line of one file to the commit that last changed it.
 * @param session - Session whose directory and permissions apply.
 * @param path - repository-relative path.
 * @param revision - revision to blame.
 * @param signal - request cancellation.
 * @returns the attribution.
 */
@Remote async blame(session: Session, path: string, revision: string, signal: AbortSignal): Promise<ScmBlame>

/**
 * List the repository's shelves.
 * @param session - Session whose directory and permissions apply.
 * @param signal - request cancellation.
 * @returns the shelves, newest first.
 */
@Remote async shelves(session: Session, signal: AbortSignal): Promise<readonly ScmShelf[]>

/**
 * Store the tracked working-tree changes as a shelf without touching HEAD.
 * @param session - Session whose directory and permissions apply.
 * @param name - shelf name.
 * @param keep - keep the changes in the working tree too; false reverts them.
 * @param signal - request cancellation.
 * @returns the outcome.
 */
@Remote async shelve(session: Session, name: string, keep: boolean, signal: AbortSignal): Promise<ScmOperation>

/**
 * Apply one shelf to the working tree.
 * @param session - Session whose directory and permissions apply.
 * @param name - shelf name.
 * @param signal - request cancellation.
 * @returns the outcome.
 */
@Remote async unshelve(session: Session, name: string, signal: AbortSignal): Promise<ScmOperation>

/**
 * Delete one shelf.
 * @param session - Session whose directory and permissions apply.
 * @param name - shelf name.
 * @param signal - request cancellation.
 * @returns the outcome.
 */
@Remote async removeShelf(session: Session, name: string, signal: AbortSignal): Promise<ScmOperation>

/**
 * Look up the open change requests of the checkout's branches on its code host.
 * @param session - Session whose directory and permissions apply.
 * @param signal - request cancellation.
 * @returns one entry per branch that has a change request; empty without a code host.
 */
@Remote async pullRequests(session: Session, signal: AbortSignal): Promise<readonly ScmBranchPr[]>

/**
 * Read the GitHub CLI's sign-in state for the GitHub tab.
 * @param session - Session whose permissions and execution world apply.
 * @param signal - request cancellation.
 * @returns accounts when signed in; `available: false` when the CLI is missing.
 */
@Remote async githubStatus(session: Session, signal: AbortSignal): Promise<ScmGithubStatus>

/**
 * Sign the GitHub CLI in with a personal access token.
 * @param session - Session whose permissions and execution world apply.
 * @param token - token text; passed on standard input, never on the command line.
 * @param signal - request cancellation.
 * @returns the resulting sign-in state.
 */
@Remote async githubLogin(session: Session, token: string, signal: AbortSignal): Promise<ScmGithubStatus>

/**
 * List the repositories the signed-in GitHub user can see.
 * @param session - Session whose permissions and execution world apply.
 * @param signal - request cancellation.
 * @returns repositories, newest activity first; empty when signed out.
 */
@Remote async githubRepos(session: Session, signal: AbortSignal): Promise<readonly ScmGithubRepo[]>

/**
 * Clone one GitHub repository next to the Session's current directory.
 * @param session - Session whose permissions and execution world apply.
 * @param url - HTTPS URL of the repository.
 * @param signal - request cancellation.
 * @returns the path of the new clone.
 */
@Remote async cloneGithubRepo(session: Session, url: string, signal: AbortSignal): Promise<string>

/**
 * Search every commit message in the checkout.
 * @param session - Session whose directory and permissions apply.
 * @param query - fixed text the message must contain.
 * @param signal - request cancellation.
 * @returns matching commits, newest first.
 */
@Remote async searchCommits(session: Session, query: string, signal: AbortSignal): Promise<readonly ScmCommit[]>

/**
 * List the commits that changed one path.
 * @param session - Session whose directory and permissions apply.
 * @param path - repository-relative path.
 * @param signal - request cancellation.
 * @returns the commits, newest first.
 */
@Remote async fileHistory(session: Session, path: string, signal: AbortSignal): Promise<readonly ScmCommit[]>

/**
 * Read the review comments attached to one commit.
 * @param session - Session whose directory and permissions apply.
 * @param commit - commit object name.
 * @param signal - request cancellation.
 * @returns the comments.
 */
@Remote async reviewComments(session: Session, commit: string, signal: AbortSignal): Promise<readonly ScmReviewComment[]>

/**
 * Append one review comment to a commit.
 * @param session - Session whose directory and permissions apply.
 * @param commit - commit object name.
 * @param body - comment text.
 * @param anchor - optional diff path and line anchor.
 * @param signal - request cancellation.
 * @returns the commit's comments after the write.
 */
@Remote async addReviewComment( session: Session, commit: string, body: string, anchor: ScmCommentAnchor | null, signal: AbortSignal, ): Promise<readonly ScmReviewComment[]>

/**
 * Remove one review comment from a commit.
 * @param session - Session whose directory and permissions apply.
 * @param commit - commit object name.
 * @param id - comment identifier.
 * @param signal - request cancellation.
 * @returns the commit's comments after the write.
 */
@Remote async deleteReviewComment( session: Session, commit: string, id: string, signal: AbortSignal, ): Promise<readonly ScmReviewComment[]>

/**
 * Publish this commit's line-anchored comments as a code-host review.
 * @param session - Session whose directory and permissions apply.
 * @param commit - commit whose comments are published.
 * @param signal - request cancellation.
 * @returns the publication outcome.
 */
@Remote async publishReview(session: Session, commit: string, signal: AbortSignal): Promise<ScmPublishResult>

/**
 * Compute what merging one revision into the checked-out branch would do.
 * @param session - Session whose directory and permissions apply.
 * @param source - branch or changeset to merge.
 * @param signal - request cancellation.
 * @returns the conflicted files and incoming commit count; `supported: false` when Git cannot preview.
 */
@Remote async preview(session: Session, source: string, signal: AbortSignal): Promise<ScmMergePreview>

/**
 * Compute what merging one revision into another branch would do, without switching.
 * @param session - Session whose directory and permissions apply.
 * @param source - branch or changeset to merge.
 * @param target - local branch that would receive the merge.
 * @param signal - request cancellation.
 * @returns the conflicted files and incoming commit count; `supported: false` when Git cannot preview.
 */
@Remote async previewInto(session: Session, source: string, target: string, signal: AbortSignal): Promise<ScmMergePreview>

/**
 * Perform one explicit write in the Session's checkout.
 * @param session - Session whose directory, permissions, and queue apply.
 * @param action - the write to perform.
 * @param signal - request cancellation.
 * @returns the outcome, including unresolved conflicts.
 */
@Remote async act(session: Session, action: ScmAction, signal: AbortSignal): Promise<ScmOperation>
```

Types: [Session](session.md)

Source: [`packages/scm/scm/src/index.ts`](../../packages/scm/scm/src/index.ts)
<!-- END GENERATED cordis-surface -->
