/** Locale keys of the Host's operation codes. */

import type { ScmPanelKey } from './locales.ts'

export const CODE_KEYS: Readonly<Record<string, ScmPanelKey>> = {
  fetched: 'code.fetched',
  pulled: 'code.pulled',
  pushed: 'code.pushed',
  merged: 'code.merged',
  'checked-out': 'code.checked-out',
  'branch-created': 'code.branch-created',
  'branch-deleted': 'code.branch-deleted',
  conflicted: 'code.conflicted',
  diverged: 'code.diverged',
  'no-upstream': 'code.no-upstream',
  detached: 'code.detached',
  'invalid-branch': 'code.invalid-branch',
  'git-failed': 'code.git-failed',
  'fetch-failed': 'code.git-failed',
  'push-failed': 'code.git-failed',
  'merge-failed': 'code.git-failed',
  'checkout-failed': 'code.git-failed',
  'branch-create-failed': 'code.git-failed',
  'branch-delete-failed': 'code.git-failed',
  'branch-renamed': 'code.branch-renamed',
  'branch-rename-failed': 'code.branch-rename-failed',
  'invalid-shelf': 'code.invalid-shelf',
  'conflict-resolved': 'code.conflict-resolved',
  'resolve-failed': 'code.resolve-failed',
  'invalid-query': 'code.invalid-query',
  'invalid-comment': 'code.invalid-comment',
  'comment-added': 'code.comment-added',
  'notes-pushed': 'code.notes-pushed',
  'notes-pulled': 'code.notes-pulled',
  'notes-push-failed': 'code.notes-push-failed',
  'notes-pull-failed': 'code.notes-pull-failed',
  shelved: 'code.shelved',
  unshelved: 'code.unshelved',
  'shelf-deleted': 'code.shelf-deleted',
  'shelf-failed': 'code.shelf-failed',
  'unshelve-failed': 'code.unshelve-failed',
  'shelf-missing': 'code.shelf-missing',
  'nothing-to-shelve': 'code.nothing-to-shelve',
  'shelf-delete-failed': 'code.shelf-delete-failed',
  rebased: 'code.rebased',
  'cherry-picked': 'code.cherry-picked',
  'rebase-failed': 'code.rebase-failed',
  'cherry-pick-failed': 'code.cherry-pick-failed',
  'shelves-pushed': 'code.shelves-pushed',
  'shelves-pulled': 'code.shelves-pulled',
  'shelves-push-failed': 'code.shelves-push-failed',
  'shelves-pull-failed': 'code.shelves-pull-failed',
  committed: 'code.committed',
  continued: 'code.continued',
  aborted: 'code.aborted',
  staged: 'code.staged',
  unstaged: 'code.unstaged',
  'stage-failed': 'code.stage-failed',
  'unstage-failed': 'code.unstage-failed',
  'nothing-selected': 'code.nothing-selected',
  'nothing-to-commit': 'code.nothing-to-commit',
  'invalid-message': 'code.invalid-message',
  'commit-failed': 'code.git-failed',
  'add-failed': 'code.git-failed',
  'continue-failed': 'code.git-failed',
  'abort-failed': 'code.git-failed',
  'no-operation': 'code.git-failed',
  tracked: 'code.tracked',
  'track-failed': 'code.track-failed',
  'invalid-ref': 'code.invalid-ref',
  'invalid-tag': 'code.invalid-tag',
  tagged: 'code.tagged',
  'tag-deleted': 'code.tag-deleted',
  'tag-failed': 'code.tag-failed',
  'tag-delete-failed': 'code.tag-delete-failed',
}
/**
 * Notice text of one finished operation.
 * @param t - locale lookup.
 * @param operation - finished operation.
 * @returns the localized success line, or the stderr reason on failure.
 */
export function operationNotice(t: (key: ScmPanelKey) => string, operation: { ok: boolean; code: string; message: string }): string {
  const key = CODE_KEYS[operation.code]
  return operation.ok
    ? (key === undefined ? operation.message : t(key))
    : (operation.message.length > 0 ? operation.message : t(key ?? 'notice.failed'))
}