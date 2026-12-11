/** Remote contribution and slot registration of the version-control panel. */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-scm/remote'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import { ScmView } from './ScmView.tsx'
import type { ScmViewInjected } from './ScmView.tsx'
import { en, NS, zh } from './locales.ts'

/** Services required before the panel contributes itself. */
export const inject = ['remote', 'slots', 'locale']

/**
 * Mount the panel Remote, then its view.
 * @param ctx - browser plugin context.
 * @param contribution - generated Remote definitions of the Panel service.
 * @returns the disposer that withdraws the view, then the Remote.
 */
export async function mountScm(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  const unmountRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.scmPanel', 'slots', 'locale'], registerUi)
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await unmountRemote()
    throw error
  }
  return async () => {
    await ui.dispose()
    await unmountRemote()
  }
}

/**
 * Register the locale dictionaries and the Conversation View.
 * @param ctx - context that owns the slot and locale services.
 */
function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'scm: dictionaries')
  const t = ctx.locale.bind(NS)
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'scm',
    order: 20,
    locale: NS,
    label: () => t('view.label'),
    inject: (sessionId: SessionId): ScmViewInjected => ({
      load: signal => ctx.remote.scmPanel.snapshot(sessionId, signal),
      loadCommit: (id, signal) => ctx.remote.scmPanel.commit(sessionId, id, signal),
      preview: (source, signal) => ctx.remote.scmPanel.preview(sessionId, source, signal),
      previewInto: (source, target, signal) => ctx.remote.scmPanel.previewInto(sessionId, source, target, signal),
      fileDiff: (path, staged, untracked, signal) => ctx.remote.scmPanel.fileDiff(sessionId, path, staged, untracked, signal),
      incoming: signal => ctx.remote.scmPanel.incoming(sessionId, signal),
      incomingDiff: (path, signal) => ctx.remote.scmPanel.incomingDiff(sessionId, path, signal),
      compare: (base, head, mode, signal) => ctx.remote.scmPanel.compare(sessionId, base, head, mode, signal),
      compareFile: (base, head, mode, path, ignoreWhitespace, signal) => ctx.remote.scmPanel.compareFile(sessionId, base, head, mode, path, ignoreWhitespace, signal),
      tags: signal => ctx.remote.scmPanel.tags(sessionId, signal),
      blame: (path, revision, signal) => ctx.remote.scmPanel.blame(sessionId, path, revision, signal),
      shelves: signal => ctx.remote.scmPanel.shelves(sessionId, signal),
      shelve: (name, keep, signal) => ctx.remote.scmPanel.shelve(sessionId, name, keep, signal),
      unshelve: (name, signal) => ctx.remote.scmPanel.unshelve(sessionId, name, signal),
      removeShelf: (name, signal) => ctx.remote.scmPanel.removeShelf(sessionId, name, signal),
      pullRequests: signal => ctx.remote.scmPanel.pullRequests(sessionId, signal),
      changeRequest: signal => ctx.remote.scmPanel.changeRequest(sessionId, signal),
      applyBranch: (branch, signal) => ctx.remote.scmPanel.applyBranch(sessionId, branch, signal),
      githubStatus: signal => ctx.remote.scmPanel.githubStatus(sessionId, signal),
      githubLogin: (token, signal) => ctx.remote.scmPanel.githubLogin(sessionId, token, signal),
      githubRepos: signal => ctx.remote.scmPanel.githubRepos(sessionId, signal),
      cloneRepo: (url, signal) => ctx.remote.scmPanel.cloneGithubRepo(sessionId, url, signal),
      searchCommits: (query, signal) => ctx.remote.scmPanel.searchCommits(sessionId, query, signal),
      fileHistory: (path, signal) => ctx.remote.scmPanel.fileHistory(sessionId, path, signal),
      reviewComments: (commit, signal) => ctx.remote.scmPanel.reviewComments(sessionId, commit, signal),
      addReviewComment: (commit, body, anchor, signal) => ctx.remote.scmPanel.addReviewComment(sessionId, commit, body, anchor, signal),
      deleteReviewComment: (commit, id, signal) => ctx.remote.scmPanel.deleteReviewComment(sessionId, commit, id, signal),
      publishReview: (commit, signal) => ctx.remote.scmPanel.publishReview(sessionId, commit, signal),
      workspaces: signal => ctx.remote.scmPanel.workspaces(sessionId, signal),
      switchWorkspace: (path, signal) => ctx.remote.scmPanel.switchWorkspace(sessionId, path, signal),
      act: (action, signal) => ctx.remote.scmPanel.act(sessionId, action, signal),
    }),
  }, ScmView))
}
