/**
 * Browser entry of the version-control panel: its Remote and the
 * Conversation View that draws the checkout, the commit graph, and its writes.
 */

import type { Context } from '@deepseek-ai/cordis'
import remote from '@deepseek-ai/dsh-scm/remote'
import { mountScm } from './mount.ts'

export { inject } from './mount.ts'
export type { ScmViewInjected } from './ScmView.tsx'

/**
 * Mount the panel Remote and its view.
 * @param ctx - browser plugin context.
 * @returns the disposer that withdraws both contributions.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  return await mountScm(ctx, remote)
}
