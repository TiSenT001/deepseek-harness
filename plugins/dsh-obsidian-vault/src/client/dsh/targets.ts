/**
 * Pure target derivation for the "add to conversation" chooser: which Session
 * counts as the current conversation, which Sessions are legitimate targets,
 * how they sort and search, and which Workspace backs a new conversation.
 * @module dsh-obsidian-vault/client/dsh/targets
 */
import type {
  SessionListStateLike,
  SessionSummaryLike,
  WorkspaceListStateLike,
  WorkspaceViewLike,
} from './types.ts'

/** One selectable conversation in the target chooser. */
export interface ConversationTarget {
  readonly sessionId: string
  readonly title: string
  /** Owning Workspace when the Session belongs to one. */
  readonly workspaceId?: string
  /** Owning Workspace name, or the Session directory basename outside a Workspace. */
  readonly workspaceName?: string
  readonly updatedAt: number
  /** True for the currently visible conversation, which the chooser pins first. */
  readonly current: boolean
}

/** One Workspace a new conversation can open in. */
export interface ConversationWorkspace {
  readonly id: string
  readonly name: string
}

/** Everything the target chooser renders, recomputed when the DSH lists change. */
export interface ConversationLinkSnapshot {
  readonly available: boolean
  readonly currentId?: string
  readonly targets: readonly ConversationTarget[]
  /** Workspace the "new conversation" action uses by default; absent when none exists. */
  readonly newWorkspace?: ConversationWorkspace
}

/**
 * Basename of one path with either separator; trailing separators are ignored.
 * @param path - path or directory.
 * @returns the final segment, or an empty string when there is none.
 */
function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/u, '')
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return index === -1 ? trimmed : trimmed.slice(index + 1)
}

/**
 * Human-facing name of one Workspace: its title, then its folder basename.
 * @param workspace - Workspace row.
 * @returns the display name, falling back to the opaque id.
 */
export function workspaceNameOf(workspace: WorkspaceViewLike): string {
  const title = workspace.title?.trim() ?? ''
  if (title !== '') return title
  const path = workspace.path?.trim() ?? ''
  const name = path === '' ? '' : baseName(path)
  return name !== '' ? name : workspace.workspaceId
}

/**
 * Resolve the currently visible regular conversation. A subagent or side
 * Session shown in the main view maps to its nearest regular ancestor, since
 * those conversations are not valid insertion targets.
 * @param list - Session list snapshot.
 * @returns the current Session id, or undefined when no regular Session is visible.
 */
export function currentConversationId(list: SessionListStateLike | undefined): string | undefined {
  if (list === undefined) return undefined
  const rows = Object.values(list.byId).filter((row): row is SessionSummaryLike => row !== undefined)
  let row = rows.find(candidate => (candidate.retainedBy?.mainView ?? 0) > 0)
  const seen = new Set<string>()
  while (row !== undefined && (row.origin === 'subagent' || row.origin === 'side')
    && row.parentId !== undefined && !seen.has(row.id)) {
    seen.add(row.id)
    row = list.byId[row.parentId]
  }
  if (row !== undefined && (row.origin === 'subagent' || row.origin === 'side')) return undefined
  return row?.id
}

/**
 * Build the ordered target rows: the current conversation first, then the
 * most recently updated. Archived, subagent, side, and provisional blank
 * Sessions are excluded; the current regular conversation stays selectable
 * even when the Host list has not yet caught up with it.
 * @param list - Session list snapshot.
 * @param workspaces - Workspace list snapshot.
 * @returns the selectable targets.
 */
export function buildConversationTargets(
  list: SessionListStateLike | undefined,
  workspaces: WorkspaceListStateLike | undefined,
): readonly ConversationTarget[] {
  if (list === undefined) return []
  const archived = new Set(workspaces?.archivedSessionIds ?? [])
  const items = workspaces?.items ?? []
  const current = currentConversationId(list)
  const targets: ConversationTarget[] = []
  const seen = new Set<string>()
  const add = (id: string): void => {
    if (seen.has(id)) return
    const row = list.byId[id]
    if (row === undefined) return
    if (row.origin === 'subagent' || row.origin === 'side') return
    if (row.blank === true) return
    if (archived.has(id)) return
    const workspace = items.find(item => item.sessionIds?.includes(id) === true)
    const cwdName = row.cwd === undefined || row.cwd.trim() === '' ? undefined : baseName(row.cwd.trim())
    const workspaceName = workspace === undefined ? cwdName : workspaceNameOf(workspace)
    targets.push({
      sessionId: id,
      title: row.displayTitle?.trim() || row.title?.trim() || id,
      ...(workspace === undefined ? {} : { workspaceId: workspace.workspaceId }),
      ...(workspaceName === undefined || workspaceName === '' ? {} : { workspaceName }),
      updatedAt: typeof row.updatedAt === 'number' ? row.updatedAt : 0,
      current: id === current,
    })
    seen.add(id)
  }
  for (const id of list.ids) add(id)
  if (current !== undefined) add(current)
  return targets.sort((left, right) => {
    if (left.current !== right.current) return left.current ? -1 : 1
    if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt
    return left.sessionId.localeCompare(right.sessionId)
  })
}

