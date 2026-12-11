/** The version-control view: branch lanes on horizontal or vertical timelines, commit detail, and writes. */

import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  ScmAction, ScmBlame, ScmBranchPr, ScmChange, ScmCommentAnchor, ScmCommit, ScmCommitDetail, ScmComparison,
  ScmConflict, ScmFileDiff, ScmGithubRepo, ScmGithubStatus, ScmIncoming, ScmMergePreview, ScmOperation, ScmPublishResult,
  ScmReviewComment, ScmShelf, ScmSnapshot, ScmSnapshotResult, ScmTag, ScmWorkspaceList,
} from '@deepseek-ai/dsh-scm/types'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  IconArchiveOutlineRegular, IconBranchOutlineRegular, IconChecklistOutlineRegular, IconChevronDownOutlineRegular,
  IconClockOutlineRegular, IconCompareSplitOutlineRegular,
  IconCopyOutlineRegular, IconEditOutlineRegular, IconPanelLeftOutlineRegular,
  IconRefreshOutlineRegular, IconSearchOutlineRegular, IconTrashOutlineRegular,
  IconUserOutlineRegular, IconWorkspaceTreeOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  IconScmCherry, IconScmDiffNext, IconScmDiffPrev, IconScmFetch, IconScmFilter, IconScmGithub, IconScmHome, IconScmMaximize, IconScmMerge,
  IconScmPr, IconScmPull, IconScmPush, IconScmRebase, IconScmTag, IconScmTimelineColumn, IconScmTimelineRow,
  IconScmZoomIn, IconScmZoomOut,
} from './icons.tsx'
import { authorColor, blameGroups, branchPaneOverlays, graphGeometry, laneAtViewportCenter, laneChipLabel, laneTipChip, laneTipChipX, layoutTimeline } from './layout.ts'
import type { TimelineLane } from './layout.ts'
import { BranchExplorer } from './BranchExplorer.tsx'
import type { BranchExplorerLane } from './BranchExplorer.tsx'
import { HorizontalGraphDateAxis, HorizontalGraphLabels, VerticalGraphDateAxis, VerticalGraphHeader } from './GraphChrome.tsx'
import { DiffView, lineId } from './DiffView.tsx'
import type { ScmPanelKey } from './locales.ts'

/** Callbacks the view receives from its registration. */
export interface ScmViewInjected {
  /** Read the checkout of the Session's current directory. */
  load: (signal: AbortSignal) => Promise<RemoteResult<ScmSnapshotResult>>
  /** Read one commit. */
  loadCommit: (id: string, signal: AbortSignal) => Promise<RemoteResult<ScmCommitDetail>>
  /** Preview merging a branch or changeset without touching the checkout. */
  preview: (source: string, signal: AbortSignal) => Promise<RemoteResult<ScmMergePreview>>
  /** Preview merging a branch or changeset into another branch without switching either one. */
  previewInto: (source: string, target: string, signal: AbortSignal) => Promise<RemoteResult<ScmMergePreview>>
  /** Read one pending change's patch. */
  fileDiff: (path: string, staged: boolean, untracked: boolean, signal: AbortSignal) => Promise<RemoteResult<ScmFileDiff>>
  /** Read what a pull would bring in. */
  incoming: (signal: AbortSignal) => Promise<RemoteResult<ScmIncoming>>
  /** Read one incoming file's patch. */
  incomingDiff: (path: string, signal: AbortSignal) => Promise<RemoteResult<ScmFileDiff>>
  /** Compare two revisions. */
  compare: (base: string, head: string, mode: 'merge-base' | 'direct', signal: AbortSignal) => Promise<RemoteResult<ScmComparison>>
  /** Read one file inside a comparison. */
  compareFile: (
    base: string,
    head: string,
    mode: 'merge-base' | 'direct',
    path: string,
    signal: AbortSignal,
  ) => Promise<RemoteResult<ScmFileDiff>>
  /** List the repository's labels. */
  tags: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmTag[]>>
  /** Attribute every line of one file. */
  blame: (path: string, revision: string, signal: AbortSignal) => Promise<RemoteResult<ScmBlame>>
  /** List the repository's shelves. */
  shelves: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmShelf[]>>
  /** Store the current changes as a shelf; `keep` leaves them in the working tree. */
  shelve: (name: string, keep: boolean, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  /** Apply one shelf. */
  unshelve: (name: string, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  /** Delete one shelf. */
  removeShelf: (name: string, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  /** Look up the change requests of the checkout's branches. */
  pullRequests: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmBranchPr[]>>
  /** Read the GitHub CLI's sign-in state. */
  githubStatus: (signal: AbortSignal) => Promise<RemoteResult<ScmGithubStatus>>
  /** Sign the GitHub CLI in with a pasted personal access token. */
  githubLogin: (token: string, signal: AbortSignal) => Promise<RemoteResult<ScmGithubStatus>>
  /** List the repositories the signed-in GitHub user can see. */
  githubRepos: (signal: AbortSignal) => Promise<RemoteResult<readonly ScmGithubRepo[]>>
  /** Clone one GitHub repository next to the Session's directory; resolves to the new clone's path. */
  cloneRepo: (url: string, signal: AbortSignal) => Promise<RemoteResult<string>>
  /** Search every commit message in the repository. */
  searchCommits: (query: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmCommit[]>>
  /** List the commits that changed one path. */
  fileHistory: (path: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmCommit[]>>
  /** Read one commit's review comments. */
  reviewComments: (commit: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmReviewComment[]>>
  /** Append a review comment, optionally anchored to a diff line. */
  addReviewComment: (
    commit: string,
    body: string,
    anchor: ScmCommentAnchor | null,
    signal: AbortSignal,
  ) => Promise<RemoteResult<readonly ScmReviewComment[]>>
  /** Remove a review comment. */
  deleteReviewComment: (commit: string, id: string, signal: AbortSignal) => Promise<RemoteResult<readonly ScmReviewComment[]>>
  /** Publish line comments as a code-host review. */
  publishReview: (commit: string, signal: AbortSignal) => Promise<RemoteResult<ScmPublishResult>>
  /** List the places this Session can work in. */
  workspaces: (signal: AbortSignal) => Promise<RemoteResult<ScmWorkspaceList>>
  /** Move this Session to another directory. */
  switchWorkspace: (path: string, signal: AbortSignal) => Promise<RemoteResult<string>>
  /** Perform one write. */
  act: (action: ScmAction, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
}

type ScmViewProps = PropsRuntime<'conversation.view'> & PropsLocale<'scmPanel'> & InjectFace<ScmViewInjected>

const ZOOM_STEPS = [0.6, 0.8, 1, 1.3, 1.6] as const
const PAD_X = 24
const PAD_Y = 16
const MAX_LOCAL = 10
const MAX_REMOTE = 6

const ROOT: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  minHeight: 0,
  color: 'var(--dsw-alias-label-primary)',
  background: 'var(--dsw-alias-bg-base)',
}

const TOOLBAR: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 12px',
  borderBottom: '1px solid var(--dsw-alias-border-l1)',
  flexWrap: 'wrap',
}

const BUTTON: CSSProperties = {
  appearance: 'none',
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-primary)',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  lineHeight: '18px',
  cursor: 'pointer',
}

const SMALL: CSSProperties = { ...BUTTON, padding: '1px 6px', fontSize: 11, lineHeight: '16px' }
const TAB_BUTTON: CSSProperties = { ...BUTTON, padding: '3px 8px', fontSize: 11 }
const TAB_ACTIVE: CSSProperties = { ...TAB_BUTTON, borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' }
const SELECT: CSSProperties = {
  padding: '2px 4px',
  fontSize: 11,
  borderRadius: 6,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-primary)',
  maxWidth: 120,
}
const MUTED: CSSProperties = { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 }

/** One conflicted path inside the merge preview bar. */
const CONFLICT_CHIP: CSSProperties = {
  maxWidth: 168,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  padding: '1px 6px',
  borderRadius: 4,
  fontSize: 11,
  color: 'var(--dsw-alias-state-warn-primary)',
  background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent)',
  border: '1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent)',
}
const TITLE: CSSProperties = { fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dsw-alias-label-secondary)' }

/** Icon-and-label toolbar action; the single button face of the panel. */
const ACTION: CSSProperties = {
  ...BUTTON,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '3px 9px',
}

/** Square icon-only toolbar action. */
const ICON_ACTION: CSSProperties = { ...ACTION, padding: '3px 6px' }

/** Current-branch chip opening the switch menu. */
const BRANCH_CHIP: CSSProperties = {
  ...ACTION,
  fontWeight: 600,
  maxWidth: 220,
}

/** Ahead/behind count pinned on a sync action. */
const COUNT_BADGE: CSSProperties = {
  fontSize: 10,
  lineHeight: '14px',
  padding: '0 4px',
  borderRadius: 7,
  background: 'var(--dsw-alias-bg-layer-2)',
  color: 'var(--dsw-alias-label-secondary)',
}

/** Hairline between two toolbar groups. */
const DIVIDER: CSSProperties = { width: 1, alignSelf: 'stretch', background: 'var(--dsw-alias-border-l1)', margin: '0 2px' }

/** Kind chip leading a conflict row, naming the Plastic item kind the path falls under. */
const CONFLICT_KIND: CSSProperties = { ...COUNT_BADGE, flexShrink: 0, fontWeight: 600 }

/** Filter field with a leading icon. */
const FILTER_WRAP: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '0 6px',
  borderRadius: 6,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-secondary)',
}

const FILTER_INPUT: CSSProperties = {
  width: 130,
  padding: '2px 0',
  fontSize: 11,
  border: 'none',
  outline: 'none',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
}

const DETAIL: CSSProperties = {
  width: 340,
  minWidth: 240,
  borderLeft: '1px solid var(--dsw-alias-border-l1)',
  overflow: 'auto',
  padding: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}

/** Locale keys of the Host's operation codes. */
const CODE_KEYS: Readonly<Record<string, ScmPanelKey>> = {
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

/** One plotted lane shared by the explorer, graph, and fixed labels. */
type Lane = BranchExplorerLane

/** The latest ref operation highlighted independently of commit topology. */
type GraphOperation =
  | { readonly kind: 'createBranch'; readonly name: string; readonly from: string | null }
  | { readonly kind: 'pull' | 'push'; readonly local: string; readonly upstream: string }
  | { readonly kind: 'merge'; readonly commit: string; readonly source: string }

/** One point in the commit graph's SVG coordinate system. */
interface GraphPoint {
  readonly x: number
  readonly y: number
}

/**
 * Draw a ref-operation line with visible clearance around both endpoints.
 * @param from - operation source.
 * @param to - operation destination.
 * @param startGap - preferred source clearance in pixels.
 * @param endGap - preferred arrow-tip clearance in pixels.
 * @returns a straight SVG path, or null when both points coincide.
 */
function operationPath(from: GraphPoint, to: GraphPoint, startGap: number, endGap: number): string | null {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return null
  const start = Math.min(startGap, length / 3)
  const end = Math.min(endGap, length / 3)
  return `M ${from.x + dx / length * start} ${from.y + dy / length * start} L ${to.x - dx / length * end} ${to.y - dy / length * end}`
}

/**
 * Render the panel of one Session's checkout.
 * @param props - registration props of the Conversation View.
 * @returns the panel.
 */
export function ScmView({
  load, loadCommit, preview, previewInto, fileDiff, incoming, incomingDiff, compare, compareFile, tags, blame, shelves, shelve, unshelve,
  removeShelf, pullRequests, githubStatus, githubLogin, githubRepos, cloneRepo, searchCommits, fileHistory, reviewComments,
  addReviewComment, deleteReviewComment, publishReview, workspaces, switchWorkspace, act, t,
}: ScmViewProps): ReactNode {
  const [snapshot, setSnapshot] = useState<ScmSnapshotResult | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<ScmCommitDetail | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  // Conflicts come from the checkout itself, so reopening the panel still offers the resolve actions.
  const conflicts: readonly ScmConflict[] = snapshot !== null && snapshot.ok ? snapshot.conflicts : []
  const [confirm, setConfirm] = useState<{
    text: string
    warn?: boolean
    detail?: string
    /** Files the pending action would touch, shown as chips instead of one comma-joined line. */
    files?: readonly string[]
    /** True when the action only moves refs, so uncommitted work cannot block it. */
    keepsWorktree?: boolean
    run: () => void
    /** Second choice of a three-way prompt (Plastic-style shelve-or-switch); null renders one action. */
    secondary?: { label: string; run: () => void } | null
    /** Label of the primary action; defaults to the generic confirm label. */
    actionLabel?: string | null
  } | null>(null)
  const [filter, setFilter] = useState('')
  const [draft, setDraft] = useState<{ name: string; from: string | null; label: string } | null>(null)
  const [mergeDraft, setMergeDraft] = useState<{ source: string; label: string; target: string } | null>(null)
  const [syncDraft, setSyncDraft] = useState<{ kind: 'pull' | 'push'; target: string } | null>(null)
  const [switcher, setSwitcher] = useState<ScmWorkspaceList | null>(null)
  const [branchMenuOpen, setBranchMenuOpen] = useState(false)
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false)
  const [tabMenuOpen, setTabMenuOpen] = useState(false)
  const [syncMenuOpen, setSyncMenuOpen] = useState<'pull' | 'push' | null>(null)
  const [tab, setTab] = useState<'pending' | 'incoming' | 'compare' | 'tags' | 'blame' | 'changesets' | 'shelves' | 'commit' | 'prs' | 'github'>('pending')
  const [incomingData, setIncomingData] = useState<ScmIncoming | null>(null)
  const [incomingPath, setIncomingPath] = useState<string | null>(null)
  const [incomingFileDiff, setIncomingFileDiff] = useState<ScmFileDiff | null>(null)
  const [compareBase, setCompareBase] = useState('HEAD')
  const [compareHead, setCompareHead] = useState('HEAD')
  const [compareMode, setCompareMode] = useState<'merge-base' | 'direct'>('merge-base')
  const [comparison, setComparison] = useState<ScmComparison | null>(null)
  const [comparePath, setComparePath] = useState<string | null>(null)
  const [compareFileDiff, setCompareFileDiff] = useState<ScmFileDiff | null>(null)
  const [tagsData, setTagsData] = useState<readonly ScmTag[] | null>(null)
  const [tagDraft, setTagDraft] = useState<{ target: string; label: string; name: string } | null>(null)
  const [blameData, setBlameData] = useState<ScmBlame | null>(null)
  /** Failure of the last blame request; null while one is loading or after success. */
  const [blameError, setBlameError] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState<{ from: string; name: string } | null>(null)
  const [changesetFilter, setChangesetFilter] = useState('')
  const [shelvesData, setShelvesData] = useState<readonly ScmShelf[] | null>(null)
  const [shelfName, setShelfName] = useState('')
  const [detailMax, setDetailMax] = useState(false)
  const [patchOpen, setPatchOpen] = useState(() => readBool('dsh.scm.section.patch', true))
  const [orientation, setOrientation] = useState<'horizontal' | 'vertical'>(() => readOrientation('dsh.scm.orientation'))
  const [detailOpen, setDetailOpen] = useState(() => readBool('dsh.scm.detailOpen', true))
  const [detailWidth, setDetailWidth] = useState(() => Math.min(680, Math.max(240, readNumber('dsh.scm.detailWidth', 340, 800))))
  const [laneScope, setLaneScope] = useState<'all' | 'local' | 'remote'>(() => readScope('dsh.scm.laneScope'))
  const graphRef = useRef<HTMLDivElement>(null)
  const verticalHeaderContentRef = useRef<HTMLDivElement>(null)
  const verticalDateContentRef = useRef<HTMLDivElement>(null)
  const horizontalDateContentRef = useRef<HTMLDivElement>(null)
  const horizontalLaneContentRef = useRef<HTMLDivElement>(null)
  const rowObserver = useRef<ResizeObserver | null>(null)
  /** Measured width of the branch/commit row; 0 until the row mounts. */
  const [rowWidth, setRowWidth] = useState(0)
  const detailRef = useRef<HTMLDivElement>(null)
  const detailToolbarRef = useRef<HTMLDivElement>(null)
  const pendingChangeDirection = useRef<1 | -1 | null>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number; captured: boolean } | null>(null)
  const [lanesOpen, setLanesOpen] = useState(() => readBool('dsh.scm.lanesOpen', true))
  const [menu, setMenu] = useState<{ x: number; y: number; kind: 'branch' | 'commit'; key: string } | null>(null)
  const [prs, setPrs] = useState<readonly ScmBranchPr[]>([])
  const [comments, setComments] = useState<readonly ScmReviewComment[]>([])
  const [zoomIndex, setZoomIndex] = useState(() => readNumber('dsh.scm.zoom', 2, ZOOM_STEPS.length))
  const [deepResults, setDeepResults] = useState<readonly ScmCommit[] | null>(null)
  const [deepLabel, setDeepLabel] = useState<string | null>(null)
  const [diff, setDiff] = useState<ScmFileDiff | null>(null)
  const [diffPath, setDiffPath] = useState<string | null>(null)
  const [pendingMessage, setPendingMessage] = useState('')
  const [laneKey, setLaneKey] = useState<string | null>(null)
  /** Lane at the graph viewport center; separate from the explicitly selected branch. */
  const [viewportLaneKey, setViewportLaneKey] = useState<string | null>(null)
  /** Commit whose branch-head chip is shown; labels stay off the graph until hovered. */
  const [hoverHead, setHoverHead] = useState<string | null>(null)
  /** Hide merge commits so merge-heavy histories stay readable. */
  const [hideMerges, setHideMerges] = useState(() => readBool('dsh.scm.hideMerges', false))
  const [recent, setRecent] = useState<string | null>(null)
  const [graphOperation, setGraphOperation] = useState<GraphOperation | null>(null)
  const [customPath, setCustomPath] = useState('')
  const [githubData, setGithubData] = useState<{ status: ScmGithubStatus; repos: readonly ScmGithubRepo[] } | null>(null)
  const [githubAuth, setGithubAuth] = useState<ScmGithubStatus | null>(null)
  const [token, setToken] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [showSignIn, setShowSignIn] = useState(false)
  const alive = useRef(true)
  const graphArrowId = useId()

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const reload = useCallback(async (signal?: AbortSignal) => {
    const controller = new AbortController()
    const result = await load(signal ?? controller.signal)
    if (!alive.current) return
    if (result.ok) {
      setSnapshot(result.value)
      return
    }
    // A transient failure (lock contention during a poll) keeps the last good snapshot.
    setSnapshot(previous => previous !== null && previous.ok
      ? previous
      : { ok: false, code: 'git-failed', message: result.error.message })
  }, [load])