/** Fold one search value: full width and lower case, without diacritics. */
function normalizeSearch(value: string): string {
  return value.normalize('NFKC').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

/**
 * Filter targets by a space-separated query. Every term must match the title,
 * Workspace name, or Session id, ignoring case, width, and diacritics.
 * @param targets - ordered targets.
 * @param query - raw search text.
 * @returns the matching targets in their original order.
 */
export function filterConversationTargets(
  targets: readonly ConversationTarget[],
  query: string,
): readonly ConversationTarget[] {
  const terms = normalizeSearch(query).trim().split(/\s+/u).filter(term => term.length > 0)
  if (terms.length === 0) return targets
  return targets.filter((target) => {
    const haystack = normalizeSearch(`${target.title} ${target.workspaceName ?? ''} ${target.sessionId}`)
    return terms.every(term => haystack.includes(term))
  })
}

/** Most recently active Workspace: newest member Session, else the record timestamp. */
function mostRecentWorkspace(
  items: readonly WorkspaceViewLike[],
  list: SessionListStateLike | undefined,
): WorkspaceViewLike | undefined {
  let best: WorkspaceViewLike | undefined
  let bestTime = Number.NEGATIVE_INFINITY
  for (const workspace of items) {
    let latest = Number.NEGATIVE_INFINITY
    for (const id of workspace.sessionIds ?? []) {
      const row = list?.byId[id]
      if (row !== undefined && typeof row.updatedAt === 'number') latest = Math.max(latest, row.updatedAt)
    }
    if (latest === Number.NEGATIVE_INFINITY) {
      const stamp = workspace.updatedAt ?? workspace.createdAt
      const parsed = stamp === undefined ? Number.NaN : Date.parse(stamp)
      if (!Number.isNaN(parsed)) latest = parsed
    }
    if (best === undefined || latest > bestTime) {
      best = workspace
      bestTime = latest
    }
  }
  return best
}

/**
 * Pick the Workspace a new conversation opens in: the current conversation's
 * Workspace when it has one, otherwise the most recently active Workspace.
 * @param list - Session list snapshot.
 * @param workspaces - Workspace list snapshot.
 * @param currentId - current regular conversation id.
 * @returns the Workspace, or undefined when none exists.
 */
export function defaultNewConversationWorkspace(
  list: SessionListStateLike | undefined,
  workspaces: WorkspaceListStateLike | undefined,
  currentId: string | undefined,
): ConversationWorkspace | undefined {
  const items = workspaces?.items ?? []
  if (items.length === 0) return undefined
  const current = currentId === undefined
    ? undefined
    : items.find(item => item.sessionIds?.includes(currentId) === true)
  const chosen = current ?? mostRecentWorkspace(items, list)
  return chosen === undefined ? undefined : { id: chosen.workspaceId, name: workspaceNameOf(chosen) }
}

/**
 * Assemble the complete chooser snapshot from the DSH service state.
 * @param available - whether the conversation, Sessions, and Workspace services resolved.
 * @param list - Session list snapshot.
 * @param workspaces - Workspace list snapshot.
 * @returns the immutable chooser snapshot.
 */
export function buildConversationLinkSnapshot(
  available: boolean,
  list: SessionListStateLike | undefined,
  workspaces: WorkspaceListStateLike | undefined,
): ConversationLinkSnapshot {
  if (!available) return { available: false, targets: [] }
  const currentId = currentConversationId(list)
  const newWorkspace = defaultNewConversationWorkspace(list, workspaces, currentId)
  return {
    available: true,
    ...(currentId === undefined ? {} : { currentId }),
    targets: buildConversationTargets(list, workspaces),
    ...(newWorkspace === undefined ? {} : { newWorkspace }),
  }
}