  useEffect(() => {
    const controller = new AbortController()
    void reload(controller.signal)
    const tick = (): void => {
      if (document.hidden) return
      void reload(controller.signal)
    }
    const timer = window.setInterval(tick, 15_000)
    const onWake = (): void =>{  tick() }
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('focus', onWake)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('focus', onWake)
    }
  }, [reload])

  useEffect(() => {
    if (selected === null) {
      setDetail(null)
      return
    }
    const controller = new AbortController()
    void loadCommit(selected, controller.signal).then((result) => {
      if (!alive.current) return
      setDetail(result.ok ? result.value : null)
    })
    return () =>{  controller.abort() }
  }, [selected, loadCommit])

  useEffect(() => {
    if (notice === null) return
    const timer = window.setTimeout(() =>{  setNotice(null) }, 6000)
    return () =>{  window.clearTimeout(timer) }
  }, [notice])

  useEffect(() => {
    if (recent === null) return
    const timer = window.setTimeout(() =>{  setRecent(null) }, 10_000)
    return () =>{  window.clearTimeout(timer) }
  }, [recent])

  /** Align one rendered hunk at the patch viewport's top, wrapping around at both ends. */
  const scrollDetailToChange = (direction: 1 | -1): void => {
    const root = detailRef.current
    const toolbar = detailToolbarRef.current
    if (root === null || toolbar === null) return
    const hunks = [...root.querySelectorAll('[data-hunk]')]
    const patch = hunks[0]?.parentElement
    if (patch == null) return
    const edge = patch.getBoundingClientRect().top
    const target = direction === 1
      ? hunks.find(element => element.getBoundingClientRect().top > edge + 4)
      : [...hunks].reverse().find(element => element.getBoundingClientRect().top < edge - 4)
    const fallback = direction === 1 ? hunks[0] : hunks[hunks.length - 1]
    const chosenHunk = target ?? fallback
    if (chosenHunk === undefined) return
    chosenHunk.scrollIntoView({ block: 'start', behavior: 'instant' })
    root.scrollTo({
      top: root.scrollTop + chosenHunk.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom - 8,
      behavior: 'instant',
    })
  }

  useEffect(() => {
    const direction = pendingChangeDirection.current
    if (direction === null) return
    pendingChangeDirection.current = null
    if (tab === 'commit' && detail !== null && patchOpen) scrollDetailToChange(direction)
  }, [detail, patchOpen, tab])

  // The changesets list follows the graph selection: reveal the matching row.
  useEffect(() => {
    if (tab !== 'changesets' || selected === null) return
    const row = detailRef.current?.querySelector<HTMLElement>(`[data-changeset="${selected}"]`)
    row?.scrollIntoView({ block: 'nearest' })
  }, [tab, selected, changesetFilter])

  const run = useCallback(async (label: string, action: ScmAction): Promise<ScmOperation | null> => {
    setConfirm(null)
    setBusy(label)
    const controller = new AbortController()
    try {
      const result = await act(action, controller.signal)
      if (!alive.current) return null
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return null
      }
      const operation = result.value
      const key = CODE_KEYS[operation.code]
      // Failures name the stderr reason; only successes fall back to a canned line.
      const text = operation.ok
        ? (key === undefined ? operation.message : t(key))
        : (operation.message.length > 0 ? operation.message : t(key ?? 'notice.failed'))
      const output = operation.output.trim()
      const mergeCommit = action.kind === 'mergeInto'
        ? (/^[0-9a-f]{40,64}$/i.test(output) ? output : null)
        : action.kind === 'merge' ? operation.head ?? null : null
      const highlightsHead = action.kind === 'commitPending' || action.kind === 'commitAll' || action.kind === 'cherryPick'
        || action.kind === 'dropCommit' || action.kind === 'rebase' || action.kind === 'continueOperation' || mergeCommit !== null
      const head = mergeCommit ?? operation.head ?? null
      setNotice({ ok: operation.ok, text: operation.ok && highlightsHead && head !== null ? `${text} · ${head.slice(0, 7)}` : text })
      if (operation.ok) {
        setGraphOperation(null)
        if (highlightsHead && head !== null) setRecent(head)
        else setRecent(null)
        if (action.kind === 'createBranch') {
          setGraphOperation({ kind: 'createBranch', name: action.name, from: action.from ?? operation.head ?? null })
        } else if ((action.kind === 'pull' || action.kind === 'push') && snapshot !== null && snapshot.ok && snapshot.repo.branch !== null) {
          const local = snapshot.repo.branch
          const upstream = action.kind === 'pull'
            ? action.source ?? snapshot.repo.upstream
            : action.target ?? snapshot.repo.upstream ?? `origin/${local}`
          if (upstream !== null) setGraphOperation({ kind: action.kind, local, upstream })
        } else if ((action.kind === 'merge' || action.kind === 'mergeInto') && mergeCommit !== null) {
          const source = snapshot !== null && snapshot.ok
            ? snapshot.branches.find(branch => branch.name === action.source)?.head ?? action.source
            : action.source
          setGraphOperation({ kind: 'merge', commit: mergeCommit, source })
        }
      }
      await reload()
      return operation
    } finally {
      if (alive.current) setBusy(null)
    }
  }, [act, reload, snapshot, t])

  useEffect(() => {
    if (graphOperation === null) return
    const timer = window.setTimeout(() =>{  setGraphOperation(null) }, 30_000)
    return () =>{  window.clearTimeout(timer) }
  }, [graphOperation])

  useEffect(() => {
    if (tab !== 'incoming' || incomingData !== null) return
    const controller = new AbortController()
    void incoming(controller.signal).then((result) => {
      if (alive.current && result.ok) setIncomingData(result.value)
    })
    return () =>{  controller.abort() }
  }, [tab, incomingData, incoming])

  // A fetch changes what a pull would bring in; drop the cached incoming view
  // whenever a reload publishes a new snapshot.
  useEffect(() => {
    setIncomingData(null)
  }, [snapshot])

  useEffect(() => {
    if (tab !== 'tags' || tagsData !== null) return
    const controller = new AbortController()
    void tags(controller.signal).then((result) => {
      if (alive.current && result.ok) setTagsData(result.value)
    })
    return () =>{  controller.abort() }
  }, [tab, tagsData, tags])

  useEffect(() => {
    if (tab !== 'shelves' || shelvesData !== null) return
    const controller = new AbortController()
    void shelves(controller.signal).then((result) => {
      if (alive.current && result.ok) setShelvesData(result.value)
    })
    return () =>{  controller.abort() }
  }, [tab, shelvesData, shelves])

  const data = snapshot !== null && snapshot.ok ? snapshot : null
  const changes = data?.changes ?? []
  const recentBranch = graphOperation?.kind === 'createBranch' ? graphOperation.name : null

  useEffect(() => {
    setGraphOperation(null)
  }, [data?.repo.root])

  const lanes = useMemo<readonly Lane[]>(() => {
    if (data === null) return []
    const built = buildLanes(data, recentBranch)
    const scoped = laneScope === 'all'
      ? built
      : built.filter(lane => laneScope === 'remote' ? lane.branch?.remote === true : lane.branch?.remote !== true)
    const query = filter.trim().toLowerCase()
    const visible = query.length === 0 ? scoped : scoped.filter(lane => lane.label.toLowerCase().includes(query))
    return [
      ...visible.filter(lane => lane.branch?.remote !== true),
      ...visible.filter(lane => lane.branch?.remote === true),
    ]
  }, [data, recentBranch, laneScope, filter])
  /** Branch labels per head commit: tips carry the hover chip and a fuller tooltip. */
  const headsByCommit = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const lane of lanes) {
      const labels = map.get(lane.head)
      if (labels === undefined) map.set(lane.head, [lane.label])
      else labels.push(lane.label)
    }
    return map
  }, [lanes])
  /** Heads of the checked-out branch, drawn with the brand ring. */
  const currentHeads = useMemo(
    () => new Set(lanes.filter(lane => lane.current).map(lane => lane.head)),
    [lanes],
  )

  /**
   * Track the branch/commit row width. A callback ref keeps the observer attached
   * across the loading and loaded renders instead of firing once before the row exists.
   */
  const measureRow = useCallback((node: HTMLDivElement | null) => {
    rowObserver.current?.disconnect()
    rowObserver.current = null
    if (node === null) return
    setRowWidth(node.getBoundingClientRect().width)
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width !== undefined) setRowWidth(width)
    })
    observer.observe(node)
    rowObserver.current = observer
  }, [])

  /** The branch pane floats over the graph instead of taking a column of a narrow row. */
  const floatingBranches = branchPaneOverlays(rowWidth)
  /** Narrow rows start with the floating pane closed so it never hides the graph unasked. */
  const [narrowBranchesOpen, setNarrowBranchesOpen] = useState(false)
  const branchesVisible = lanesOpen && (!floatingBranches || narrowBranchesOpen)

  const timeline = useMemo(() => {
    if (data === null) return null
    return layoutTimeline(
      data.commits,
      lanes.map((lane): TimelineLane => ({ key: lane.key, head: lane.head })),
      { hideMerges },
    )
  }, [data, lanes, hideMerges])

  /** Column of the hovered merge commit, used to light up the branches it pulled in. */
  const hoveredMergeX = useMemo(() => {
    if (hoverHead === null) return null
    const node = timeline?.nodes.find(entry => entry.commit.id === hoverHead)
    return node !== undefined && node.commit.parents.length > 1 ? node.x : null
  }, [hoverHead, timeline])

  const authors = useMemo(() => (data === null ? [] : collectAuthors(data)), [data])

  const refOptions = useMemo(() => {
    const options = new Set<string>(['HEAD'])
    for (const branch of data?.branches ?? []) options.add(branch.name)
    if (selected !== null) options.add(selected)
    return [...options]
  }, [data, selected])

  const repoRoot = data === null ? null : data.repo.root
  useEffect(() => {
    if (repoRoot === null) return
    const controller = new AbortController()
    void pullRequests(controller.signal).then((result) => {
      if (alive.current && result.ok) setPrs(result.value)
    })
    return () =>{  controller.abort() }
  }, [repoRoot, pullRequests])

  // The GitHub tab loads lazily on first visit; leaving and re-entering reuses the cache.
  useEffect(() => {
    if (tab !== 'github' || githubData !== null) return
    const controller = new AbortController()
    void (async () => {
      const [status, repos] = await Promise.all([githubStatus(controller.signal), githubRepos(controller.signal)])
      if (!alive.current) return
      if (status.ok && repos.ok) setGithubData({ status: status.value, repos: repos.value })
      else setNotice({ ok: false, text: status.ok ? (repos.ok ? '' : repos.error.message) : status.error.message })
    })()
    return () =>{  controller.abort() }
  }, [tab, githubData, githubStatus, githubRepos])

  // The toolbar entry shows the sign-in state before the GitHub tab is first opened.
  useEffect(() => {
    const controller = new AbortController()
    void githubStatus(controller.signal).then((result) => {
      if (alive.current && result.ok) setGithubAuth(result.value)
    })
    return () =>{  controller.abort() }
  }, [githubStatus])

  const signIn = async (): Promise<void> => {
    const candidate = token.trim()
    if (candidate.length === 0) return
    setSigningIn(true)
    try {
      const result = await githubLogin(candidate, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({
          ok: false,
          text: result.error.code === 'scm/invalid-token' ? t('github.invalidToken') : result.error.message,
        })
        return
      }
      setGithubAuth(result.value)
      setToken('')
      setGithubData(null)
      setNotice({ ok: true, text: t('github.signedIn', { login: result.value.accounts[0]?.login ?? 'GitHub' }) })
      setShowSignIn(false)
    } finally {
      if (alive.current) setSigningIn(false)
    }
  }

  /** Sign-in form; the signed-in card reopens it to switch accounts. */
  const renderSignInCard = (): ReactNode => (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      padding: '10px 12px',
      border: '1px solid var(--dsw-alias-border-l1)',
      borderRadius: 8,
      background: 'var(--dsw-alias-bg-layer-1)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
        <IconScmGithub size={14} />
        {t('github.signIn')}
      </div>
      <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.5 }}>
        {t('github.signInHint')}
      </span>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="password"
          value={token}
          autoComplete="off"
          placeholder={t('github.token')}
          aria-label={t('github.token')}
          onChange={(event) =>{  setToken(event.target.value) }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && token.trim().length > 0) void signIn()
          }}
          style={{
            flex: 1,
            minWidth: 0,
            padding: '4px 8px',
            fontSize: 12,
            borderRadius: 6,
            border: '1px solid var(--dsw-alias-border-l1)',
            background: 'var(--dsw-alias-bg-base)',
            color: 'var(--dsw-alias-label-primary)',
          }}
        />
        <button
          type="button"
          style={{ ...SMALL, padding: '3px 10px', borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' }}
          disabled={signingIn || token.trim().length === 0}
          onClick={() => { void signIn() }}
        >
          {signingIn ? t('loading') : t('github.login')}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <a
          href="https://github.com/settings/tokens/new?scopes=repo,read:org&description=DeepSeek%20Harness"
          target="_blank"
          rel="noreferrer"
          style={{ fontSize: 11, color: 'var(--dsw-alias-brand-primary)', textDecoration: 'none' }}
        >
          {t('github.createToken')}
        </a>
        <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-secondary)' }}>{t('github.terminalFallback')}</span>
      </div>
    </div>
  )

  const cloneAndSwitch = (repo: ScmGithubRepo): void => {
    setConfirm({
      text: t('github.cloneConfirm', { name: repo.name }),
      run: () => {
        void (async () => {
          setBusy('clone')
          try {
            const cloned = await cloneRepo(repo.url, new AbortController().signal)
            if (!alive.current) return
            if (!cloned.ok) {
              setNotice({ ok: false, text: cloned.error.message })
              return
            }
            const switched = await switchWorkspace(cloned.value, new AbortController().signal)
            if (!alive.current) return
            if (switched.ok) {
              setNotice({ ok: true, text: t('github.cloned', { path: cloned.value }) })
              setGithubData(null)
              void reload()
            } else {
              setNotice({ ok: false, text: switched.error.message })
            }
          } finally {
            if (alive.current) setBusy(null)
          }
        })()
      },
    })
  }

  useEffect(() => {
    if (selected === null) {
      setComments([])
      return
    }
    const controller = new AbortController()
    void reviewComments(selected, controller.signal).then((result) => {
      if (alive.current && result.ok) setComments(result.value)
    })
    return () =>{  controller.abort() }
  }, [selected, reviewComments])

  useEffect(() => { writePref('dsh.scm.zoom', String(zoomIndex)) }, [zoomIndex])
  useEffect(() => { writePref('dsh.scm.lanesOpen', String(lanesOpen)) }, [lanesOpen])
  useEffect(() => { writePref('dsh.scm.orientation', orientation) }, [orientation])
  useEffect(() => { writePref('dsh.scm.detailOpen', String(detailOpen)) }, [detailOpen])
  useEffect(() => { writePref('dsh.scm.detailWidth', String(detailWidth)) }, [detailWidth])
  useEffect(() => { writePref('dsh.scm.laneScope', laneScope) }, [laneScope])

  useEffect(() => {
    const element = graphRef.current
    if (element === null) return
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      setViewportLaneKey(null)
      setZoomIndex((index) => {
        const next = event.deltaY < 0 ? index + 1 : index - 1
        return Math.min(Math.max(next, 0), ZOOM_STEPS.length - 1)
      })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () =>{  element.removeEventListener('wheel', onWheel) }
  }, [])

  const laneOfRow = (row: number): Lane | undefined => lanes[row]
  const selectedRow = timeline?.nodes.find(node => node.commit.id === selected)?.x ?? null

  if (snapshot === null) {
    return <div style={{ ...ROOT, padding: 24, ...MUTED }}>{t('empty.loading')}</div>
  }

  if (!snapshot.ok) {
    return (
      <div style={{ ...ROOT, padding: 24, gap: 8 }}>
        <div style={{ fontSize: 13 }}>{t('empty.notCheckout')}</div>
        <div style={MUTED}>{snapshot.message}</div>
      </div>
    )
  }

  const repo = snapshot.repo
  const workspaceHead = repo.head
  const current = repo.branch ?? ''
  const remoteBranches = snapshot.branches.filter(branch => branch.remote)
  const dirty = snapshot.status.staged + snapshot.status.modified + snapshot.status.untracked + snapshot.status.conflicts > 0
  const incomingIds = new Set(snapshot.incoming)

  const switchTo = async (path: string): Promise<void> => {
    setConfirm(null)
    setSyncDraft(null)
    setSyncMenuOpen(null)
    setBusy('switch')
    try {
      const result = await switchWorkspace(path, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return
      }
      setSwitcher(null)
      // Every cached view names objects of the previous checkout; drop them all.
      setIncomingData(null)
      setTagsData(null)
      setShelvesData(null)
      setComparison(null)
      setComparePath(null)
      setCompareFileDiff(null)
      setBlameData(null)
      setBlameError(null)
      setSelected(null)
      setDetail(null)
      setDiff(null)
      setDiffPath(null)
      setDeepResults(null)
      setDeepLabel(null)
      setLaneKey(null)
      setViewportLaneKey(null)
      setComments([])
      setTab('pending')
      setNotice({ ok: true, text: t('workspace.switched') })
      await reload()
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const openWorkspaces = async (): Promise<void> => {
    if (switcher !== null) {
      setSwitcher(null)
      return
    }
    const result = await workspaces(new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setSwitcher(result.value)
    else setNotice({ ok: false, text: result.error.message })
  }

  const openIncomingDiff = async (path: string): Promise<void> => {
    setIncomingPath(path)
    const result = await incomingDiff(path, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setIncomingFileDiff(result.value)
    else setNotice({ ok: false, text: result.error.message })
  }

  const loadComparison = async (base: string, head: string, mode: 'merge-base' | 'direct'): Promise<void> => {
    // Stale results of the previous pair must not show while the new pair loads.
    setComparison(null)
    setComparePath(null)
    setCompareFileDiff(null)
    const result = await compare(base, head, mode, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) {
      setComparison(result.value)
    } else {
      setNotice({ ok: false, text: result.error.message })
    }
  }

  const openCompare = async (base: string, head: string): Promise<void> => {
    setTab('compare')
    setCompareBase(base)
    setCompareHead(head)
    await loadComparison(base, head, compareMode)
  }

  const openCompareFile = async (path: string): Promise<void> => {
    setComparePath(path)
    const result = await compareFile(compareBase, compareHead, compareMode, path, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setCompareFileDiff(result.value)
    else setNotice({ ok: false, text: result.error.message })
  }

  const openBlame = async (path: string, revision: string): Promise<void> => {
    setTab('blame')
    setBlameData(null)
    setBlameError(null)
    const result = await blame(path, revision, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setBlameData(result.value)
    else {
      setNotice({ ok: false, text: result.error.message })
      setBlameError(result.error.message)
    }
  }

  /** Step the blame one commit back: re-attribute the file at the commit's first parent. */
  const openBlameParent = async (path: string, commit: string): Promise<void> => {
    setBusy('blame')
    try {
      const result = await loadCommit(commit, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return
      }
      const parent = result.value.parents[0]
      if (parent === undefined) {
        setNotice({ ok: false, text: t('blame.noParent') })
        return
      }
      await openBlame(path, parent)
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const runSearch = async (): Promise<void> => {
    const query = changesetFilter.trim()
    if (query.length === 0) return
    const result = await searchCommits(query, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) {
      setDeepResults(result.value)
      setDeepLabel(query)
    } else {
      setNotice({ ok: false, text: result.error.message })
    }
  }

  const showFileHistory = async (path: string): Promise<void> => {
    const result = await fileHistory(path, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) {
      setDeepResults(result.value)
      setDeepLabel(path)
      setTab('changesets')
    } else {
      setNotice({ ok: false, text: result.error.message })
    }
  }

  const addComment = async (body: string, anchor: ScmCommentAnchor | null): Promise<void> => {
    if (selected === null) return
    const result = await addReviewComment(selected, body, anchor, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) {
      setComments(result.value)
      setNotice({ ok: true, text: t('code.comment-added') })
    } else {
      setNotice({ ok: false, text: result.error.message })
    }
  }

  const removeComment = async (id: string): Promise<void> => {
    if (selected === null) return
    const result = await deleteReviewComment(selected, id, new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setComments(result.value)
    else setNotice({ ok: false, text: result.error.message })
  }

  const publish = async (commit: string): Promise<void> => {
    setBusy('publish')
    try {
      const result = await publishReview(commit, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return
      }
      const value = result.value
      setNotice({ ok: value.ok, text: value.message })
      if (value.ok && value.url !== null) window.open(value.url, '_blank', 'noopener,noreferrer')
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  /** Shelve everything, then switch when shelving kept no remainder. */
  const shelveAndSwitch = async (branch: string): Promise<void> => {
    const auto = `wip-${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}-${Math.floor(Date.now() / 1000)}`
    setBusy('shelve')
    try {
      const result = await shelve(auto, false, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok || !result.value.ok) {
        setNotice({ ok: false, text: result.ok ? operationNotice(result.value) : result.error.message })
        return
      }
      setNotice({ ok: true, text: operationNotice(result.value) })
      setShelvesData(null)
    } finally {
      if (alive.current) setBusy(null)
    }
    void run('checkout', { kind: 'checkout', branch })
  }

  /**
   * Switch to a branch the Plastic way: a clean tree switches directly; a dirty
   * tree first chooses between shelving and switching anyway.
   */
  const requestBranchCheckout = (name: string): void => {
    if (name === current) return
    if (!dirty) {
      void run('checkout', { kind: 'checkout', branch: name })
      return
    }
    setConfirm({
      text: t('confirm.dirtySwitch', { branch: name }),
      warn: true,
      actionLabel: t('action.shelveSwitch'),
      run: () => { void shelveAndSwitch(name) },
      secondary: {
        label: t('action.switchAnyway'),
        run: () => { void run('checkout', { kind: 'checkout', branch: name }) },
      },
    })
  }

  /** Remote-tracking choices for one explicit sync, with the configured default first. */
  const syncTargets = (kind: 'pull' | 'push'): readonly string[] => {
    const fallback = repo.upstream ?? (kind === 'push' && current.length > 0 ? `origin/${current}` : null)
    return [...new Set([
      ...(fallback === null ? [] : [fallback]),
      ...remoteBranches.map(branch => branch.name),
    ])]
  }

  /** Open the explicit source/destination picker without changing upstream configuration. */
  const openSyncDraft = (kind: 'pull' | 'push', preferred?: string): void => {
    const options = syncTargets(kind)
    const target = preferred ?? options[0]
    if (target === undefined) {
      setNotice({ ok: false, text: t('sync.noRemoteBranches') })
      return
    }
    setConfirm(null)
    setSyncMenuOpen(null)
    setSyncDraft({ kind, target })
  }

  /** Branch operations shared by explorer rows, fixed labels, and branch-head nodes. */
  const laneActionItems = (lane: Lane, omitted?: ReadonlySet<string>): readonly MenuEntry[] => {
    const branch = lane.branch
    if (branch === null) return []
    const items: MenuEntry[] = []
    if (branch.remote) {
      items.push({ id: 'track', label: t('branches.track'), icon: <IconScmHome size={16} /> })
      items.push({ id: 'pullFrom', label: t('branches.pullFrom'), disabled: current.length === 0, icon: <IconScmPull size={16} /> })
      items.push({ id: 'pushTo', label: t('branches.pushTo'), disabled: current.length === 0, icon: <IconScmPush size={16} /> })
      items.push({ type: 'separator', id: 'remote-sync' })
      items.push({ id: 'merge', label: t('toolbar.merge'), disabled: current.length === 0, icon: <IconScmMerge size={16} /> })
      items.push({ id: 'rebase', label: t('branches.rebase'), disabled: current.length === 0, icon: <IconScmRebase size={16} /> })
      items.push({ id: 'branchFrom', label: t('branches.branchFrom'), icon: <IconBranchOutlineRegular size={16} /> })
      items.push({ id: 'tagAtTip', label: t('menu.tagAtTip'), icon: <IconScmTag size={16} /> })
      items.push({ id: 'compare', label: t('branches.compare'), icon: <IconCompareSplitOutlineRegular size={16} /> })
      items.push({ type: 'separator', id: 'remote-sep' })
      items.push({ id: 'deleteRemote', label: t('branches.deleteRemote'), danger: true, icon: <IconTrashOutlineRegular size={16} /> })
    } else {
      if (!branch.current) {
        items.push({ id: 'checkout', label: t('toolbar.checkout'), icon: <IconScmHome size={16} /> })
        items.push({ id: 'merge', label: t('toolbar.merge'), icon: <IconScmMerge size={16} /> })
        items.push({ id: 'mergeInto', label: t('branches.mergeInto'), icon: <IconScmMerge size={16} /> })
        items.push({ id: 'rebase', label: t('branches.rebase'), icon: <IconScmRebase size={16} /> })
      }
      items.push({ id: 'pushBranch', label: t('menu.pushBranch'), icon: <IconScmPush size={16} /> })
      items.push({ type: 'separator', id: 'branch-write' })
      items.push({ id: 'branchFrom', label: t('branches.branchFrom'), icon: <IconBranchOutlineRegular size={16} /> })
      items.push({ id: 'tagAtTip', label: t('menu.tagAtTip'), icon: <IconScmTag size={16} /> })
      if (!branch.current) items.push({ id: 'rename', label: t('branches.rename'), icon: <IconEditOutlineRegular size={16} /> })
      items.push({ id: 'compare', label: t('branches.compare'), icon: <IconCompareSplitOutlineRegular size={16} /> })
      if (prs.some(item => item.branch === lane.label)) {
        items.push({ id: 'openPr', label: t('branches.openPr'), icon: <IconScmPr size={16} /> })
      }
      if (!branch.current) {
        items.push({ type: 'separator', id: 'branch-sep' })
        items.push({ id: 'delete', label: t('toolbar.delete'), danger: true, icon: <IconTrashOutlineRegular size={16} /> })
      }
    }
    return items
      .filter(item => !('label' in item) || omitted?.has(item.id) !== true)
      .map(item => ({ ...item, id: `branch-action:${lane.key}:${item.id}` }))
  }

  const menuItems = (): readonly MenuEntry[] => {
    if (menu === null) return []
    if (menu.kind === 'branch') {
      const lane = lanes.find(item => item.key === menu.key)
      return lane === undefined ? [] : laneActionItems(lane)
    }
    const commit = snapshot.commits.find(item => item.id === menu.key)
    if (commit === undefined) return []
    const headLanes = lanes.filter(lane => lane.head === commit.id)
    const items: MenuEntry[] = [
      { id: 'detail', label: t('menu.detail'), icon: <IconClockOutlineRegular size={16} /> },
      { id: 'checkoutHere', label: t('menu.checkoutHere'), icon: <IconScmHome size={16} /> },
      { type: 'separator', id: 'commit-diff' },
      { id: 'diffPrevious', label: t('menu.diffPrevious'), icon: <IconCompareSplitOutlineRegular size={16} /> },
      { id: 'compareHere', label: t('detail.compareHere'), icon: <IconCompareSplitOutlineRegular size={16} /> },
      { type: 'separator', id: 'commit-write' },
      { id: 'mergeHere', label: t('detail.mergeHere'), icon: <IconScmMerge size={16} /> },
      {
        id: 'mergeCommitInto',
        label: t('detail.mergeInto'),
        disabled: snapshot.branches.every(branch => branch.remote || branch.current),
        icon: <IconScmMerge size={16} />,
      },
      { id: 'branchAt', label: t('detail.branchHere'), icon: <IconBranchOutlineRegular size={16} /> },
      { id: 'tagAt', label: t('tags.create'), icon: <IconScmTag size={16} /> },
      { id: 'cherryPick', label: t('detail.cherryPick'), icon: <IconScmCherry size={16} /> },
      {
        id: 'dropCommit',
        label: t('menu.dropCommit'),
        danger: true,
        icon: <IconTrashOutlineRegular size={16} />,
      },
      { type: 'separator', id: 'commit-sep' },
      { id: 'copySha', label: t('menu.copySha'), icon: <IconCopyOutlineRegular size={16} /> },
    ]
    const branchDuplicates = new Set(['compareHere', 'mergeHere', 'branchAt', 'tagAt'])
    const commitItems = items.filter(item => headLanes.length === 0 || !('label' in item) || !branchDuplicates.has(item.id))
    const sharedHeadActions = ['merge', 'branchFrom', 'tagAtTip', 'compare']
    const emittedHeadActions = new Set<string>()
    for (const lane of headLanes) {
      const actions = laneActionItems(lane, emittedHeadActions)
      for (const action of sharedHeadActions) {
        if (actions.some(item => item.id === `branch-action:${lane.key}:${action}`)) emittedHeadActions.add(action)
      }
      if (actions.length === 0) continue
      commitItems.push(
        { type: 'separator', id: `branch-head:${lane.key}` },
        { type: 'label', id: `branch-head-label:${lane.key}`, text: lane.label },
        ...actions,
      )
    }
    return commitItems
  }

  /** Dispatch one operation from any visual representation of a branch. */
  const chooseLaneAction = (lane: Lane, id: string): void => {
    const name = lane.label
    switch (id) {
      case 'checkout':
        requestBranchCheckout(name)
        break
      case 'merge':
        void beginMerge(name)
        break
      case 'mergeInto':
        void beginMergeInto(name)
        break
      case 'rebase':
        setConfirm({ text: t('confirm.rebase', { branch: current, onto: name }), run: () => { void run('rebase', { kind: 'rebase', onto: name }) } })
        break
      case 'pushBranch':
        setConfirm({ text: t('confirm.pushBranch', { branch: name }), run: () => { void run('push', { kind: 'pushBranch', branch: name }) } })
        break
      case 'pullFrom':
        openSyncDraft('pull', name)
        break
      case 'pushTo':
        openSyncDraft('push', name)
        break
      case 'rename':
        setRenameDraft({ from: name, name })
        break
      case 'branchFrom':
        setDraft({ name: '', from: lane.head, label: name })
        break
      case 'tagAtTip':
        setTagDraft({ target: lane.head, label: name, name: '' })
        break
      case 'compare':
        void openCompare(name, 'HEAD')
        break
      case 'openPr': {
        const pr = prs.find(item => item.branch === name)
        if (pr !== undefined) window.open(pr.url, '_blank', 'noopener,noreferrer')
        break
      }
      case 'delete':
        setConfirm({ text: t('confirm.delete', { branch: name }), run: () => { void run('delete', { kind: 'deleteBranch', name }) } })
        break
      case 'track':
        setConfirm({ text: t('confirm.track', { remote: name }), run: () => { void run('track', { kind: 'trackRemote', remote: name }) } })
        break
      case 'deleteRemote':
        setConfirm({ text: t('confirm.deleteRemote', { remote: name }), run: () => { void run('deleteRemote', { kind: 'deleteRemoteBranch', remote: name }) } })
        break
    }
  }

  const chooseMenu = (id: string): void => {
    const target = menu
    setMenu(null)
    if (target === null) return
    if (id.startsWith('branch-action:')) {
      const lane = lanes.find(item => id.startsWith(`branch-action:${item.key}:`))
      if (lane !== undefined) chooseLaneAction(lane, id.slice(`branch-action:${lane.key}:`.length))
      return
    }
    if (target.kind === 'branch') return
    const commit = snapshot.commits.find(item => item.id === target.key)
    if (commit === undefined) return
    switch (id) {
      case 'detail':
        setSelected(commit.id)
        setTab('commit')
        setDetailOpen(true)
        break
      case 'diffPrevious': {
        const parent = commit.parents[0]
        if (parent === undefined) {
          setNotice({ ok: false, text: t('preview.noParent') })
          break
        }
        void openCompare(parent, commit.id)
        break
      }
      case 'compareHere':
        void openCompare(commit.id, 'HEAD')
        break
      case 'checkoutHere':
        setConfirm({
          text: t('confirm.checkoutCommit', { commit: commit.short }),
          warn: dirty,
          run: () => { void run('checkoutCommit', { kind: 'checkoutCommit', commit: commit.id }) },
        })
        break
      case 'mergeHere':
        void beginMerge(commit.id)
        break
      case 'mergeCommitInto': {
        const target = snapshot.branches.find(branch => !branch.remote && !branch.current)
        if (target !== undefined) setMergeDraft({ source: commit.id, label: commit.short, target: target.name })
        break
      }
      case 'branchAt':
        setDraft({ name: '', from: commit.id, label: commit.short })
        break
      case 'dropCommit':
        setConfirm({
          text: t('confirm.dropCommit', { commit: commit.short, subject: commit.subject }),
          warn: true,
          run: () => { void run('dropCommit', { kind: 'dropCommit', commit: commit.id }) },
        })
        break
      case 'tagAt':
        setTagDraft({ target: commit.id, label: commit.short, name: '' })
        break
      case 'cherryPick':
        setConfirm({
          text: t('confirm.cherryPick', { commit: commit.short }),
          run: () => { void run('cherryPick', { kind: 'cherryPick', commit: commit.id }) },
        })
        break
      case 'copySha':
        void navigator.clipboard.writeText(commit.id)
        break
    }
  }

  const createLabel = async (): Promise<void> => {    if (tagDraft === null) return
    const name = tagDraft.name.trim()
    if (name.length === 0) {
      setNotice({ ok: false, text: t('code.invalid-tag') })
      return
    }
    const draft = tagDraft
    setTagDraft(null)
    const operation = await run('tag', { kind: 'createTag', name, target: draft.target })
    if (operation?.ok === true) setTagsData(null)
  }

  const deleteLabel = async (name: string): Promise<void> => {
    const operation = await run('deleteTag', { kind: 'deleteTag', name })
    if (operation?.ok === true) setTagsData(null)
  }

  /** Notice text of one finished operation: failures name the stderr reason. */
  const operationNotice = (operation: ScmOperation): string => {
    const key = CODE_KEYS[operation.code]
    return operation.ok
      ? (key === undefined ? operation.message : t(key))
      : (operation.message.length > 0 ? operation.message : t(key ?? 'notice.failed'))
  }

  const shelveNow = async (keep: boolean): Promise<void> => {
    const name = shelfName.trim()
    if (name.length === 0) {
      setNotice({ ok: false, text: t('code.invalid-shelf') })
      return
    }
    setBusy('shelve')
    try {
      const result = await shelve(name, keep, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return
      }
      const operation = result.value
      setNotice({ ok: operation.ok, text: operationNotice(operation) })
      if (operation.ok) {
        setShelfName('')
        setShelvesData(null)
        await reload()
      }
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const applyShelfNow = async (name: string): Promise<void> => {
    setBusy('unshelve')
    try {
      const result = await unshelve(name, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return
      }
      const operation = result.value
      setNotice({ ok: operation.ok, text: operationNotice(operation) })
      setShelvesData(null)
      await reload()
    } finally {
      if (alive.current) setBusy(null)
    }
  }

  const removeShelfNow = async (name: string): Promise<void> => {
    const result = await removeShelf(name, new AbortController().signal)
    if (!alive.current) return
    if (!result.ok) {
      setNotice({ ok: false, text: result.error.message })
      return
    }
    const operation = result.value
    setNotice({ ok: operation.ok, text: operationNotice(operation) })
    setShelvesData(null)
  }

  const rename = async (): Promise<void> => {
    if (renameDraft === null) return
    const to = renameDraft.name.trim()
    if (to.length === 0) {
      setNotice({ ok: false, text: t('code.invalid-branch') })
      return
    }
    const from = renameDraft.from
    setRenameDraft(null)
    await run('rename', { kind: 'renameBranch', from, to })
  }

  const openDiff = async (change: ScmChange): Promise<void> => {
    setDiffPath(change.path)
    const staged = change.unstaged ? false : change.staged
    const result = await fileDiff(change.path, staged, change.status === 'untracked', new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setDiff(result.value)
    else setNotice({ ok: false, text: result.error.message })
  }

  const toggleStage = (change: ScmChange): void => {
    if (change.staged) void run('unstage', { kind: 'unstage', paths: [change.path] })
    else void run('stage', { kind: 'stage', paths: [change.path] })
  }

  const checkin = async (): Promise<void> => {
    const message = pendingMessage.trim()
    const operation = await run('checkin', { kind: 'commitPending', message })
    if (operation?.ok !== true) return
    setPendingMessage('')
    setDiff(null)
    setDiffPath(null)
    setTab('commit')
    setSelected(operation.head ?? null)
  }

  const beginMerge = async (source: string): Promise<void> => {
    setBusy('preview')
    try {
      const result = await preview(source, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return
      }
      const value = result.value
      if (!value.supported) {
        setConfirm({
          text: t('preview.unsupported', { source, target: current }),
          warn: true,
          run: () => { void run('merge', { kind: 'merge', source }) },
        })
        return
      }
      const conflicted = value.conflicts
      const text = conflicted.length > 0
        ? t('preview.conflicts', { source, target: current, count: conflicted.length })
        : t('preview.clean', { source, target: current, count: value.commits })
      setConfirm({
        text,
        warn: conflicted.length > 0,
        files: conflicted,
        run: () => { void run('merge', { kind: 'merge', source }) },
      })
    } finally {
      if (alive.current) setBusy(null)
    }
  }
  /**
   * Merge a branch or changeset into another local branch without switching.
   * @param target - local branch that receives the merge.
   * @param source - revision to merge; defaults to the checked-out branch.
   */
  const beginMergeInto = async (target: string, source = current): Promise<void> => {
    if (source.length === 0 || current === target) return
    setBusy('preview')
    try {
      const result = await previewInto(source, target, new AbortController().signal)
      if (!alive.current) return
      if (!result.ok) {
        setNotice({ ok: false, text: result.error.message })
        return
      }
      const value = result.value
      if (!value.supported) {
        setConfirm({
          text: t('preview.unsupported', { source, target }),
          warn: true,
          keepsWorktree: true,
          run: () => { void run('mergeInto', { kind: 'mergeInto', source, target }) },
        })
        return
      }
      const conflicted = value.conflicts
      setConfirm({
        text: conflicted.length > 0
          ? t('preview.conflicts', { source, target, count: conflicted.length })
          : t('preview.clean', { source, target, count: value.commits }),
        warn: conflicted.length > 0,
        files: conflicted,
        keepsWorktree: true,
        run: () => { void run('mergeInto', { kind: 'mergeInto', source, target }) },
      })
    } finally {
      if (alive.current) setBusy(null)
    }
  }
  /** Ask before pulling from the configured upstream or one explicit remote-tracking branch. */
  const confirmPull = (source?: string): void => {
    const upstream = source ?? repo.upstream
    setSyncDraft(null)
    setSyncMenuOpen(null)
    if (upstream === null) {
      openSyncDraft('pull')
      return
    }
    setConfirm({
      text: source !== undefined
        ? t('confirm.pullSelected', { upstream, branch: current })
        : repo.behind > 0
          ? t('confirm.pull', { upstream, count: repo.behind })
          : t('confirm.pullCurrent', { upstream }),
      run: () => { void run('pull', source === undefined ? { kind: 'pull' } : { kind: 'pull', source: upstream }) },
    })
  }

  /** Ask before pushing committed history to the configured upstream or one explicit destination. */
  const confirmPush = (target?: string): void => {
    const upstream = target ?? repo.upstream ?? `origin/${current}`
    setSyncDraft(null)
    setSyncMenuOpen(null)
    setConfirm({
      text: target !== undefined
        ? t('confirm.pushTarget', { upstream, branch: current })
        : repo.upstream === null
          ? t('confirm.pushNew', { branch: current, upstream })
          : repo.ahead > 0
            ? t('confirm.push', { upstream, count: repo.ahead })
            : t('confirm.pushCurrent', { upstream }),
      detail: t('confirm.pushCommittedOnly'),
      keepsWorktree: true,
      run: () => { void run('push', target === undefined ? { kind: 'push' } : { kind: 'push', target: upstream }) },
    })
  }

  const zoom = ZOOM_STEPS[zoomIndex] ?? 1
  const vertical = orientation === 'vertical'
  // Vertical lanes are columns wide enough to carry a branch header chip; the
  // left margin carries the date axis, and the top band carries the lane chips.
  const { rowH, colW, laneW, padX, padTop, width, height, laneX, laneY, timeX, timeY } = graphGeometry({
    vertical,
    zoom,
    lanes: timeline?.lanes ?? lanes.length,
    columns: timeline?.columns ?? 0,
  })
  const laneAnchor = (lane: Lane, index: number, head = lane.head): GraphPoint | null => {
    const tip = timeline?.nodes.find(node => node.commit.id === head)
    if (tip === undefined) return null
    return vertical ? { x: laneX(index), y: timeY(tip.x) } : { x: timeX(tip.x), y: laneY(index) }
  }
  const branchLink = (() => {
    const operation = graphOperation
    if (operation?.kind !== 'createBranch') return null
    const baseId = operation.from
    if (baseId === null) return null
    const laneIndex = lanes.findIndex(lane => !lane.remote && lane.label === operation.name)
    const lane = lanes[laneIndex]
    const base = timeline?.nodes.find(node => node.commit.id === baseId)
    if (lane === undefined || base === undefined) return null
    const anchor = laneAnchor(lane, laneIndex, baseId)
    if (anchor === null) return null
    const from = vertical ? { x: laneX(base.y), y: timeY(base.x) } : { x: timeX(base.x), y: laneY(base.y) }
    const to = vertical ? anchor : { x: anchor.x + 10, y: anchor.y }
    const d = operationPath(from, to, 8, 10)
    if (d === null) return null
    const chip = laneTipChip(operation.name, baseId)
    return {
      d,
      anchor,
      chipX: vertical ? anchor.x - (laneW - 10) / 2 : anchor.x + 10,
      chipWidth: vertical ? laneW - 10 : chip.width,
      chipText: vertical ? laneChipLabel(operation.name, laneW) : chip.text,
      title: t('graph.createdBranch', { branch: operation.name, commit: baseId.slice(0, 7) }),
    }
  })()
  const syncLinks = lanes.flatMap((lane, localIndex) => {
    if (lane.remote) return []
    const recent = (graphOperation?.kind === 'pull' || graphOperation?.kind === 'push')
      && graphOperation.local === lane.label ? graphOperation : null
    const upstream = recent?.upstream ?? lane.branch?.upstream
    if (upstream === null || upstream === undefined || (!lane.current && recent === null)) return []
    const remoteIndex = lanes.findIndex(candidate => candidate.remote && candidate.label === upstream)
    const remote = lanes[remoteIndex]
    if (remote === undefined) return []
    const localPoint = laneAnchor(lane, localIndex)
    const remotePoint = laneAnchor(remote, remoteIndex)
    if (localPoint === null || remotePoint === null) return []
    const kinds: ('pull' | 'push')[] = []
    if (lane.behind > 0 || recent?.kind === 'pull') kinds.push('pull')
    if (lane.ahead > 0 || recent?.kind === 'push') kinds.push('push')
    return kinds.flatMap((kind) => {
      const source = kind === 'pull' ? remotePoint : localPoint
      const target = kind === 'pull' ? localPoint : remotePoint
      const dx = target.x - source.x
      const dy = target.y - source.y
      const length = Math.hypot(dx, dy)
      if (length === 0) return []
      const offset = kinds.length === 1 ? 0 : kind === 'pull' ? 4 : -4
      const ox = -dy / length * offset
      const oy = dx / length * offset
      const from = { x: source.x + ox, y: source.y + oy }
      const to = { x: target.x + ox, y: target.y + oy }
      const d = operationPath(from, to, 10, 10)
      return d === null ? [] : [{ kind, local: lane.label, upstream, d, active: recent?.kind === kind }]
    })
  })
  const localCount = lanes.filter(lane => lane.branch?.remote !== true).length
  const selectedLaneIndex = lanes.findIndex(lane => lane.key === laneKey)

  /**
   * Center the graph on one commit, for picks made outside the graph.
   * @param id - commit object name.
   */
  const revealCommit = (id: string): void => {
    const node = timeline?.nodes.find(item => item.commit.id === id)
    const element = graphRef.current
    if (node === undefined || element === null) return
    element.scrollTo({
      left: Math.max(0, (vertical ? laneX(node.y) : timeX(node.x)) - element.clientWidth / 2),
      top: Math.max(0, (vertical ? timeY(node.x) : laneY(node.y)) - element.clientHeight / 2),
      behavior: 'smooth',
    })
  }

  /** Select one branch, reveal its head, and dismiss a floating explorer. */
  const selectLane = (lane: Lane): void => {
    setLaneKey(lane.key)
    setSelected(lane.head)
    revealCommit(lane.head)
    if (floatingBranches) setNarrowBranchesOpen(false)
  }

  /**
   * Select a commit from the graph: highlight its branch in the tree and keep
   * the changesets list open so both views stay linked.
   * @param id - commit object name.
   * @param laneIndex - lane row the node sits on.
   */
  const selectInGraph = (id: string, laneIndex: number): void => {
    setSelected(id)
    const lane = lanes[laneIndex]
    if (lane !== undefined) setLaneKey(lane.key)
    if (tab !== 'changesets') setTab('commit')
  }

  /** Update the patch disclosure and its stored preference from one user gesture. */
  const updatePatchOpen = (open: boolean): void => {
    writePref('dsh.scm.section.patch', String(open))
    setPatchOpen(open)
  }

  /** Expand a collapsed commit patch before navigating to its hunks. */
  const scrollToChange = (direction: 1 | -1): void => {
    if (tab === 'commit' && detail !== null && !patchOpen) {
      pendingChangeDirection.current = direction
      updatePatchOpen(true)
      return
    }
    scrollDetailToChange(direction)
  }

  /** Branch-chip menu: every local branch plus the two creation entries. */
  const branchMenuItems: MenuEntry[] = [
    ...lanes
      .filter(lane => lane.branch !== null && ! lane.branch.remote)
      .map(lane => ({
        id: `branch:${lane.label}`,
        label: lane.label,
        disabled: lane.branch?.current === true,
        icon: <IconBranchOutlineRegular size={16} />,
      })),
    { type: 'separator', id: 'branch-menu-sep' },
    { id: 'newBranch', label: t('toolbar.newBranch'), icon: <IconBranchOutlineRegular size={16} /> },
    { id: 'workspaces', label: t('workspace.switch'), icon: <IconWorkspaceTreeOutlineRegular size={16} /> },
  ]

  const chooseBranchMenu = (id: string): void => {
    setBranchMenuOpen(false)
    if (id === 'newBranch') {
      setDraft({ name: '', from: null, label: t('prompt.head') })
      return
    }
    if (id === 'workspaces') {
      void openWorkspaces()
      return
    }
    if (id.startsWith('branch:')) requestBranchCheckout(id.slice('branch:'.length))
  }

  /** Detail-tab menu: one labelled row per tab. */
  const TAB_ICONS: Record<string, ReactNode> = {
    pending: <IconChecklistOutlineRegular size={16} />,
    incoming: <IconScmPull size={16} />,
    compare: <IconCompareSplitOutlineRegular size={16} />,
    tags: <IconScmTag size={16} />,
    prs: <IconScmPr size={16} />,
    shelves: <IconArchiveOutlineRegular size={16} />,
    changesets: <IconClockOutlineRegular size={16} />,
    blame: <IconUserOutlineRegular size={16} />,
    commit: <IconClockOutlineRegular size={16} />,
    github: <IconScmGithub size={16} />,
  }
  const tabMenuItems: MenuEntry[] = (['pending', 'incoming', 'compare', 'tags', 'prs', 'shelves', 'changesets', 'blame', 'commit', 'github'] as const)
    .map(key => ({ id: key, label: t(`tab.${key}`), icon: TAB_ICONS[key] }))

  /** The change-jump buttons only exist while a patch with hunks is on screen. */
  const changeDiffOpen =
    (tab === 'pending' && diff !== null && !diff.untracked)
    || (tab === 'incoming' && incomingFileDiff !== null)
    || (tab === 'compare' && compareFileDiff !== null)
    || (tab === 'commit' && detail !== null && /^@@/m.test(detail.patch))

  return (
    <div
      style={{
        ...ROOT,
        boxSizing: 'border-box',
        paddingBottom: 'calc(var(--dsh-composer-height, 152px) + 8px)',
        overflow: 'hidden',
      }}
      data-conversation-composer-overlay=""
    >
      {menu !== null && (
        <Menu
          open
          contextual
          portal
          anchor={null}
          anchorPoint={{ x: menu.x, y: menu.y }}
          items={menuItems()}
          onSelect={chooseMenu}
          onClose={() =>{  setMenu(null) }}
        />
      )}
      <div style={TOOLBAR}>
        {/* Plastic hub: the current branch opens the switch menu. */}
        <Menu
          open={branchMenuOpen}
          portal
          anchor={(
            <button
              type="button"
              style={BRANCH_CHIP}
              title={t('branches.title')}
              aria-label={t('branches.title')}
              disabled={busy !== null}
              onClick={() =>{  setBranchMenuOpen(value => !value) }}
            >
              <IconBranchOutlineRegular size={14} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {repo.detached ? t('repo.detached') : current}
              </span>
              <IconChevronDownOutlineRegular size={12} />
            </button>
          )}
          items={branchMenuItems}
          selectedId={repo.detached ? undefined : `branch:${current}`}
          onSelect={chooseBranchMenu}
          onClose={() =>{  setBranchMenuOpen(false) }}
          minWidthFromAnchor
        />
        <strong style={{ fontSize: 12, ...MUTED, fontWeight: 500 }}>{repo.name}</strong>
        {(() => {
          const pr = prs.find(item => item.branch === current)
          if (pr === undefined) return null
          return (
            <a
              href={pr.url}
              target="_blank"
              rel="noreferrer"
              title={t('prs.badgeTitle', {
                number: pr.number,
                state: pr.state,
                review: pr.review,
                checks: pr.checks,
                draft: pr.draft ? t('prs.draftSuffix') : '',
              })}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 11,
                color: pr.checks === 'failure' ? 'var(--dsw-alias-state-error-primary)'
                  : pr.checks === 'success' ? 'var(--dsw-alias-state-success-primary)'
                    : 'var(--dsw-alias-brand-primary)',
                textDecoration: 'none',
                padding: '0 5px',
                border: '1px solid var(--dsw-alias-border-l1)',
                borderRadius: 8,
              }}
            >
              <IconScmPr size={12} />
              #{pr.number} {checksMark(pr.checks)}
              {pr.review === 'changes-requested' ? ' !' : pr.review === 'approved' ? ' ✓' : ''}
            </a>
          )
        })()}
        <span style={{ flex: 1 }} />
        <span style={{ display: 'inline-flex' }}>
          <button
            type="button"
            style={{ ...ACTION, borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
            title={t('toolbar.pull')}
            disabled={busy !== null || repo.detached}
            onClick={() =>{  confirmPull() }}
          >
            <IconScmPull size={14} />
            {t('toolbar.pull')}
            {repo.behind > 0 && <span style={COUNT_BADGE}>{repo.behind}↓</span>}
          </button>
          <Menu
            open={syncMenuOpen === 'pull'}
            portal
            anchor={(
              <button
                type="button"
                style={{ ...ACTION, padding: '3px 4px', borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none' }}
                title={t('sync.pullOptions')}
                aria-label={t('sync.pullOptions')}
                disabled={busy !== null || repo.detached}
                onClick={() =>{  setSyncMenuOpen(value => value === 'pull' ? null : 'pull') }}
              >
                <IconChevronDownOutlineRegular size={12} />
              </button>
            )}
            items={[
              { id: 'fetch', label: t('toolbar.fetch'), icon: <IconScmFetch size={16} /> },
              { id: 'select', label: t('sync.choosePull'), icon: <IconScmPull size={16} /> },
            ]}
            onSelect={(id) => {
              setSyncMenuOpen(null)
              if (id === 'fetch') void run('fetch', { kind: 'fetch' })
              else if (id === 'select') openSyncDraft('pull')
            }}
            onClose={() =>{  setSyncMenuOpen(null) }}
            minWidthFromAnchor
          />
        </span>
        <span style={{ display: 'inline-flex' }}>
          <button
            type="button"
            style={{ ...ACTION, borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
            title={t('toolbar.push')}
            disabled={busy !== null || repo.detached}
            onClick={() =>{  confirmPush() }}
          >
            <IconScmPush size={14} />
            {t('toolbar.push')}
            {repo.ahead > 0 && <span style={COUNT_BADGE}>{repo.ahead}↑</span>}
          </button>
          <Menu
            open={syncMenuOpen === 'push'}
            portal
            anchor={(
              <button
                type="button"
                style={{ ...ACTION, padding: '3px 4px', borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none' }}
                title={t('sync.pushOptions')}
                aria-label={t('sync.pushOptions')}
                disabled={busy !== null || repo.detached}
                onClick={() =>{  setSyncMenuOpen(value => value === 'push' ? null : 'push') }}
              >
                <IconChevronDownOutlineRegular size={12} />
              </button>
            )}
            items={[{ id: 'select', label: t('sync.choosePush'), icon: <IconScmPush size={16} /> }]}
            onSelect={() =>{  openSyncDraft('push') }}
            onClose={() =>{  setSyncMenuOpen(null) }}
            minWidthFromAnchor
          />
        </span>
        <button
          type="button"
          style={ACTION}
          title={t('toolbar.commit')}
          disabled={!dirty}
          onClick={() => {
            setTab('pending')
            setDetailOpen(true)
          }}
        >
          <IconChecklistOutlineRegular size={14} />
          {t('toolbar.commit')}
          {dirty && <span style={COUNT_BADGE}>{snapshot.status.staged + snapshot.status.modified + snapshot.status.untracked}</span>}
        </button>
        <span style={DIVIDER} />
        <button
          type="button"
          style={githubAuth?.signedIn === true
            ? ACTION
            : { ...ACTION, borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' }}
          title={githubAuth?.signedIn === true
            ? t('github.signedIn', { login: githubAuth.accounts[0]?.login ?? '' })
            : t('github.signInHint')}
          aria-label={t('github.title')}
          disabled={busy !== null}
          onClick={() => { setTab('github'); setDetailOpen(true) }}
        >
          <IconScmGithub size={14} />
          <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {githubAuth?.signedIn === true ? githubAuth.accounts[0]?.login ?? t('github.title') : t('github.signInShort')}
          </span>
        </button>
        <span style={DIVIDER} />
        <button
          type="button"
          style={ICON_ACTION}
          title={t('toolbar.newBranch')}
          aria-label={t('toolbar.newBranch')}
          disabled={busy !== null}
          onClick={() =>{  setDraft({ name: '', from: null, label: t('prompt.head') }) }}
        >
          <IconBranchOutlineRegular size={14} />
        </button>
        <button
          type="button"
          style={ICON_ACTION}
          title={t('toolbar.refresh')}
          aria-label={t('toolbar.refresh')}
          disabled={busy !== null}
          onClick={() => { void reload() }}
        >
          <IconRefreshOutlineRegular size={14} />
        </button>
      </div>

      {switcher !== null && (
        <div style={{
          padding: '6px 12px',
          borderBottom: '1px solid var(--dsw-alias-border-l1)',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          background: 'var(--dsw-alias-bg-layer-2)',
          maxHeight: 220,
          overflow: 'auto',
        }}>
          <div style={TITLE}>{t('workspace.switchTitle')}</div>
          {switcher.entries.map(entry => (
            <button
              key={entry.path}
              type="button"
              disabled={busy !== null || entry.current}
              onClick={() =>{  setConfirm({
                text: t('workspace.confirm', { path: entry.path }),
                warn: dirty,
                run: () => { void switchTo(entry.path) },
              }) }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '3px 6px',
                borderRadius: 6,
                border: '1px solid var(--dsw-alias-border-l1)',
                background: entry.current ? 'var(--dsw-alias-bg-layer-1)' : 'transparent',
                color: 'var(--dsw-alias-label-primary)',
                cursor: entry.current ? 'default' : 'pointer',
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: 12 }}>{entry.label}</span>
              <span style={MUTED}>{t(`workspace.kind.${entry.kind}`)}</span>
              {entry.branch !== null && <span style={MUTED}>{entry.branch}</span>}
              <span style={{ flex: 1 }} />
              <span style={{ ...MUTED, fontSize: 11, maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {entry.path}
              </span>
              {entry.current && (
                <span style={{ fontSize: 9, padding: '0 3px', borderRadius: 3, background: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-bg-base)' }}>
                  {t('branches.current')}
                </span>
              )}
            </button>
          ))}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              value={customPath}
              placeholder={t('workspace.customPath')}
              onChange={(event) =>{  setCustomPath(event.target.value) }}
              style={{
                flex: 1,
                minWidth: 120,
                padding: '3px 8px',
                fontSize: 12,
                borderRadius: 6,
                border: '1px solid var(--dsw-alias-border-l1)',
                background: 'var(--dsw-alias-bg-layer-1)',
                color: 'var(--dsw-alias-label-primary)',
              }}
            />
            <button
              type="button"
              style={SMALL}
              disabled={busy !== null || customPath.trim() === ''}
              onClick={() =>{  setConfirm({
                text: t('workspace.confirm', { path: customPath.trim() }),
                warn: dirty,
                run: () => {
                  setCustomPath('')
                  void switchTo(customPath.trim())
                },
              }) }}
            >
              {t('workspace.open')}
            </button>
          </div>
        </div>
      )}

      <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
        <Menu
          open={scopeMenuOpen}
          portal
          anchor={(
            <button
              type="button"
              style={ACTION}
              title={t('lanes.scope')}
              onClick={() =>{  setScopeMenuOpen(value => !value) }}
            >
              <IconScmFilter size={13} />
              <span>{t(laneScope === 'local' ? 'lanes.local' : laneScope === 'remote' ? 'lanes.remote' : 'lanes.all')}</span>
              <span style={COUNT_BADGE}>{lanes.length}</span>
              <IconChevronDownOutlineRegular size={12} />
            </button>
          )}
          items={[
            { id: 'all', label: t('lanes.all') },
            { id: 'local', label: t('lanes.local') },
            { id: 'remote', label: t('lanes.remote') },
          ]}
          selectedId={laneScope}
          onSelect={(id) => {
            setScopeMenuOpen(false)
            setViewportLaneKey(null)
            setLaneScope(id === 'local' ? 'local' : id === 'remote' ? 'remote' : 'all')
          }}
          onClose={() =>{  setScopeMenuOpen(false) }}
          minWidthFromAnchor
        />
        <button
          type="button"
          style={ICON_ACTION}
          title={t('layout.lanes')}
          aria-label={t('layout.lanes')}
          aria-pressed={floatingBranches ? narrowBranchesOpen : lanesOpen}
          onClick={() => {
            setViewportLaneKey(null)
            if (floatingBranches) setNarrowBranchesOpen(value => !value)
            else setLanesOpen(value => !value)
          }}
        >
          <IconPanelLeftOutlineRegular size={14} />
        </button>
        <button
          type="button"
          style={ICON_ACTION}
          title={t('layout.detail')}
          aria-label={t('layout.detail')}
          aria-pressed={detailOpen}
          onClick={() => {
            if (detailOpen) setDetailMax(false)
            setDetailOpen(value => !value)
          }}
        >
          <span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}>
            <IconPanelLeftOutlineRegular size={14} />
          </span>
        </button>
        <span style={FILTER_WRAP}>
          <IconSearchOutlineRegular size={12} />
          <input
            value={filter}
            placeholder={t('branches.filter')}
            aria-label={t('branches.filter')}
            onChange={(event) =>{  setFilter(event.target.value) }}
            style={FILTER_INPUT}
          />
        </span>
        <button
          type="button"
          style={ICON_ACTION}
          title={t('layout.zoomOut')}
          aria-label={t('layout.zoomOut')}
          disabled={zoomIndex === 0}
          onClick={() => { setViewportLaneKey(null); setZoomIndex(index => Math.max(0, index - 1)) }}
        >
          <IconScmZoomOut size={13} />
        </button>
        <span style={{ ...MUTED, minWidth: 34, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          style={ICON_ACTION}
          title={t('layout.zoomIn')}
          aria-label={t('layout.zoomIn')}
          disabled={zoomIndex === ZOOM_STEPS.length - 1}
          onClick={() => { setViewportLaneKey(null); setZoomIndex(index => Math.min(ZOOM_STEPS.length - 1, index + 1)) }}
        >
          <IconScmZoomIn size={13} />
        </button>
        {data?.commits.some(commit => commit.parents.length > 1) === true && (
          <button
            type="button"
            data-hide-merges={hideMerges}
            style={{
              ...ICON_ACTION,
              borderColor: hideMerges ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l1)',
              color: hideMerges ? 'var(--dsw-alias-brand-primary)' : ICON_ACTION.color,
              background: hideMerges
                ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-2))'
                : ICON_ACTION.background,
            }}
            title={t(hideMerges ? 'graph.showMerges' : 'graph.hideMerges')}
            aria-label={t(hideMerges ? 'graph.showMerges' : 'graph.hideMerges')}
            aria-pressed={hideMerges}
            onClick={() => {
              setViewportLaneKey(null)
              setHoverHead(null)
              const next = !hideMerges
              writePref('dsh.scm.hideMerges', String(next))
              setHideMerges(next)
            }}
          >
            <IconScmMerge size={14} />
          </button>
        )}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          style={ICON_ACTION}
          title={t(vertical ? 'layout.horizontal' : 'layout.vertical')}
          aria-label={t(vertical ? 'layout.horizontal' : 'layout.vertical')}
          onClick={() => { setViewportLaneKey(null); setHoverHead(null); setOrientation(vertical ? 'horizontal' : 'vertical') }}
        >
          {vertical ? <IconScmTimelineRow size={14} /> : <IconScmTimelineColumn size={14} />}
        </button>
        {busy !== null && <span style={MUTED}>{t('loading')}</span>}
      </div>

      {authors.length > 0 && (
        <div style={{ ...TOOLBAR, paddingTop: 3, paddingBottom: 3, gap: 8, flexWrap: 'nowrap', overflowX: 'auto' }}>
          <span style={{ ...TITLE, flex: '0 0 auto' }}>{t('collab.title')}</span>
          {authors.map(author => (
            <span
              key={author.email}
              title={`${author.name} <${author.email}> · ${t('collab.commits', { count: author.count })}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, flex: '0 0 auto' }}
            >
              <span style={{
                width: 16,
                height: 16,
                borderRadius: 8,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 8,
                fontWeight: 600,
                border: `1px solid ${authorColor(author.email)}`,
                color: authorColor(author.email),
                background: 'var(--dsw-alias-bg-layer-2)',
              }}>
                {initials(author.name)}
              </span>
              <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {author.name}
              </span>
              <span style={{ ...MUTED, fontSize: 11 }}>{author.count}</span>
              <span style={{ ...MUTED, fontSize: 11 }}>{relative(author.time)}</span>
            </span>
          ))}
        </div>
      )}

      {repo.state !== 'idle' && (
        <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4, background: 'var(--dsw-alias-bg-layer-2)' }}>
          <span style={{ fontSize: 12, color: 'var(--dsw-alias-state-warn-primary)' }}>
            {t(`state.${repo.state}`)}
          </span>
          {conflicts.length > 0 && <span style={MUTED}>{t('conflicts.title', { count: conflicts.length })}</span>}
          <span style={{ flex: 1 }} />
          <button
            style={SMALL}
            disabled={busy !== null}
            onClick={() => { void run('continue', { kind: 'continueOperation' }) }}
          >
            {t('merge.continue')}
          </button>
          <button
            style={SMALL}
            disabled={busy !== null}
            onClick={() => { void run('abort', { kind: 'abortOperation' }) }}
          >
            {t('merge.abort')}
          </button>
        </div>
      )}

      {notice !== null && (
        <div style={{
          padding: '6px 12px',
          fontSize: 12,
          borderBottom: '1px solid var(--dsw-alias-border-l1)',
          color: notice.ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)',
        }}>
          {notice.text}
        </div>
      )}

      {conflicts.length > 0 && (
        <div style={{ padding: '6px 12px', borderBottom: '1px solid var(--dsw-alias-border-l1)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' }}>{t('conflicts.title', { count: conflicts.length })}</span>
            <span style={{ flex: 1 }} />
            <span style={MUTED}>{t('conflicts.hint')}</span>
          </div>
          {(() => {
            // Conflicts list one row per file, ordered by directory, the way Plastic's merge window groups them.
            const ordered = [...conflicts].sort((left, right) => left.path.localeCompare(right.path))
            return ordered.map((conflict) => {
              const path = conflict.path
              const cut = path.lastIndexOf('/')
              const directory = cut === -1 ? '' : path.slice(0, cut)
              const name = cut === -1 ? path : path.slice(cut + 1)
              const group = conflictGroup(conflict)
              const oursDeleted = conflict.kind === 'deleted-by-us' || conflict.kind === 'both-deleted'
              const theirsDeleted = conflict.kind === 'deleted-by-them' || conflict.kind === 'both-deleted'
              const resolve = (strategy: 'ours' | 'theirs' | 'mark'): void => {
                void run('resolveConflict', { kind: 'resolveConflict', path, strategy })
              }
              return (
                <div key={path} data-scm-conflict={conflict.kind} data-path={path} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <span style={CONFLICT_KIND}>{t(`conflicts.kind.${group}`)}</span>
                  <span
                    style={{ ...COUNT_BADGE, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={directory.length === 0 ? '.' : directory}
                  >
                    {directory.length === 0 ? '.' : directory}
                  </span>
                  <button
                    type="button"
                    title={`${path}\n${t('conflicts.viewHint')}`}
                    onClick={() => { void openDiff({ path, status: 'conflicted', staged: false, unstaged: true, from: null }) }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: 0,
                      border: 'none',
                      background: 'none',
                      color: 'var(--dsw-alias-label-primary)',
                      font: 'inherit',
                      textAlign: 'left',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    {name}
                  </button>
                  {conflict.move !== null && (
                    <span
                      style={{ ...MUTED, fontSize: 11, flexShrink: 0, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={conflict.move.path}
                    >
                      {t('conflicts.moveFrom', {
                        side: t(conflict.move.by === 'ours' ? 'conflicts.sideOurs' : 'conflicts.sideTheirs'),
                        path: conflict.move.path,
                      })}
                    </span>
                  )}
                  {group === 'delete' ? (
                    <>
                      {!oursDeleted && (
                        <button type="button" style={SMALL} disabled={busy !== null} title={t('conflicts.keepMineHint')} onClick={() =>{  resolve('ours') }}>
                          {t('conflicts.keepMine')}
                        </button>
                      )}
                      {!theirsDeleted && (
                        <button type="button" style={SMALL} disabled={busy !== null} title={t('conflicts.keepTheirsHint')} onClick={() =>{  resolve('theirs') }}>
                          {t('conflicts.keepTheirs')}
                        </button>
                      )}
                      <button type="button" style={SMALL} disabled={busy !== null} title={t('conflicts.acceptDeleteHint')} onClick={() =>{  resolve(oursDeleted ? 'ours' : 'theirs') }}>
                        {t('conflicts.acceptDelete')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" style={SMALL} disabled={busy !== null} title={t('conflicts.oursHint')} onClick={() =>{  resolve('ours') }}>
                        {t('conflicts.ours')}
                      </button>
                      <button type="button" style={SMALL} disabled={busy !== null} title={t('conflicts.theirsHint')} onClick={() =>{  resolve('theirs') }}>
                        {t('conflicts.theirs')}
                      </button>
                      <button type="button" style={SMALL} disabled={busy !== null} title={t('conflicts.markHint')} onClick={() =>{  resolve('mark') }}>
                        {t('conflicts.mark')}
                      </button>
                    </>
                  )}
                </div>
              )
            })
          })()}
        </div>
      )}

      {confirm !== null && (
        <div data-scm-confirm style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)' }}>
          <span style={{ fontSize: 12, color: confirm.warn === true ? 'var(--dsw-alias-state-warn-primary)' : undefined }}>
            {confirm.text}
          </span>
          {confirm.detail !== undefined && confirm.detail.length > 0 && <span style={MUTED}>{confirm.detail}</span>}
          {confirm.files !== undefined && confirm.files.length > 0 && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, overflow: 'hidden' }}>
              {confirm.files.slice(0, 4).map(file => (
                <span key={file} style={CONFLICT_CHIP} title={file}>{file.slice(file.lastIndexOf('/') + 1)}</span>
              ))}
              {confirm.files.length > 4 && <span style={MUTED}>+{confirm.files.length - 4}</span>}
            </span>
          )}
          {dirty && confirm.actionLabel == null && confirm.keepsWorktree !== true && <span style={MUTED}>{t('confirm.dirty')}</span>}
          <span style={{ flex: 1 }} />
          <button style={SMALL} disabled={busy !== null} onClick={() =>{  setConfirm(null) }}>{t('toolbar.cancel')}</button>
          {confirm.secondary != null && (
            <button
              style={SMALL}
              disabled={busy !== null}
              onClick={() => {
                const action = confirm.secondary?.run
                setConfirm(null)
                action?.()
              }}
            >
              {confirm.secondary.label}
            </button>
          )}
          <button
            style={{ ...SMALL, borderColor: 'var(--dsw-alias-brand-primary)' }}
            disabled={busy !== null}
            onClick={() => {
              const action = confirm.run
              setConfirm(null)
              action()
            }}
          >
            {confirm.actionLabel ?? t('toolbar.confirm')}
          </button>
        </div>
      )}

      {syncDraft !== null && (
        <div data-sync-target={syncDraft.kind} style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t(syncDraft.kind === 'pull' ? 'sync.pullSource' : 'sync.pushTarget')}</span>
          <select
            aria-label={t(syncDraft.kind === 'pull' ? 'sync.pullSource' : 'sync.pushTarget')}
            value={syncDraft.target}
            style={SELECT}
            onChange={(event) =>{  setSyncDraft({ ...syncDraft, target: event.target.value }) }}
          >
            {[...new Set([syncDraft.target, ...syncTargets(syncDraft.kind)])].map(target => (
              <option key={target} value={target}>{target}</option>
            ))}
          </select>
          <span style={{ ...MUTED, flex: '1 1 280px', minWidth: 200 }}>
            {t(syncDraft.kind === 'pull' ? 'sync.pullHint' : 'sync.pushHint')} {t('sync.oneTimeHint')}
          </span>
          <button style={SMALL} disabled={busy !== null} onClick={() =>{  setSyncDraft(null) }}>{t('toolbar.cancel')}</button>
          <button
            style={{ ...SMALL, borderColor: 'var(--dsw-alias-brand-primary)' }}
            disabled={busy !== null || syncDraft.target.length === 0}
            onClick={() => {
              if (syncDraft.kind === 'pull') confirmPull(syncDraft.target)
              else confirmPush(syncDraft.target)
            }}
          >
            {t(syncDraft.kind === 'pull' ? 'toolbar.pull' : 'toolbar.push')}
          </button>
        </div>
      )}

      {draft !== null && (
        <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('prompt.newFrom', { from: draft.label })}</span>
          <input
            autoFocus
            value={draft.name}
            onChange={(event) =>{  setDraft({ ...draft, name: event.target.value }) }}
            style={{
              width: 180,
              padding: '3px 6px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button
            style={SMALL}
            onClick={() => {
              const name = draft.name.trim()
              if (name.length === 0) { setNotice({ ok: false, text: t('prompt.branchRequired') }); return }
              const from = draft.from
              setDraft(null)
              void run('create', from === null ? { kind: 'createBranch', name } : { kind: 'createBranch', name, from })
            }}
          >
            {t('toolbar.confirm')}
          </button>
          <button style={SMALL} onClick={() =>{  setDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}

      {mergeDraft !== null && (
        <div data-merge-target style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('prompt.mergeInto', { source: mergeDraft.label })}</span>
          <select
            aria-label={t('prompt.mergeTarget')}
            value={mergeDraft.target}
            style={SELECT}
            onChange={(event) =>{  setMergeDraft({ ...mergeDraft, target: event.target.value }) }}
          >
            {snapshot.branches.filter(branch => !branch.remote && !branch.current).map(branch => (
              <option key={branch.name} value={branch.name}>{branch.name}</option>
            ))}
          </select>
          <button
            style={SMALL}
            disabled={busy !== null || mergeDraft.target.length === 0}
            onClick={() => {
              const pending = mergeDraft
              setMergeDraft(null)
              void beginMergeInto(pending.target, pending.source)
            }}
          >
            {t('toolbar.confirm')}
          </button>
          <button style={SMALL} onClick={() =>{  setMergeDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}

      {tagDraft !== null && (
        <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('tags.createAt', { target: tagDraft.label })}</span>
          <input
            autoFocus
            value={tagDraft.name}
            placeholder={t('tags.name')}
            onChange={(event) =>{  setTagDraft({ ...tagDraft, name: event.target.value }) }}
            style={{
              width: 180,
              padding: '3px 6px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button style={SMALL} onClick={() => { void createLabel() }}>{t('toolbar.confirm')}</button>
          <button style={SMALL} onClick={() =>{  setTagDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}

      {renameDraft !== null && (
        <div style={{ ...TOOLBAR, paddingTop: 4, paddingBottom: 4 }}>
          <span style={{ fontSize: 12 }}>{t('branches.renameTo', { branch: renameDraft.from })}</span>
          <input
            autoFocus
            value={renameDraft.name}
            onChange={(event) =>{  setRenameDraft({ ...renameDraft, name: event.target.value }) }}
            style={{
              width: 180,
              padding: '3px 6px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button style={SMALL} onClick={() => { void rename() }}>{t('toolbar.confirm')}</button>
          <button style={SMALL} onClick={() =>{  setRenameDraft(null) }}>{t('toolbar.cancel')}</button>
        </div>
      )}

      <div
        ref={measureRow}
        style={{
          position: 'relative',
          display: 'flex',
          flex: 1,
          minHeight: 0,
          flexWrap: 'nowrap',
        }}
      >
        {branchesVisible && !detailMax && (
          <BranchExplorer
            lanes={lanes}
            commits={snapshot.commits}
            selectedKey={laneKey}
            viewportKey={viewportLaneKey}
            floating={floatingBranches}
            prs={prs}
            onSelect={selectLane}
            onMenu={(lane, point) =>{  setMenu({ ...point, kind: 'branch', key: lane.key }) }}
            t={t}
          />
        )}

        <div
          data-graph-shell
          style={{
            position: 'relative',
            display: detailMax ? 'none' : 'flex',
            flexDirection: 'column',
            flex: 1,
            minWidth: 0,
            minHeight: 0,
          }}
        >
          {vertical && (
            <VerticalGraphHeader
              contentRef={verticalHeaderContentRef}
              lanes={lanes}
              selectedKey={laneKey}
              width={width}
              laneX={laneX}
              onSelect={selectLane}
              onMenu={(lane, point) =>{  setMenu({ ...point, kind: 'branch', key: lane.key }) }}
            />
          )}
          <div
            ref={graphRef}
            data-commit-graph
            onScroll={(event) => {
              const graph = event.currentTarget
              if (verticalHeaderContentRef.current !== null) {
                verticalHeaderContentRef.current.style.transform = `translateX(${-graph.scrollLeft}px)`
              }
              if (verticalDateContentRef.current !== null) {
                verticalDateContentRef.current.style.transform = `translateY(${-graph.scrollTop}px)`
              }
              if (horizontalDateContentRef.current !== null) {
                horizontalDateContentRef.current.style.transform = `translateX(${-graph.scrollLeft}px)`
              }
              if (horizontalLaneContentRef.current !== null) {
                horizontalLaneContentRef.current.style.transform = `translateY(${-graph.scrollTop}px)`
              }
              if (vertical) return
              const index = laneAtViewportCenter({
                scrollTop: graph.scrollTop,
                viewportHeight: graph.clientHeight,
                lanes: timeline?.lanes ?? lanes.length,
                rowH,
                padTop,
              })
              setViewportLaneKey(index === null ? null : lanes[index]?.key ?? null)
            }}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              overflow: 'auto',
              cursor: 'grab',
            }}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              event.preventDefault()
              drag.current = {
                x: event.clientX,
                y: event.clientY,
                left: event.currentTarget.scrollLeft,
                top: event.currentTarget.scrollTop,
                captured: false,
              }
            }}
            onPointerMove={(event) => {
              const state = drag.current
              if (state === null) return
              const dx = event.clientX - state.x
              const dy = event.clientY - state.y
              if (!state.captured) {
              // Below the threshold the press stays a click: node selection must still fire.
                if (Math.abs(dx) + Math.abs(dy) < 4) return
                state.captured = true
                event.currentTarget.setPointerCapture(event.pointerId)
              }
              event.currentTarget.scrollLeft = state.left - dx
              event.currentTarget.scrollTop = state.top - dy
            }}
            onPointerUp={() => { drag.current = null }}
            onPointerCancel={() => { drag.current = null }}
            onPointerLeave={() => { drag.current = null }}
            onMouseLeave={() =>{  setHoverHead(null) }}
          >
            <svg width={width} height={height} style={{ display: 'block' }}>
              <defs>
                <marker
                  id={graphArrowId}
                  viewBox="0 0 8 8"
                  refX={7}
                  refY={4}
                  markerWidth={8}
                  markerHeight={8}
                  markerUnits="userSpaceOnUse"
                  orient="auto"
                >
                  <path d="M 1 1 L 7 4 L 1 7 Z" fill="context-stroke" />
                </marker>
              </defs>
              {lanes.map((lane, index) => vertical
                ? (
                  <line
                    key={`lane${lane.key}`}
                    x1={laneX(index)}
                    x2={laneX(index)}
                    y1={padTop}
                    y2={height - PAD_Y}
                    stroke="var(--dsw-alias-border-l1)"
                    strokeWidth={1}
                    strokeDasharray={lane.remote ? '4 4' : undefined}
                    opacity={lane.remote ? 0.6 : 1}
                  />
                )
                : (
                  <line
                    key={`lane${lane.key}`}
                    x1={PAD_X}
                    x2={width - PAD_X}
                    y1={laneY(index)}
                    y2={laneY(index)}
                    stroke="var(--dsw-alias-border-l1)"
                    strokeWidth={1}
                    strokeDasharray={lane.remote ? '4 4' : undefined}
                    opacity={lane.remote ? 0.6 : 1}
                  />
                ))}
              {!vertical && localCount > 0 && localCount < lanes.length && (
                <line
                  x1={PAD_X}
                  x2={width - PAD_X}
                  y1={PAD_Y + localCount * rowH}
                  y2={PAD_Y + localCount * rowH}
                  stroke="var(--dsw-alias-border-l2)"
                  strokeDasharray="2 3"
                />
              )}
              {timeline?.edges.map((edge, index) => {
              // Edges point from the older parent to the newer child.
                const parentX = vertical ? laneX(edge.toY) : timeX(edge.toX)
                const parentY = vertical ? timeY(edge.toX) : laneY(edge.toY)
                const childX = vertical ? laneX(edge.fromY) : timeX(edge.fromX)
                const childY = vertical ? timeY(edge.fromX) : laneY(edge.fromY)
                const dx = childX - parentX
                const dy = childY - parentY
                const length = Math.hypot(dx, dy)
                const arrowGap = Math.min(10, length / 2)
                const endX = childX - dx / length * arrowGap
                const endY = childY - dy / length * arrowGap
                const laneActive = selectedLaneIndex >= 0 && (edge.fromY === selectedLaneIndex || edge.toY === selectedLaneIndex)
                const active = laneActive || (selectedRow !== null && (edge.fromX === selectedRow || edge.toX === selectedRow))
                const child = timeline.nodes.find(node => node.x === edge.fromX && node.y === edge.fromY)
                const parent = timeline.nodes.find(node => node.x === edge.toX && node.y === edge.toY)
                const operated = edge.merge && graphOperation?.kind === 'merge'
                && child?.commit.id === graphOperation.commit && parent?.commit.id === graphOperation.source
                const hovered = edge.merge && ((hoveredMergeX !== null && edge.fromX === hoveredMergeX) || operated)
                const bend = Math.max((vertical ? parentY - childY : parentX - childX) / 2, 10)
                // An axial end segment keeps the arrow marker aligned with the timeline.
                const tangent = Math.min(6, length / 4)
                const curveEndX = vertical ? endX : endX - Math.sign(dx) * tangent
                const curveEndY = vertical ? endY - Math.sign(dy) * tangent : endY
                const edgeLane = laneOfRow(edge.fromY)
                const stroke = hovered || laneActive
                  ? 'var(--dsw-alias-brand-primary)'
                  : edgeLane === undefined ? 'var(--dsw-alias-border-l2)' : authorColor(edgeLane.key)
                return (
                  <path
                    key={`e${index}`}
                    data-graph-edge={edge.merge ? 'merge' : 'commit'}
                    data-merge-edge={edge.merge ? '' : undefined}
                    data-operation-edge={operated ? 'merge' : undefined}
                    data-selected-lane={laneActive ? lanes[selectedLaneIndex]?.key : undefined}
                    d={vertical
                      ? `M ${parentX} ${parentY} C ${parentX} ${parentY - bend}, ${curveEndX} ${curveEndY + bend}, ${curveEndX} ${curveEndY} L ${endX} ${endY}`
                      : `M ${parentX} ${parentY} C ${parentX - bend} ${parentY}, ${curveEndX + bend} ${curveEndY}, ${curveEndX} ${curveEndY} L ${endX} ${endY}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={operated ? 2.4 : hovered ? 2.2 : active ? 2.2 : edge.merge ? 1.8 : 1.6}
                    strokeLinecap="round"
                    markerEnd={`url(#${graphArrowId})`}
                    opacity={hovered || edge.merge || active ? 1 : 0.85}
                  />
                )
              })}
              {syncLinks.map(link => (
                <path
                  key={`${link.local}-${link.kind}`}
                  data-operation-edge={link.kind}
                  d={link.d}
                  fill="none"
                  stroke={link.kind === 'pull' ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-brand-primary)'}
                  strokeWidth={link.active ? 2.2 : 1.6}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                  markerEnd={`url(#${graphArrowId})`}
                  opacity={link.active ? 1 : 0.8}
                >
                  <title>{t(link.kind === 'pull' ? 'graph.pull' : 'graph.push', { branch: link.local, upstream: link.upstream })}</title>
                </path>
              ))}
              {branchLink !== null && (
                <path
                  data-operation-edge="createBranch"
                  d={branchLink.d}
                  fill="none"
                  stroke="var(--dsw-alias-label-secondary)"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  markerEnd={`url(#${graphArrowId})`}
                  opacity={0.9}
                >
                  <title>{branchLink.title}</title>
                </path>
              )}
              {timeline?.nodes.map((node) => {
                const isSelected = node.commit.id === selected
                const x = vertical ? laneX(node.y) : timeX(node.x)
                const y = vertical ? timeY(node.x) : laneY(node.y)
                const lane = laneOfRow(node.y)
                const isIncoming = incomingIds.has(node.commit.id)
                const color = lane === undefined ? 'var(--dsw-alias-label-secondary)' : authorColor(lane.key)
                const headLabels = vertical ? undefined : headsByCommit.get(node.commit.id)
                const isTip = headLabels !== undefined
                const currentTip = isTip && currentHeads.has(node.commit.id)
                return (
                  <g
                    key={node.commit.id}
                    data-branch-head={isTip ? node.commit.id : undefined}
                    data-merge={node.commit.parents.length > 1 ? '' : undefined}
                    style={{ cursor: 'pointer' }}
                    onClick={() => { selectInGraph(node.commit.id, node.y) }}
                    onMouseEnter={isTip || node.commit.parents.length > 1 ? () =>{  setHoverHead(node.commit.id) } : undefined}
                    onMouseLeave={isTip || node.commit.parents.length > 1 ? () =>{  setHoverHead(null) } : undefined}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setMenu({ x: event.clientX, y: event.clientY, kind: 'commit', key: node.commit.id })
                    }}
                  >
                    {isSelected && (vertical
                      ? <line x1={padX} x2={width - PAD_X} y1={y} y2={y} stroke="var(--dsw-alias-border-l2)" strokeDasharray="2 4" />
                      : <line x1={x} x2={x} y1={PAD_Y} y2={PAD_Y + timeline.lanes * rowH} stroke="var(--dsw-alias-border-l2)" strokeDasharray="2 4" />)}
                    <circle cx={x} cy={y} r={6.5} fill={authorColor(node.commit.email)} opacity={0.18} />
                    {isTip && (
                      <circle
                        cx={x}
                        cy={y}
                        r={8}
                        fill="none"
                        stroke={currentTip ? 'var(--dsw-alias-brand-primary)' : color}
                        strokeOpacity={currentTip ? 0.9 : 0.4}
                        strokeWidth={1.4}
                      />
                    )}
                    {recent === node.commit.id && (
                      <circle cx={x} cy={y} r={9.5} fill="none" stroke="var(--dsw-alias-brand-primary)" strokeWidth={1.6} />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={4.2}
                      fill={isIncoming ? 'var(--dsw-alias-bg-base)' : color}
                      stroke={isIncoming ? 'var(--dsw-alias-state-warn-primary)' : isSelected ? 'var(--dsw-alias-label-primary)' : color}
                      strokeWidth={isIncoming || isSelected ? 1.8 : 1}
                    />
                    <title>
                      {`${node.commit.short} ${node.commit.subject}\n${node.commit.author} · ${new Date(node.commit.time).toLocaleString()}`
                      + (headLabels === undefined ? '' : `\n${headLabels.join(', ')}`)
                      + (node.commit.parents.length > 1
                        ? `\n${t('graph.mergedFrom', { commits: node.commit.parents.slice(1).map(parent => parent.slice(0, 7)).join(', ') })}`
                        : '')}
                    </title>
                  </g>
                )
              })}
              {branchLink !== null && (
                <g data-branch-operation={recentBranch ?? undefined} style={{ pointerEvents: 'none' }}>
                  <title>{branchLink.title}</title>
                  <rect
                    x={branchLink.chipX}
                    y={branchLink.anchor.y - 9}
                    width={branchLink.chipWidth}
                    height={18}
                    rx={9}
                    fill="var(--dsw-alias-bg-layer-2)"
                    stroke="var(--dsw-alias-label-secondary)"
                  />
                  <text
                    x={vertical ? branchLink.anchor.x : branchLink.chipX + 7}
                    y={branchLink.anchor.y + 4}
                    fontSize={vertical ? 9 : 10}
                    textAnchor={vertical ? 'middle' : 'start'}
                    fill="var(--dsw-alias-label-primary)"
                  >
                    {branchLink.chipText}
                  </text>
                </g>
              )}
              {vertical ? null : (() => {
                if (hoverHead === null) return null
                const hovered = timeline?.nodes.find(node => node.commit.id === hoverHead)
                if (hovered === undefined || hovered.commit.parents.length < 2) return null
                if (lanes.some(lane => lane.head === hovered.commit.id)) return null
                const text = t('graph.mergedFrom', {
                  commits: hovered.commit.parents.slice(1).map((parent) => {
                    const head = lanes.find(lane => lane.head === parent)
                    if (head !== undefined) return head.label
                    const source = timeline?.nodes.find(node => node.commit.id === parent)
                    // Fall back to the lane the merged commit sits on, then to its short hash.
                    return (source === undefined ? undefined : laneOfRow(source.y)?.label) ?? parent.slice(0, 7)
                  }).join(', '),
                })
                const chipW = Math.ceil(text.length * 5.4 + 14)
                const x = laneTipChipX(timeX(hovered.x), chipW, width)
                const y = laneY(hovered.y) + 7
                return (
                  <g data-merge-tip style={{ pointerEvents: 'none' }}>
                    <rect x={x} y={y} width={chipW} height={16} rx={8} fill="var(--dsw-alias-bg-layer-2)" stroke="var(--dsw-alias-border-l1)" />
                    <text x={x + 7} y={y + 11} fontSize={9} fill="var(--dsw-alias-label-secondary)">{text}</text>
                  </g>
                )
              })()}
              {timeline?.nodes
                .filter(node => workspaceHead !== null && node.commit.id === workspaceHead)
                .map((node) => {
                  const x = vertical ? laneX(node.y) : timeX(node.x)
                  const y = vertical ? timeY(node.x) : laneY(node.y)
                  return (
                    <g
                      key="workspace-head"
                      data-workspace-head={node.commit.id}
                      style={{ cursor: 'pointer' }}
                      onClick={(event) => {
                        event.stopPropagation()
                        setSelected(node.commit.id)
                        setTab('commit')
                      }}
                    >
                      <circle cx={x} cy={y} r={10} fill="none" stroke="var(--dsw-alias-state-success-primary)" strokeWidth={2} />
                      <title>{t('repo.workspace')} · {node.commit.short}</title>
                    </g>
                  )
                })}
            </svg>
          </div>
          {vertical && (
            <VerticalGraphDateAxis
              contentRef={verticalDateContentRef}
              nodes={timeline?.nodes ?? []}
              graphHeight={height}
              rowH={rowH}
              padX={padX}
              padTop={padTop}
            />
          )}
          {!vertical && (
            <HorizontalGraphDateAxis
              contentRef={horizontalDateContentRef}
              nodes={timeline?.nodes ?? []}
              width={width}
              colW={colW}
              padX={PAD_X}
            />
          )}
          {!vertical && (
            <HorizontalGraphLabels
              contentRef={horizontalLaneContentRef}
              lanes={lanes}
              selectedKey={laneKey}
              graphHeight={height}
              laneY={laneY}
              onSelect={selectLane}
              onMenu={(lane, point) =>{  setMenu({ ...point, kind: 'branch', key: lane.key }) }}
            />
          )}
        </div>

        {detailOpen && !detailMax && (
          <div
            role="separator"
            aria-orientation="vertical"
            style={{ width: 4, flex: 'none', cursor: 'col-resize', background: 'var(--dsw-alias-border-l1)' }}
            onPointerDown={(event) => {
              event.preventDefault()
              const startX = event.clientX
              const startWidth = detailWidth
              const move = (moveEvent: PointerEvent): void => {
                setDetailWidth(Math.min(680, Math.max(240, startWidth + (startX - moveEvent.clientX))))
              }
              const up = (): void => {
                window.removeEventListener('pointermove', move)
                window.removeEventListener('pointerup', up)
              }
              window.addEventListener('pointermove', move)
              window.addEventListener('pointerup', up)
            }}
          />
        )}
        <div ref={detailRef} style={{
          ...DETAIL,
          display: detailOpen ? undefined : 'none',
          ...(detailMax ? { flex: 1, width: 'auto' } : { width: detailWidth, minWidth: 240 }),
        }}>
          <div ref={detailToolbarRef} style={{
            display: 'flex',
            gap: 6,
            alignItems: 'center',
            flexWrap: 'wrap',
            flexShrink: 0,
            position: 'sticky',
            top: 0,
            zIndex: 1,
            margin: '-10px -10px 0',
            padding: '10px 10px 6px',
            background: 'var(--dsw-alias-bg-base)',
            borderBottom: '1px solid var(--dsw-alias-border-l1)',
          }}>
            <Menu
              open={tabMenuOpen}
              portal
              anchor={(
                <button
                  type="button"
                  style={ACTION}
                  title={t('layout.tabs')}
                  onClick={() =>{  setTabMenuOpen(value => !value) }}
                >
                  {TAB_ICONS[tab]}
                  {t(`tab.${tab}`)}
                  {tab === 'pending' && changes.length > 0 && <span style={COUNT_BADGE}>{changes.length}</span>}
                  {tab === 'incoming' && repo.behind > 0 && <span style={COUNT_BADGE}>{repo.behind}</span>}
                  <IconChevronDownOutlineRegular size={12} />
                </button>
              )}
              items={tabMenuItems}
              selectedId={tab}
              onSelect={(id) => {
                setTabMenuOpen(false)
                const next = id as typeof tab
                setTab(next)
                if (next === 'compare' && comparison === null) void loadComparison(compareBase, compareHead, compareMode)
              }}
              onClose={() =>{  setTabMenuOpen(false) }}
              minWidthFromAnchor
            />
            <span style={{ flex: 1 }} />
            {changeDiffOpen && (
              <>
                <button
                  type="button"
                  style={ICON_ACTION}
                  title={t('nav.prevChange')}
                  aria-label={t('nav.prevChange')}
                  onClick={() =>{  scrollToChange(-1) }}
                >
                  <IconScmDiffPrev size={14} />
                </button>
                <button
                  type="button"
                  style={ICON_ACTION}
                  title={t('nav.nextChange')}
                  aria-label={t('nav.nextChange')}
                  onClick={() =>{  scrollToChange(1) }}
                >
                  <IconScmDiffNext size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              style={ICON_ACTION}
              title={t(detailMax ? 'detail.restore' : 'detail.maximize')}
              aria-label={t(detailMax ? 'detail.restore' : 'detail.maximize')}
              aria-pressed={detailMax}
              onClick={() => {
                if (detailMax) setDetailMax(false)
                else {
                  setDetailOpen(true)
                  setDetailMax(true)
                }
              }}
            >
              <IconScmMaximize size={14} />
            </button>
          </div>

          {tab === 'pending' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  aria-label={t('pending.selectAll')}
                  disabled={busy !== null}
                  checked={changes.length > 0 && changes.every(change => change.staged)}
                  ref={(element) => {
                    if (element !== null) {
                      element.indeterminate = changes.some(change => change.staged) && !changes.every(change => change.staged)
                    }
                  }}
                  onChange={() => {
                    const allStaged = changes.length > 0 && changes.every(change => change.staged)
                    const paths = allStaged
                      ? changes.filter(change => change.staged).map(change => change.path)
                      : changes.filter(change => !change.staged).map(change => change.path)
                    if (paths.length === 0) return
                    void run(allStaged ? 'unstage' : 'stage', allStaged ? { kind: 'unstage', paths } : { kind: 'stage', paths })
                  }}
                />
                <span style={TITLE}>{t('pending.title')}</span>
                <span style={{ flex: 1 }} />
                <button
                  style={SMALL}
                  disabled={busy !== null || !changes.some(change => !change.staged)}
                  onClick={() => {
                    const paths = changes.filter(change => !change.staged).map(change => change.path)
                    if (paths.length > 0) void run('stage', { kind: 'stage', paths })
                  }}
                >
                  {t('pending.stageAll')}
                </button>
                <button
                  style={SMALL}
                  disabled={busy !== null || !changes.some(change => change.staged)}
                  onClick={() => {
                    const paths = changes.filter(change => change.staged).map(change => change.path)
                    if (paths.length > 0) void run('unstage', { kind: 'unstage', paths })
                  }}
                >
                  {t('pending.unstageAll')}
                </button>
              </div>

              {changes.length === 0 && <div style={MUTED}>{t('pending.empty')}</div>}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, overflow: 'auto', maxHeight: 260 }}>
                {[
                  { status: 'conflicted' as const, label: t('pending.group.conflicted') },
                  { status: 'added' as const, label: t('pending.group.added') },
                  { status: 'modified' as const, label: t('pending.group.modified') },
                  { status: 'deleted' as const, label: t('pending.group.deleted') },
                  { status: 'renamed' as const, label: t('pending.group.renamed') },
                  { status: 'untracked' as const, label: t('pending.group.untracked') },
                ].map((group) => {
                  const items = changes.filter(change => change.status === group.status)
                  if (items.length === 0) return null
                  return (
                    <div key={group.status} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px' }}>
                        <span style={{ ...TITLE, fontSize: 10 }}>{group.label} ({items.length})</span>
                        <span style={{ flex: 1 }} />
                      </div>
                      {items.map(change => (
                        <div
                          key={change.path}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '2px 4px',
                            borderRadius: 6,
                            background: diffPath === change.path ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={change.staged}
                            disabled={busy !== null}
                            onChange={() =>{  toggleStage(change) }}
                            aria-label={change.path}
                          />
                          <button
                            type="button"
                            onClick={() => { void openDiff(change) }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              display: 'flex',
                              gap: 6,
                              alignItems: 'center',
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--dsw-alias-label-primary)',
                              cursor: 'pointer',
                              textAlign: 'left',
                              padding: 0,
                            }}
                          >
                            <span style={{ width: 12, fontSize: 10, color: statusColor(change.status) }}>
                              {t(statusLetterKey(change.status))}
                            </span>
                            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                              {change.path}
                            </span>
                            {change.from !== null && <span style={MUTED}>{change.from}</span>}
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>

              {diff !== null && (
                diff.untracked
                  ? <div style={MUTED}>{t('pending.untracked')}</div>
                  : <DiffView text={diff.text} />
              )}

              {changes.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: 8 }}>
                  <input
                    value={pendingMessage}
                    placeholder={t('pending.message')}
                    onChange={(event) =>{  setPendingMessage(event.target.value) }}
                    style={{
                      padding: '3px 8px',
                      fontSize: 12,
                      borderRadius: 6,
                      border: '1px solid var(--dsw-alias-border-l1)',
                      background: 'var(--dsw-alias-bg-layer-1)',
                      color: 'var(--dsw-alias-label-primary)',
                    }}
                  />
                  <button
                    style={{ ...SMALL, borderColor: 'var(--dsw-alias-brand-primary)' }}
                    disabled={busy !== null || pendingMessage.trim().length === 0 || !changes.some(change => change.staged)}
                    onClick={() => { void checkin() }}
                  >
                    {t('pending.checkin')}
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'incoming' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={TITLE}>{t('incoming.heading')}</span>
                {incomingData?.upstream !== null && incomingData?.upstream !== undefined && (
                  <span style={MUTED}>{incomingData.upstream}</span>
                )}
                <span style={{ flex: 1 }} />
                <button
                  style={SMALL}
                  disabled={busy !== null || repo.upstream === null}
                  title={t('incoming.refreshHint')}
                  onClick={() =>{  setIncomingData(null) }}
                >
                  {t('toolbar.refresh')}
                </button>
                <button
                  style={SMALL}
                  disabled={busy !== null || repo.upstream === null}
                  onClick={() => { setIncomingData(null); confirmPull() }}
                >
                  {t('toolbar.pull')}
                </button>
              </div>
              {incomingData === null && <div style={MUTED}>{t('loading')}</div>}
              {incomingData !== null && incomingData.commits.length === 0 && <div style={MUTED}>{t('incoming.empty')}</div>}
              {incomingData?.commits.map(commit => (
                <div key={commit.id} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
                  <span style={{ width: 52, fontSize: 10, color: 'var(--dsw-alias-label-secondary)' }}>{commit.short}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {commit.subject}
                  </span>
                  <span style={MUTED}>{commit.author}</span>
                </div>
              ))}
              {incomingData !== null && incomingData.files.length > 0 && <div style={TITLE}>{t('incoming.files')}</div>}
              {incomingData?.files.map(file => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => { void openIncomingDiff(file.path) }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '1px 4px',
                    border: 'none',
                    borderRadius: 6,
                    background: incomingPath === file.path ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
                    color: 'var(--dsw-alias-label-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ width: 12, fontSize: 10, color: statusColor(file.status) }}>{file.status[0]?.toUpperCase() ?? 'M'}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                    {file.path}
                  </span>
                  <span style={{ color: 'var(--dsw-alias-state-success-primary)', fontSize: 11 }}>+{file.additions}</span>
                  <span style={{ color: 'var(--dsw-alias-state-error-primary)', fontSize: 11 }}>-{file.deletions}</span>
                </button>
              ))}
              {incomingFileDiff !== null && <DiffView text={incomingFileDiff.text} />}
            </div>
          )}

          {tab === 'compare' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <select
                  style={SELECT}
                  value={compareBase}
                  aria-label={t('compare.base')}
                  onChange={(event) => {
                    setCompareBase(event.target.value)
                    void loadComparison(event.target.value, compareHead, compareMode)
                  }}
                >
                  {refOptions.map(ref => <option key={`b:${ref}`} value={ref}>{ref.slice(0, 12)}</option>)}
                </select>
                <button
                  style={SMALL}
                  title={t('compare.swap')}
                  onClick={() => {
                    const nextBase = compareHead
                    const nextHead = compareBase
                    setCompareBase(nextBase)
                    setCompareHead(nextHead)
                    void loadComparison(nextBase, nextHead, compareMode)
                  }}
                >
                  ⇄
                </button>
                <select
                  style={SELECT}
                  value={compareHead}
                  aria-label={t('compare.head')}
                  onChange={(event) => {
                    setCompareHead(event.target.value)
                    void loadComparison(compareBase, event.target.value, compareMode)
                  }}
                >
                  {refOptions.map(ref => <option key={`h:${ref}`} value={ref}>{ref.slice(0, 12)}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <button
                  style={compareMode === 'merge-base' ? TAB_ACTIVE : TAB_BUTTON}
                  onClick={() => { setCompareMode('merge-base'); void loadComparison(compareBase, compareHead, 'merge-base') }}
                >
                  {t('compare.mergeBase')}
                </button>
                <button
                  style={compareMode === 'direct' ? TAB_ACTIVE : TAB_BUTTON}
                  onClick={() => { setCompareMode('direct'); void loadComparison(compareBase, compareHead, 'direct') }}
                >
                  {t('compare.direct')}
                </button>
                <span style={{ flex: 1 }} />
                {comparison !== null && (
                  <span style={MUTED}>{t('compare.summary', { commits: comparison.commits, files: comparison.files.length })}</span>
                )}
              </div>
              {comparison === null && <div style={MUTED}>{t('loading')}</div>}
              {comparison?.files.map(file => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => { void openCompareFile(file.path) }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '1px 4px',
                    border: 'none',
                    borderRadius: 6,
                    background: comparePath === file.path ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
                    color: 'var(--dsw-alias-label-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ width: 12, fontSize: 10, color: statusColor(file.status) }}>{file.status[0]?.toUpperCase() ?? 'M'}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                    {file.path}
                  </span>
                  <span style={{ color: 'var(--dsw-alias-state-success-primary)', fontSize: 11 }}>+{file.additions}</span>
                  <span style={{ color: 'var(--dsw-alias-state-error-primary)', fontSize: 11 }}>-{file.deletions}</span>
                </button>
              ))}
              {compareFileDiff !== null && <DiffView text={compareFileDiff.text} />}
            </div>
          )}

          {tab === 'tags' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={TITLE}>{t('tab.tags')}</span>
                <span style={{ flex: 1 }} />
                <button style={SMALL} disabled={busy !== null} onClick={() =>{  setTagsData(null) }}>{t('toolbar.refresh')}</button>
              </div>
              {tagsData === null && <div style={MUTED}>{t('loading')}</div>}
              {tagsData !== null && tagsData.length === 0 && <div style={MUTED}>{t('tags.empty')}</div>}
              {tagsData?.map(tag => (
                <div key={tag.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => { setSelected(tag.commit); setTab('commit') }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      gap: 6,
                      alignItems: 'center',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--dsw-alias-label-primary)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      padding: 0,
                    }}
                  >
                    <span style={{ fontSize: 11, color: 'var(--dsw-alias-brand-primary)' }}>{tag.name}</span>
                    <span style={{ ...MUTED, width: 52 }}>{tag.commit.slice(0, 7)}</span>
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                      {tag.subject}
                    </span>
                  </button>
                  <button
                    style={SMALL}
                    disabled={busy !== null}
                    onClick={() =>{  setConfirm({
                      text: t('confirm.deleteTag', { name: tag.name }),
                      run: () => { void deleteLabel(tag.name) },
                    }) }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'prs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={TITLE}>{t('tab.prs')}</span>
                <span style={{ flex: 1 }} />
                <button style={SMALL} onClick={() => { void reload() }}>{t('toolbar.refresh')}</button>
              </div>
              {prs.length === 0 && <div style={MUTED}>{t('prs.empty')}</div>}
              {prs.map(pr => (
                <div
                  key={`${pr.branch}#${pr.number}`}
                  style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, padding: '2px 4px' }}
                >
                  <span style={{ width: 42, flex: 'none', color: 'var(--dsw-alias-brand-primary)' }}>#{pr.number}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {pr.branch}
                  </span>
                  <span style={{ color: prColor(pr.checks) }}>{checksMark(pr.checks)}</span>
                  <span style={MUTED}>{pr.draft ? t('prs.draft') : pr.state}</span>
                  <span style={MUTED}>{pr.review}</span>
                  <a
                    href={pr.url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--dsw-alias-brand-primary)', textDecoration: 'none', fontSize: 11 }}
                  >
                    {t('prs.open')}
                  </a>
                </div>
              ))}
            </div>
          )}

          {tab === 'shelves' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <input
                  value={shelfName}
                  placeholder={t('shelves.name')}
                  onChange={(event) =>{  setShelfName(event.target.value) }}
                  style={{
                    flex: 1,
                    minWidth: 80,
                    padding: '3px 8px',
                    fontSize: 12,
                    borderRadius: 6,
                    border: '1px solid var(--dsw-alias-border-l1)',
                    background: 'var(--dsw-alias-bg-layer-1)',
                    color: 'var(--dsw-alias-label-primary)',
                  }}
                />
                <button
                  style={SMALL}
                  disabled={busy !== null || !dirty}
                  title={t('shelves.createUndoHint')}
                  onClick={() => { void shelveNow(false) }}
                >
                  {t('shelves.createUndo')}
                </button>
                <button
                  style={SMALL}
                  disabled={busy !== null || !dirty}
                  title={t('shelves.createKeepHint')}
                  onClick={() => { void shelveNow(true) }}
                >
                  {t('shelves.createKeep')}
                </button>
                <button style={SMALL} disabled={busy !== null} onClick={() =>{  setShelvesData(null) }}>
                  {t('toolbar.refresh')}
                </button>
                <button
                  style={SMALL}
                  disabled={busy !== null}
                  onClick={() => { void run('pushShelves', { kind: 'pushShelves' }).then(() =>{  setShelvesData(null) }) }}
                >
                  {t('shelves.push')}
                </button>
                <button
                  style={SMALL}
                  disabled={busy !== null}
                  onClick={() => { void run('pullShelves', { kind: 'pullShelves' }).then(() =>{  setShelvesData(null) }) }}
                >
                  {t('shelves.pull')}
                </button>
              </div>
              {shelvesData === null && <div style={MUTED}>{t('loading')}</div>}
              {shelvesData !== null && shelvesData.length === 0 && <div style={MUTED}>{t('shelves.empty')}</div>}
              {shelvesData?.map(shelf => (
                <div key={shelf.name} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: 'var(--dsw-alias-brand-primary)' }}>{shelf.name}</span>
                  <span style={{ ...MUTED, width: 48 }}>{shelf.commit.slice(0, 7)}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                    {shelf.subject}
                  </span>
                  <button style={SMALL} disabled={busy !== null} onClick={() => { void applyShelfNow(shelf.name) }}>
                    {t('shelves.apply')}
                  </button>
                  <button
                    style={SMALL}
                    disabled={busy !== null}
                    onClick={() =>{  setConfirm({
                      text: t('confirm.deleteShelf', { name: shelf.name }),
                      run: () => { void removeShelfNow(shelf.name) },
                    }) }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'github' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <span style={TITLE}>{t('github.title')}</span>
                <span style={{ flex: 1 }} />
                <button style={SMALL} disabled={busy !== null} onClick={() =>{  setGithubData(null) }}>
                  {t('toolbar.refresh')}
                </button>
              </div>
              {githubData === null && <div style={MUTED}>{t('loading')}</div>}
              {githubData !== null && !githubData.status.available && (
                <div style={MUTED}>{t('github.unavailable')}</div>
              )}
              {githubData !== null && githubData.status.available && !githubData.status.signedIn && renderSignInCard()}
              {githubData !== null && githubData.status.signedIn && (
                <>
                  <div style={{
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    fontSize: 12,
                    padding: '6px 10px',
                    border: '1px solid var(--dsw-alias-border-l1)',
                    borderRadius: 8,
                    background: 'var(--dsw-alias-bg-layer-1)',
                  }}>
                    <IconScmGithub size={14} />
                    {githubData.status.accounts.map(account => (
                      <span key={`${account.host}/${account.login}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span>{account.login}</span>
                        <span style={MUTED}>{account.host}</span>
                      </span>
                    ))}
                    <span style={{ flex: 1 }} />
                    <span style={MUTED}>{t('github.repoCount', { count: githubData.repos.length })}</span>
                    <button type="button" style={SMALL} onClick={() =>{  setShowSignIn(value => !value) }}>
                      {t('github.reauth')}
                    </button>
                  </div>
                  {showSignIn && renderSignInCard()}
                  {githubData.repos.length === 0 && <div style={MUTED}>{t('github.empty')}</div>}
                  {githubData.repos.map(repo => (
                    <div key={repo.name} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={repo.url}>
                        {repo.name}
                      </span>
                      {repo.private && <span style={{ ...COUNT_BADGE }}>{t('github.private')}</span>}
                      {repo.branch !== null && <span style={MUTED}>{repo.branch}</span>}
                      <button
                        type="button"
                        style={SMALL}
                        disabled={busy !== null}
                        onClick={() =>{  cloneAndSwitch(repo) }}
                      >
                        {t('github.clone')}
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {tab === 'changesets' && (() => {
            const needle = changesetFilter.trim().toLowerCase()
            const source = deepResults ?? snapshot.commits
            const rows = needle.length === 0
              ? source
              : source.filter(commit => `${commit.short} ${commit.subject} ${commit.author} ${commit.refs.join(' ')}`.toLowerCase().includes(needle))
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <button
                    style={SMALL}
                    disabled={busy !== null || changesetFilter.trim().length === 0}
                    onClick={() => { void runSearch() }}
                  >
                    {t('changesets.searchAll')}
                  </button>
                  {deepResults !== null && (
                    <button style={SMALL} onClick={() => { setDeepResults(null); setDeepLabel(null) }}>
                      {t('changesets.clear')}
                    </button>
                  )}
                  {deepLabel !== null && (
                    <span style={{ ...MUTED, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {t('changesets.resultsFor', { query: deepLabel })}
                    </span>
                  )}
                </div>
                <input
                  value={changesetFilter}
                  placeholder={t('changesets.filter')}
                  onChange={(event) =>{  setChangesetFilter(event.target.value) }}
                  style={{
                    padding: '3px 8px',
                    fontSize: 12,
                    borderRadius: 6,
                    border: '1px solid var(--dsw-alias-border-l1)',
                    background: 'var(--dsw-alias-bg-layer-1)',
                    color: 'var(--dsw-alias-label-primary)',
                  }}
                />
                {rows.length === 0 && <div style={MUTED}>{t('changesets.empty')}</div>}
                {rows.map(commit => (
                  <div
                    key={commit.id}
                    data-changeset={commit.id}
                    aria-current={commit.id === selected}
                    style={{
                      display: 'flex',
                      gap: 6,
                      alignItems: 'baseline',
                      padding: '1px 2px',
                      borderRadius: 4,
                      background: commit.id === selected ? 'var(--dsw-alias-bg-layer-2)' : undefined,
                    }}
                  >
                    <span style={{ width: 50, fontSize: 10, color: 'var(--dsw-alias-brand-primary)' }}>{commit.short}</span>
                    <button
                      type="button"
                      onClick={() => { setSelected(commit.id); setTab('commit'); revealCommit(commit.id) }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--dsw-alias-label-primary)',
                        textAlign: 'left',
                        cursor: 'pointer',
                        padding: 0,
                        fontSize: 12,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {commit.subject}
                    </button>
                    <span style={{ ...MUTED, maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {commit.author}
                    </span>
                  </div>
                ))}
              </div>
            )
          })()}

          {tab === 'blame' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={TITLE}>{blameData?.path ?? t('tab.blame')}</span>
                <span style={{ flex: 1 }} />
                {blameData !== null && (
                  <button style={SMALL} disabled={busy !== null} onClick={() => { void showFileHistory(blameData.path) }}>
                    {t('blame.history')}
                  </button>
                )}
                {blameData !== null && workspaceHead !== null && blameData.revision !== workspaceHead && (
                  <button
                    style={SMALL}
                    title={t('blame.atHeadHint')}
                    disabled={busy !== null}
                    onClick={() => { void openBlame(blameData.path, workspaceHead) }}
                  >
                    {t('blame.atHead')}
                  </button>
                )}
                {blameData !== null && <span data-blame-revision={blameData.revision} style={MUTED}>{blameData.revision.slice(0, 7)}</span>}
              </div>
              {blameData === null && blameError === null && <div style={MUTED}>{t('loading')}</div>}
              {blameData === null && blameError !== null && <div style={MUTED}>{blameError}</div>}
              {blameData !== null && blameData.lines.length === 0 && <div style={MUTED}>{t('blame.empty')}</div>}
              {blameData !== null && blameGroups(blameData).map(group => (
                <div
                  key={`${group.commit}:${group.lines[0]?.line ?? 0}`}
                  data-blame-group={group.commit}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    borderLeft: `3px solid ${authorColor(group.author)}`,
                    paddingLeft: 6,
                    marginBottom: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0' }}>
                    <button
                      type="button"
                      title={t('blame.openCommitHint')}
                      onClick={() => { setSelected(group.commit); setTab('commit') }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        cursor: 'pointer',
                        fontSize: 10,
                        color: 'var(--dsw-alias-brand-primary)',
                      }}
                    >
                      {group.short}
                    </button>
                    <span style={{ fontSize: 10, color: 'var(--dsw-alias-label-primary)' }}>{group.author}</span>
                    <span style={{ fontSize: 10, color: 'var(--dsw-alias-label-secondary)' }}>
                      {new Date(group.time).toLocaleDateString()}
                    </span>
                    <span style={{ flex: 1 }} />
                    <button
                      style={SMALL}
                      title={t('blame.parentHint')}
                      disabled={busy !== null}
                      onClick={() => { void openBlameParent(blameData.path, group.commit) }}
                    >
                      {t('blame.parent')}
                    </button>
                  </div>
                  {group.lines.map(line => (
                    <button
                      key={line.line}
                      type="button"
                      title={`${line.author} · ${new Date(line.time).toLocaleString()}`}
                      onClick={() => { setSelected(line.commit); setTab('commit') }}
                      style={{
                        display: 'flex',
                        gap: 6,
                        alignItems: 'baseline',
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--dsw-alias-label-primary)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        padding: '0 2px',
                      }}
                    >
                      <span style={{ width: 32, textAlign: 'right', fontSize: 10, color: 'var(--dsw-alias-label-secondary)' }}>{line.line}</span>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'pre', fontFamily: 'monospace', fontSize: 11 }}>
                        {line.text}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
              {blameData !== null && blameData.truncated && <div style={MUTED}>{t('detail.truncated')}</div>}
            </div>
          )}

          {tab === 'commit' && (detail === null
            ? <div style={{ padding: 12, ...MUTED }}>{t('detail.empty')}</div>
            : <CommitDetail
              detail={detail}
              t={t}
              patchOpen={patchOpen}
              onPatchOpenChange={updatePatchOpen}
              onBranch={() =>{  setDraft({ name: '', from: detail.id, label: detail.short }) }}
              onCompare={() => { void openCompare(detail.id, 'HEAD') }}
              onTag={() =>{  setTagDraft({ target: detail.id, label: detail.short, name: '' }) }}
              onBlame={(path) => { void openBlame(path, detail.id) }}
              comments={comments}
              onAddComment={(body, anchor) => { void addComment(body, anchor) }}
              onDeleteComment={(id) => { void removeComment(id) }}
              onPushNotes={() => { void run('pushNotes', { kind: 'pushReviewNotes' }) }}
              onPullNotes={() => { void run('pullNotes', { kind: 'pullReviewNotes' }) }}
              onPublish={() => { void publish(detail.id) }}
              onCherryPick={() =>{  setConfirm({
                text: t('confirm.cherryPick', { commit: detail.short }),
                run: () => { void run('cherryPick', { kind: 'cherryPick', commit: detail.id }) },
              }) }}
            />)}
        </div>
      </div>
    </div>
  )
}

/**
 * Build the plotted lanes from the listed branches: the current branch first,
 * then the most recently committed local branches, then remote-only branches.
 * @param snapshot - loaded checkout.
 * @returns lanes in display order.
 */
function buildLanes(snapshot: ScmSnapshot, focus: string | null): readonly Lane[] {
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
function shortName(name: string): string {
  const cut = name.indexOf('/')
  return cut === -1 ? name : name.slice(cut + 1)
}

/**
 * Collect the authors of the loaded commits, most recently active first.
 * @param snapshot - loaded checkout.
 * @returns up to six authors.
 */
function collectAuthors(snapshot: ScmSnapshot): readonly { name: string; email: string; time: number; count: number }[] {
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
 * Initials of one author name.
 * @param name - display name.
 * @returns up to two characters.
 */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(part => part.length > 0)
  const first = parts[0]
  if (first === undefined) return '?'
  const second = parts[1]
  if (second === undefined) return first.slice(0, 2)
  return `${first[0] ?? ''}${second[0] ?? ''}`
}

/**
 * Relative time of one commit, in the reader's locale.
 * @param time - epoch milliseconds.
 * @returns a short relative string.
 */
function relative(time: number): string {
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  const diff = time - Date.now()
  const minutes = Math.round(diff / 60_000)
  if (Math.abs(minutes) < 60) return format.format(minutes, 'minute')
  const hours = Math.round(diff / 3_600_000)
  if (Math.abs(hours) < 24) return format.format(hours, 'hour')
  return format.format(Math.round(diff / 86_400_000), 'day')
}

/** Detail column of one commit. */
function CommitDetail({
  detail, t, patchOpen, onPatchOpenChange, comments, onBranch, onCompare, onTag, onBlame, onCherryPick,
  onAddComment, onDeleteComment, onPushNotes, onPullNotes, onPublish,
}: {
  readonly detail: ScmCommitDetail
  readonly t: ScmViewProps['t']
  readonly patchOpen: boolean
  readonly onPatchOpenChange: (open: boolean) => void
  readonly comments: readonly ScmReviewComment[]
  readonly onBranch: () => void
  readonly onCompare: () => void
  readonly onTag: () => void
  readonly onBlame: (path: string) => void
  readonly onCherryPick: () => void
  readonly onAddComment: (body: string, anchor: ScmCommentAnchor | null) => void
  readonly onDeleteComment: (id: string) => void
  readonly onPushNotes: () => void
  readonly onPullNotes: () => void
  readonly onPublish: () => void
}): ReactNode {
  const [draft, setDraft] = useState('')
  const [anchor, setAnchor] = useState<ScmCommentAnchor | null>(null)
  const [commentFilter, setCommentFilter] = useState('')
  const [highlight, setHighlight] = useState<ScmCommentAnchor | null>(null)

  useEffect(() => {
    if (highlight === null) return
    const target = document.getElementById(lineId(highlight.path, highlight.side, highlight.line))
    target?.scrollIntoView({ block: 'center' })
  }, [highlight])
  const lines = detail.patch.split(/\r?\n/)
  const shown = lines.slice(0, 400).join('\n')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{detail.subject}</div>
      <div style={MUTED}>{detail.short} · {new Date(detail.time).toLocaleString()}</div>
      <div style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
        <span style={{ width: 8, height: 8, borderRadius: 4, background: authorColor(detail.email) }} />
        {detail.author}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button style={SMALL} onClick={onBranch}>{t('detail.branchHere')}</button>
        <button style={SMALL} onClick={onCompare}>{t('detail.compareHere')}</button>
        <button style={SMALL} onClick={onTag}>{t('tags.create')}</button>
        <button style={SMALL} onClick={onCherryPick}>{t('detail.cherryPick')}</button>
      </div>
      {detail.body.length > 0 && <div style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{detail.body}</div>}
      <Section id="files" title={`${t('detail.files')} (${detail.files.length})`}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {detail.files.map(file => (
            <div key={file.path} style={{ display: 'flex', gap: 6, fontSize: 12 }}>
              <button
                type="button"
                onClick={() =>{  onBlame(file.path) }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--dsw-alias-label-primary)',
                  textAlign: 'left',
                  cursor: 'pointer',
                  padding: 0,
                  fontSize: 12,
                }}
              >
                {file.path}
              </button>
              <span style={{ color: 'var(--dsw-alias-state-success-primary)' }}>+{file.additions}</span>
              <span style={{ color: 'var(--dsw-alias-state-error-primary)' }}>-{file.deletions}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section
        id="review"
        title={`${t('review.title')} (${comments.length})`}
        actions={<>
          <button style={SMALL} onClick={onPullNotes}>{t('review.pull')}</button>
          <button style={SMALL} onClick={onPushNotes}>{t('review.push')}</button>
          <button
            style={SMALL}
            disabled={comments.every(comment => comment.anchor === undefined || comment.anchor === null)}
            onClick={onPublish}
          >
            {t('review.publish')}
          </button>
        </>}
      >
        {comments.length > 1 && (
          <input
            value={commentFilter}
            placeholder={t('review.filter')}
            onChange={(event) =>{  setCommentFilter(event.target.value) }}
            style={{
              padding: '2px 8px',
              fontSize: 11,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
        )}
        {comments
          .filter((comment) => {
            const needle = commentFilter.trim().toLowerCase()
            if (needle.length === 0) return true
            const anchorText = comment.anchor === undefined || comment.anchor === null ? '' : comment.anchor.path
            return `${comment.author} ${comment.body} ${anchorText}`.toLowerCase().includes(needle)
          })
          .map(comment => (
            <div key={comment.id} style={{ display: 'flex', gap: 6, fontSize: 12, alignItems: 'flex-start' }}>
              {(comment.anchor !== undefined && comment.anchor !== null) && (
                <button
                  type="button"
                  title={t('review.jump')}
                  style={{
                    ...MUTED,
                    flex: 'none',
                    fontSize: 10,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                  onClick={() => {
                    const target = comment.anchor
                    if (target !== undefined && target !== null) setHighlight(target)
                  }}
                >
                  {comment.anchor.path}:{comment.anchor.line}
                </button>
              )}
              <span style={{ color: 'var(--dsw-alias-brand-primary)', flex: 'none' }}>{comment.author}</span>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'pre-wrap' }}>{comment.body}</span>
              <button style={SMALL} title={t('review.delete')} onClick={() =>{  onDeleteComment(comment.id) }}>×</button>
            </div>
          ))}
        {anchor !== null && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
            <span style={{ color: 'var(--dsw-alias-brand-primary)' }}>{anchor.path}:{anchor.line} ({anchor.side})</span>
            <button style={SMALL} onClick={() =>{  setAnchor(null) }}>{t('toolbar.close')}</button>
          </div>
        )}
        <div style={{ display: 'flex', gap: 4 }}>
          <input
            value={draft}
            placeholder={anchor === null ? t('review.placeholder') : `${anchor.path}:${anchor.line}`}
            onChange={(event) =>{  setDraft(event.target.value) }}
            style={{
              flex: 1,
              minWidth: 0,
              padding: '3px 8px',
              fontSize: 12,
              borderRadius: 6,
              border: '1px solid var(--dsw-alias-border-l1)',
              background: 'var(--dsw-alias-bg-layer-1)',
              color: 'var(--dsw-alias-label-primary)',
            }}
          />
          <button
            style={SMALL}
            disabled={draft.trim().length === 0}
            onClick={() => {
              const body = draft.trim()
              if (body.length === 0) return
              setDraft('')
              onAddComment(body, anchor)
              setAnchor(null)
            }}
          >
            {t('review.add')}
          </button>
        </div>
      </Section>
      <Section id="patch" title={t('detail.patch')} open={patchOpen} onOpenChange={onPatchOpenChange}>
        {detail.patchTruncated && <div style={MUTED}>{t('detail.truncated')}</div>}
        <DiffView text={shown} onComment={(path, side, line) =>{  setAnchor({ path, side, line }) }} highlight={highlight} />
      </Section>
    </div>
  )
}

/**
 * Mark for one rolled-up check state.
 * @param checks - rolled-up check state.
 * @returns the single-character mark.
 */
function checksMark(checks: ScmBranchPr['checks']): string {
  switch (checks) {
    case 'success': return '✓'
    case 'failure': return '✕'
    case 'pending': return '…'
    default: return '·'
  }
}

/**
 * Locale key of one pending change's porcelain-style letter.
 * @param status - change kind.
 * @returns the letter's locale key.
 */
function statusLetterKey(status: ScmChange['status']): ScmPanelKey {
  switch (status) {
    case 'added': return 'status.letter.added'
    case 'deleted': return 'status.letter.deleted'
    case 'renamed': return 'status.letter.renamed'
    case 'untracked': return 'status.letter.untracked'
    case 'conflicted': return 'status.letter.conflicted'
    default: return 'status.letter.modified'
  }
}

/**
 * Theme color of one pending change.
 * @param status - change kind.
 * @returns a CSS color.
 */
function statusColor(status: ScmChange['status']): string {
  if (status === 'added' || status === 'untracked') return 'var(--dsw-alias-state-success-primary)'
  if (status === 'deleted' || status === 'conflicted') return 'var(--dsw-alias-state-error-primary)'
  return 'var(--dsw-alias-state-warn-primary)'
}

/**
 * Plastic item kind one conflicted path falls under, which decides the actions its row offers.
 * @param conflict - unmerged path of the checkout.
 * @returns the item kind.
 */
function conflictGroup(conflict: ScmConflict): 'change' | 'add' | 'delete' | 'move' {
  if (conflict.move !== null) return 'move'
  if (conflict.kind === 'both-deleted' || conflict.kind.startsWith('deleted')) return 'delete'
  if (conflict.kind.includes('added')) return 'add'
  return 'change'
}

/**
 * Color of one change request badge.
 * @param checks - rolled-up check state.
 * @returns a CSS color.
 */
function prColor(checks: ScmBranchPr['checks']): string {
  if (checks === 'failure') return 'var(--dsw-alias-state-error-primary)'
  if (checks === 'success') return 'var(--dsw-alias-state-success-primary)'
  if (checks === 'pending') return 'var(--dsw-alias-state-warn-primary)'
  return 'var(--dsw-alias-brand-primary)'
}

/**
 * Read one stored numeric preference.
 * @param key - storage key.
 * @param fallback - value used when nothing valid is stored.
 * @param max - exclusive upper bound.
 * @returns the stored value or the fallback.
 */
function readNumber(key: string, fallback: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key)
    const value = raw === null ? Number.NaN : Number.parseInt(raw, 10)
    return Number.isInteger(value) && value >= 0 && value < max ? value : fallback
  } catch {
    return fallback
  }
}

/**
 * One collapsible detail section; uncontrolled open state persists in the browser.
 * @param props - section identity, title, optional disclosure state, header actions, and content.
 * @returns the section.
 */
function Section({ id, title, open: controlledOpen, onOpenChange, actions, children }: {
  readonly id: string
  readonly title: string
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly actions?: ReactNode
  readonly children: ReactNode
}): ReactNode {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(() => readBool(`dsh.scm.section.${id}`, true))
  const open = controlledOpen ?? uncontrolledOpen
  useEffect(() => {
    if (controlledOpen === undefined) writePref(`dsh.scm.section.${id}`, String(open))
  }, [id, open, controlledOpen])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          onClick={() => {
            if (onOpenChange !== undefined) onOpenChange(!open)
            else setUncontrolledOpen(value => !value)
          }}
          style={{ ...TITLE, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
        >
          {open ? '▾' : '▸'} {title}
        </button>
        <span style={{ flex: 1 }} />
        {actions}
      </div>
      {open ? children : null}
    </div>
  )
}

/**
 * Read one stored boolean preference.
 * @param key - storage key.
 * @param fallback - value used when nothing is stored.
 * @returns the stored value or the fallback.
 */
function readBool(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? fallback : raw !== 'false'
  } catch {
    return fallback
  }
}

/**
 * Read the stored branch scope.
 * @param key - storage key.
 * @returns the stored scope, defaulting to every branch.
 */
function readScope(key: string): 'all' | 'local' | 'remote' {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === 'local' || raw === 'remote' ? raw : 'all'
  } catch {
    return 'all'
  }
}

/**
 * Read the stored graph orientation.
 * @param key - storage key.
 * @returns the stored orientation, defaulting to the horizontal branch explorer.
 */
function readOrientation(key: string): 'horizontal' | 'vertical' {
  try {
    return window.localStorage.getItem(key) === 'vertical' ? 'vertical' : 'horizontal'
  } catch {
    return 'horizontal'
  }
}

/**
 * Store one view preference, ignoring a browser that refuses storage.
 * @param key - storage key.
 * @param value - value to store.
 */
function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Private-mode storage refuses writes; the preference simply does not persist.
  }
}
