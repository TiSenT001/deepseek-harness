/** The version-control view: branch lanes on horizontal or vertical timelines, commit detail, and writes. */

import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  ScmAction, ScmBlame, ScmBranchApplication, ScmBranchPr, ScmCommentAnchor, ScmCommit, ScmCommitDetail, ScmComparison,
  ScmConflict, ScmFileDiff, ScmGithubRepo, ScmGithubStatus, ScmIncoming, ScmMergePreview, ScmOperation, ScmPublishResult,
  ScmChangeRequestDetail, ScmReviewComment, ScmShelf, ScmSnapshotResult, ScmTag, ScmWorkspaceList,
} from '@deepseek-ai/dsh-scm/types'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import { graphGeometry } from './layout.ts'
import { BranchExplorer } from './BranchExplorer.tsx'
import { DETAIL, MUTED, ROOT, SMALL, TOOLBAR } from './styles.ts'
import { readBool, readNumber, readOrientation, readScope, writePref } from './prefs.ts'
import { CommitPane } from './panes/CommitPane.tsx'
import { GraphStage } from './graph/GraphStage.tsx'
import { buildBranchLink, buildSyncLinks } from './graph/links.ts'
import type { GraphLinkGeometry } from './graph/links.ts'
import { GraphToolbar } from './graph/GraphToolbar.tsx'
import { ConflictPanel } from './panels/ConflictPanel.tsx'
import { TopToolbar } from './components/TopToolbar.tsx'
import { WorkspaceSwitcher } from './components/WorkspaceSwitcher.tsx'
import { AuthorsStrip } from './components/AuthorsStrip.tsx'
import { DetailToolbar } from './components/DetailToolbar.tsx'
import { ConfirmBar, NoticeBar } from './components/StatusBars.tsx'
import { DraftBars } from './components/DraftBars.tsx'
import { DetailExtras } from './components/DetailExtras.tsx'
import { DetailMore } from './components/DetailMore.tsx'
import { DetailMain } from './components/DetailMain.tsx'
import { TAB_ICONS } from './components/tab-icons.tsx'
import { branchMenuItems as branchMenuEntries, tabMenuItems as tabMenuEntries } from './components/menus.tsx'
import { buildMenuItems } from './components/branch-menu.tsx'
import type { ConfirmState } from './components/StatusBars.tsx'
import { useGithub } from './hooks/useGithub.ts'
import { useScmSnapshot } from './hooks/useScmSnapshot.ts'
import { useSelection } from './hooks/useSelection.ts'
import { useDraftState } from './hooks/useDraftState.ts'
import { usePatchNavigation } from './hooks/usePatchNavigation.ts'
import { useMeasuredWidth } from './hooks/useMeasuredWidth.ts'
import { useBranchPane } from './hooks/useBranchPane.ts'
import { useScmActions } from './hooks/useScmActions.ts'
import { usePendingActions } from './hooks/usePendingActions.ts'
import { useMergeSyncActions } from './hooks/useMergeSyncActions.ts'
import { useBlameActions } from './hooks/useBlameActions.ts'
import { useShelfActions } from './hooks/useShelfActions.ts'
import { useCompareActions } from './hooks/useCompareActions.ts'
import { useLabelActions } from './hooks/useLabelActions.ts'
import { useReviewActions } from './hooks/useReviewActions.ts'
import { useWorkspaceActions } from './hooks/useWorkspaceActions.ts'
import { useDetailLoaders } from './hooks/useDetailLoaders.ts'
import { useGraphSelection } from './hooks/useGraphSelection.ts'
import { useGraphDerivations } from './hooks/useGraphDerivations.ts'
import { hasPatchChanges } from './model.ts'
import { useGraphModel } from './hooks/useGraphModel.ts'
import { useSearchActions } from './hooks/useSearchActions.ts'
import { useLaneActions } from './hooks/useLaneActions.ts'
import { useMenuActions } from './hooks/useMenuActions.ts'
import { useSyncDraft } from './hooks/useSyncDraft.ts'
import { useBranchCheckoutActions } from './hooks/useBranchCheckoutActions.ts'
import { ZOOM_STEPS } from './zoom.ts'
import type { GraphOperation } from './graph/GraphCanvas.tsx'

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
    ignoreWhitespace: boolean,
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
  /** Read the change request that heads the checked-out branch. */
  changeRequest: (signal: AbortSignal) => Promise<RemoteResult<ScmChangeRequestDetail | null>>
  /** Check out a branch into a second working copy. */
  applyBranch: (branch: string, signal: AbortSignal) => Promise<RemoteResult<ScmBranchApplication>>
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

const PAD_X = 24
const PAD_Y = 16



/** One plotted lane shared by the explorer, graph, and fixed labels. */

/** The latest ref operation highlighted independently of commit topology. */

/** One point in the commit graph's SVG coordinate system. */

/**
 * Draw a ref-operation line with visible clearance around both endpoints.
 * @param from - operation source.
 * @param to - operation destination.
 * @param startGap - preferred source clearance in pixels.
 * @param endGap - preferred arrow-tip clearance in pixels.
 * @returns a straight SVG path, or null when both points coincide.
 */

/**
 * Render the panel of one Session's checkout.
 * @param props - registration props of the Conversation View.
 * @returns the panel.
 */
export function ScmView({
  load, loadCommit, preview, previewInto, fileDiff, incoming, incomingDiff, compare, compareFile, tags, blame, shelves, shelve, unshelve,
  removeShelf, pullRequests, changeRequest, applyBranch, githubStatus, githubLogin, githubRepos, cloneRepo, searchCommits, fileHistory, reviewComments,
  addReviewComment, deleteReviewComment, publishReview, workspaces, switchWorkspace, act, t,
}: ScmViewProps): ReactNode {
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [filter, setFilter] = useState('')
  const [switcher, setSwitcher] = useState<ScmWorkspaceList | null>(null)
  const [incomingData, setIncomingData] = useState<ScmIncoming | null>(null)
  const [incomingPath, setIncomingPath] = useState<string | null>(null)
  const [incomingFileDiff, setIncomingFileDiff] = useState<ScmFileDiff | null>(null)
  const [compareBase, setCompareBase] = useState('HEAD')
  const [compareHead, setCompareHead] = useState('HEAD')
  const [compareMode, setCompareMode] = useState<'merge-base' | 'direct'>('merge-base')
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(() => readBool('dsh.scm.ignoreWhitespace', false))
  const [comparison, setComparison] = useState<ScmComparison | null>(null)
  const [comparePath, setComparePath] = useState<string | null>(null)
  const [compareFileDiff, setCompareFileDiff] = useState<ScmFileDiff | null>(null)
  const [tagsData, setTagsData] = useState<readonly ScmTag[] | null>(null)
  const [blameData, setBlameData] = useState<ScmBlame | null>(null)
  /** Failure of the last blame request; null while one is loading or after success. */
  const [blameError, setBlameError] = useState<string | null>(null)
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
  /** Measured width of the branch/commit row; 0 until the row mounts. */
  const detailRef = useRef<HTMLDivElement>(null)
  const detailToolbarRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number; captured: boolean } | null>(null)
  const [lanesOpen, setLanesOpen] = useState(() => readBool('dsh.scm.lanesOpen', true))
  const [prs, setPrs] = useState<readonly ScmBranchPr[]>([])
  const [crDetail, setCrDetail] = useState<ScmChangeRequestDetail | null>(null)
  const [comments, setComments] = useState<readonly ScmReviewComment[]>([])
  const [zoomIndex, setZoomIndex] = useState(() => readNumber('dsh.scm.zoom', 2, ZOOM_STEPS.length))
  const [deepResults, setDeepResults] = useState<readonly ScmCommit[] | null>(null)
  const [deepLabel, setDeepLabel] = useState<string | null>(null)
  const [diff, setDiff] = useState<ScmFileDiff | null>(null)
  const [diffPath, setDiffPath] = useState<string | null>(null)
  const [pendingMessage, setPendingMessage] = useState('')
  /** Lane at the graph viewport center; separate from the explicitly selected branch. */
  /** Commit whose branch-head chip is shown; labels stay off the graph until hovered. */
  /** Hide merge commits so merge-heavy histories stay readable. */
  const [hideMerges, setHideMerges] = useState(() => readBool('dsh.scm.hideMerges', false))
  const [recent, setRecent] = useState<string | null>(null)
  const [graphOperation, setGraphOperation] = useState<GraphOperation | null>(null)
  const alive = useRef(true)
  const graphArrowId = useId()
  const { snapshot, reload } = useScmSnapshot({ load, alive })
  const { run } = useScmActions({
    act, t, alive, reload, snapshot,
    begin: label => { setBusy(label) },
    end: () => { setBusy(null) },
    notify: (ok, text) => { setNotice({ ok, text }) },
    clearConfirm: () => { setConfirm(null) },
    setGraphOperation: value => { setGraphOperation(value) },
    setRecent: value => { setRecent(value) },
  })
  const {
    selected, setSelected, detail, setDetail, tab, setTab, laneKey, setLaneKey, viewportLaneKey, setViewportLaneKey,
    hoverHead, setHoverHead, menu, setMenu, tabMenuOpen, setTabMenuOpen, branchMenuOpen, setBranchMenuOpen,
    scopeMenuOpen, setScopeMenuOpen, syncMenuOpen, setSyncMenuOpen,
  } = useSelection({ loadCommit, alive })
  const { openDiff, toggleStage, checkin } = usePendingActions({
    fileDiff,
    alive,
    run,
    pendingMessage,
    setPendingMessage,
    setDiff,
    setDiffPath,
    setTab,
    setSelected,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })
  const { scrollToChange, updatePatchOpen } = usePatchNavigation({
    detailRef,
    toolbarRef: detailToolbarRef,
    tab,
    detail,
    patchOpen,
    setPatchOpen,
  })
  const {
    draft, setDraft, mergeDraft, setMergeDraft, syncDraft, setSyncDraft,
    tagDraft, setTagDraft, renameDraft, setRenameDraft, customPath, setCustomPath,
  } = useDraftState()
  const { rowWidth, measureRow } = useMeasuredWidth()
  // Conflicts come from the checkout itself, so reopening the panel still offers the resolve actions.
  const conflicts: readonly ScmConflict[] = snapshot !== null && snapshot.ok ? snapshot.conflicts : []

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])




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


  // The changesets list follows the graph selection: reveal the matching row.
  useEffect(() => {
    if (tab !== 'changesets' || selected === null) return
    const row = detailRef.current?.querySelector<HTMLElement>(`[data-changeset="${selected}"]`)
    row?.scrollIntoView({ block: 'nearest' })
  }, [tab, selected, changesetFilter])


  useEffect(() => {
    if (graphOperation === null) return
    const timer = window.setTimeout(() =>{  setGraphOperation(null) }, 30_000)
    return () =>{  window.clearTimeout(timer) }
  }, [graphOperation])


  const data = snapshot !== null && snapshot.ok ? snapshot : null
  const changes = data?.changes ?? []
  const recentBranch = graphOperation?.kind === 'createBranch' ? graphOperation.name : null

  useEffect(() => {
    setGraphOperation(null)
  }, [data?.repo.root])

  const { lanes, timeline, hoveredMergeX } = useGraphModel({
    data, recentBranch, laneScope, filter, hideMerges, hoverHead,
  })
  const { headsByCommit, currentHeads, authors, refOptions } = useGraphDerivations({ lanes, data, selected })

  /**
   * Track the branch/commit row width. A callback ref keeps the observer attached
   * across the loading and loaded renders instead of firing once before the row exists.
   */

  const { floatingBranches, narrowBranchesOpen, setNarrowBranchesOpen, branchesVisible } = useBranchPane(rowWidth, lanesOpen)


  /** Column of the hovered merge commit, used to light up the branches it pulled in. */

  const repoRoot = data === null ? null : data.repo.root
  useDetailLoaders({
    alive, tab, snapshot, repoRoot, selected,
    incomingData, setIncomingData, tagsData, setTagsData, shelvesData, setShelvesData,
    setPrs, setComments, incoming, tags, shelves, pullRequests, reviewComments,
  })

  useEffect(() => {
    if (tab !== 'prs') return
    const controller = new AbortController()
    void changeRequest(controller.signal).then((result) => {
      if (alive.current && result.ok) setCrDetail(result.value)
    })
    return () => { controller.abort() }
  }, [tab, changeRequest, alive])

  const github = useGithub({
    t,
    alive,
    active: tab === 'github',
    githubStatus,
    githubRepos,
    githubLogin,
    cloneRepo,
    switchWorkspace,
    reload: () => { void reload() },
    setBusy,
    notify: (ok, text) => { setNotice({ ok, text }) },
    confirm: (text, run) => { setConfirm({ text, run }) },
  })
  const {
    githubAuth, githubData, setGithubData, token, setToken, showSignIn, setShowSignIn, signingIn, signIn, cloneAndSwitch,
  } = github

  useEffect(() => { writePref('dsh.scm.zoom', String(zoomIndex)) }, [zoomIndex])
  useEffect(() => { writePref('dsh.scm.lanesOpen', String(lanesOpen)) }, [lanesOpen])
  useEffect(() => { writePref('dsh.scm.orientation', orientation) }, [orientation])
  useEffect(() => { writePref('dsh.scm.detailOpen', String(detailOpen)) }, [detailOpen])
  useEffect(() => { writePref('dsh.scm.detailWidth', String(detailWidth)) }, [detailWidth])
  useEffect(() => { writePref('dsh.scm.laneScope', laneScope) }, [laneScope])
  useEffect(() => { writePref('dsh.scm.ignoreWhitespace', String(ignoreWhitespace)) }, [ignoreWhitespace])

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

  const { switchTo, openWorkspaces } = useWorkspaceActions({
    t, alive, switchWorkspace, workspaces, switcher, setSwitcher, setConfirm, setSyncDraft, setSyncMenuOpen, setBusy,
    reload,
    notify: (ok, text) => { setNotice({ ok, text }) },
    caches: {
      setIncomingData, setTagsData, setShelvesData, setComparison, setComparePath, setCompareFileDiff,
      setBlameData, setBlameError, setSelected, setDetail, setDiff, setDiffPath, setDeepResults, setDeepLabel,
      setLaneKey, setViewportLaneKey, setComments, setTab,
    },
  })

  const { openIncomingDiff, loadComparison, openCompare, openCompareFile } = useCompareActions({
    alive, compare, compareFile, incomingDiff, compareBase, compareHead, compareMode, ignoreWhitespace,
    setComparison, setComparePath, setCompareFileDiff, setCompareBase, setCompareHead,
    setIncomingPath, setIncomingFileDiff, setTab,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })

  const { openBlame, openBlameParent, showFileHistory } = useBlameActions({
    t, alive, blame, loadCommit, fileHistory, setBusy, setTab, setBlameData, setBlameError, setDeepResults, setDeepLabel,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })

  const { runSearch } = useSearchActions({
    alive, changesetFilter, searchCommits, setDeepResults, setDeepLabel,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })


  const { addComment, removeComment, publish } = useReviewActions({
    t, alive, selected, addReviewComment, deleteReviewComment, publishReview, setComments, setBusy,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })

  /** Shelve everything, then switch when shelving kept no remainder. */
  const { requestBranchCheckout, rename } = useBranchCheckoutActions({
    t, alive, current, dirty, run, shelve, setBusy, setShelvesData, setConfirm,
    renameDraft, setRenameDraft,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })

  const { syncTargets, openSyncDraft } = useSyncDraft({
    t, repo, current, remoteBranches, setConfirm, setSyncMenuOpen, setSyncDraft,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })

  const menuItems = (): readonly MenuEntry[] =>
    buildMenuItems({ t, current, prs, lanes, branches: snapshot.branches, commits: snapshot.commits, menu })

  const { createLabel, deleteLabel } = useLabelActions({
    t, run, tagDraft, setTagDraft, setTagsData,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })

  const { shelveNow, applyShelfNow, removeShelfNow } = useShelfActions({
    t, alive, shelve, unshelve, removeShelf, shelfName, setShelfName, setShelvesData, setBusy, reload,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })


  const { beginMerge, beginMergeInto, confirmPull, confirmPush } = useMergeSyncActions({
    t, alive, repo, current, preview, previewInto, run,
    setBusy, setConfirm, setSyncDraft, setSyncMenuOpen,
    openSyncDraft,
    notify: (ok, text) => { setNotice({ ok, text }) },
  })

  const applyToWorkspace = async (name: string): Promise<void> => {
    const result = await applyBranch(name, new AbortController().signal)
    if (!alive.current) return
    if (!result.ok) {
      setNotice({ ok: false, text: result.error.message })
      return
    }
    if (!result.value.ok) {
      setNotice({ ok: false, text: result.value.message })
      return
    }
    await switchTo(result.value.path)
  }

  const { chooseLaneAction } = useLaneActions({
    t, current, prs, run, requestBranchCheckout, beginMerge, beginMergeInto, openSyncDraft, openCompare,
    setConfirm, setRenameDraft, setDraft, setTagDraft, setLaneScope, setFilter, applyToWorkspace,
  })

  const { chooseMenu, chooseBranchMenu } = useMenuActions({
    t, dirty, run, menu, setMenu, lanes, commits: snapshot.commits, branches: snapshot.branches, chooseLaneAction,
    setSelected, setTab, setDetailOpen, openCompare, beginMerge, setConfirm, setMergeDraft, setDraft, setTagDraft,
    notify: (ok, text) => { setNotice({ ok, text }) },
    setBranchMenuOpen, openWorkspaces, requestBranchCheckout,
  })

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
  const linkGeometry: GraphLinkGeometry = { vertical, laneW, laneX, laneY, timeX, timeY }
  const branchLink = buildBranchLink({ operation: graphOperation, lanes, timeline, geometry: linkGeometry, t })
  const syncLinks = buildSyncLinks({ lanes, operation: graphOperation, timeline, geometry: linkGeometry })
  const localCount = lanes.filter(lane => lane.branch?.remote !== true).length
  const selectedLaneIndex = lanes.findIndex(lane => lane.key === laneKey)

  /**
   * Center the graph on one commit, for picks made outside the graph.
   * @param id - commit object name.
   */
  const { revealCommit, selectLane, selectInGraph } = useGraphSelection({
    timeline, graphRef, vertical, laneX, laneY, timeX, timeY, lanes, tab, floatingBranches,
    setLaneKey, setSelected, setTab, setNarrowBranchesOpen,
  })


  const branchMenuItems = branchMenuEntries(lanes, t)


  const tabMenuItems = tabMenuEntries(t)

  /** The change-jump buttons only exist while a patch with hunks is on screen. */
  const changeDiffOpen = hasPatchChanges({ tab, diff, incomingFileDiff, compareFileDiff, detail })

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
      <TopToolbar
        t={t}
        repo={repo}
        current={current}
        dirty={dirty}
        changeCount={snapshot.status.staged + snapshot.status.modified + snapshot.status.untracked}
        busy={busy !== null}
        prs={prs}
        githubAuth={githubAuth}
        branchMenuOpen={branchMenuOpen}
        onBranchMenuOpen={(open) => { setBranchMenuOpen(open) }}
        branchMenuItems={branchMenuItems}
        onChooseBranch={chooseBranchMenu}
        syncMenuOpen={syncMenuOpen}
        onSyncMenuOpen={(value) => { setSyncMenuOpen(value) }}
        onPull={confirmPull}
        onPush={confirmPush}
        onFetch={() => { void run('fetch', { kind: 'fetch' }) }}
        onSyncDraft={(kind) => { openSyncDraft(kind) }}
        onCommit={() => { setTab('pending'); setDetailOpen(true) }}
        onGithub={() => { setTab('github'); setDetailOpen(true) }}
        onNewBranch={() => { setDraft({ name: '', from: null, label: t('prompt.head') }) }}
        onRefresh={() => { void reload() }}
      />

      {switcher !== null && (
        <WorkspaceSwitcher
          t={t}
          switcher={switcher}
          busy={busy !== null}
          customPath={customPath}
          setCustomPath={setCustomPath}
          onPick={(path, clearInput) => {
            setConfirm({
              text: t('workspace.confirm', { path }),
              warn: dirty,
              run: () => {
                if (clearInput) setCustomPath('')
                void switchTo(path)
              },
            })
          }}
        />
      )}

      <GraphToolbar
        t={t}
        lanesCount={lanes.length}
        laneScope={laneScope}
        setLaneScope={setLaneScope}
        scopeMenuOpen={scopeMenuOpen}
        setScopeMenuOpen={setScopeMenuOpen}
        floatingBranches={floatingBranches}
        lanesOpen={lanesOpen}
        setLanesOpen={setLanesOpen}
        narrowBranchesOpen={narrowBranchesOpen}
        setNarrowBranchesOpen={setNarrowBranchesOpen}
        detailOpen={detailOpen}
        setDetailOpen={setDetailOpen}
        setDetailMax={setDetailMax}
        filter={filter}
        setFilter={setFilter}
        zoomIndex={zoomIndex}
        setZoomIndex={setZoomIndex}
        zoom={zoom}
        hideMerges={hideMerges}
        setHideMerges={setHideMerges}
        hasMerges={data?.commits.some(commit => commit.parents.length > 1) === true}
        vertical={vertical}
        setOrientation={setOrientation}
        busy={busy !== null}
        setViewportLaneKey={setViewportLaneKey}
        setHoverHead={setHoverHead}
      />

      <AuthorsStrip t={t} authors={authors} />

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

      <NoticeBar notice={notice} />

      <ConflictPanel
        t={t}
        conflicts={conflicts}
        busy={busy !== null}
        onResolve={(path, strategy) => { void run('resolveConflict', { kind: 'resolveConflict', path, strategy }) }}
        onOpenDiff={(path) => { void openDiff({ path, status: 'conflicted', staged: false, unstaged: true, from: null }) }}
      />

      <ConfirmBar
        t={t}
        confirm={confirm}
        dirty={dirty}
        busy={busy !== null}
        onCancel={() => { setConfirm(null) }}
        onRun={() => {
          const action = confirm?.run
          setConfirm(null)
          action?.()
        }}
        onSecondary={() => {
          const action = confirm?.secondary?.run
          setConfirm(null)
          action?.()
        }}
      />

      <DraftBars
        t={t}
        busy={busy !== null}
        draft={draft}
        setDraft={setDraft}
        mergeDraft={mergeDraft}
        setMergeDraft={setMergeDraft}
        syncDraft={syncDraft}
        setSyncDraft={setSyncDraft}
        tagDraft={tagDraft}
        setTagDraft={setTagDraft}
        renameDraft={renameDraft}
        setRenameDraft={setRenameDraft}
        mergeTargets={snapshot.branches.filter(branch => !branch.remote && !branch.current).map(branch => branch.name)}
        syncTargets={syncTargets}
        onSyncConfirm={(kind, target) => {
          if (kind === 'pull') confirmPull(target)
          else confirmPush(target)
        }}
        onCreateBranch={(name, from) => { void run('create', from === null ? { kind: 'createBranch', name } : { kind: 'createBranch', name, from }) }}
        onBranchNameMissing={() => { setNotice({ ok: false, text: t('prompt.branchRequired') }) }}
        onMergeInto={(target, source) => { void beginMergeInto(target, source) }}
        onTagConfirm={() => { void createLabel() }}
        onRenameConfirm={() => { void rename() }}
      />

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

        <GraphStage
          t={t}
          vertical={vertical}
          detailMax={detailMax}
          lanes={lanes}
          laneKey={laneKey}
          width={width}
          height={height}
          rowH={rowH}
          colW={colW}
          padX={padX}
          padTop={padTop}
          padXConst={PAD_X}
          padYConst={PAD_Y}
          localCount={localCount}
          laneX={laneX}
          laneY={laneY}
          timeX={timeX}
          timeY={timeY}
          timeline={timeline}
          selected={selected}
          selectedRow={selectedRow}
          selectedLaneIndex={selectedLaneIndex}
          incomingIds={incomingIds}
          workspaceHead={workspaceHead}
          recent={recent}
          recentBranch={recentBranch}
          headsByCommit={headsByCommit}
          currentHeads={currentHeads}
          syncLinks={syncLinks}
          branchLink={branchLink}
          graphOperation={graphOperation}
          hoveredMergeX={hoveredMergeX}
          hoverHead={hoverHead}
          graphArrowId={graphArrowId}
          selectLane={selectLane}
          selectInGraph={selectInGraph}
          onOpenCommit={(id) => { setSelected(id); setTab('commit') }}
          onMenu={setMenu}
          onHoverHead={setHoverHead}
          setViewportLaneKey={setViewportLaneKey}
          graphRef={graphRef}
          verticalHeaderContentRef={verticalHeaderContentRef}
          verticalDateContentRef={verticalDateContentRef}
          horizontalDateContentRef={horizontalDateContentRef}
          horizontalLaneContentRef={horizontalLaneContentRef}
          drag={drag}
        />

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
          <DetailToolbar
            t={t}
            tab={tab}
            tabIcon={TAB_ICONS[tab]}
            changesCount={changes.length}
            behind={repo.behind}
            tabMenuItems={tabMenuItems}
            tabMenuOpen={tabMenuOpen}
            onTabMenuOpen={(open) => { setTabMenuOpen(open) }}
            onSelectTab={(id) => {
              const next = id as typeof tab
              setTab(next)
              if (next === 'compare' && comparison === null) void loadComparison(compareBase, compareHead, compareMode)
            }}
            changeDiffOpen={changeDiffOpen}
            onPrevChange={() => { scrollToChange(-1) }}
            onNextChange={() => { scrollToChange(1) }}
            detailMax={detailMax}
            onToggleMax={() => {
              if (detailMax) setDetailMax(false)
              else {
                setDetailOpen(true)
                setDetailMax(true)
              }
            }}
            toolbarRef={detailToolbarRef}
          />

          <DetailMain
            t={t}
            tab={tab}
            busy={busy !== null}
            changes={changes}
            diff={diff}
            diffPath={diffPath}
            onToggleStage={toggleStage}
            onOpenDiff={(change) => { void openDiff(change) }}
            run={run}
            onCheckin={() => { void checkin() }}
            pendingMessage={pendingMessage}
            setPendingMessage={setPendingMessage}
            upstream={repo.upstream}
            incomingData={incomingData}
            onRefreshIncoming={() => { setIncomingData(null) }}
            onPull={() => { setIncomingData(null); confirmPull() }}
            onOpenIncomingDiff={(path) => { void openIncomingDiff(path) }}
            incomingPath={incomingPath}
            incomingFileDiff={incomingFileDiff}
            compareBase={compareBase}
            compareHead={compareHead}
            compareMode={compareMode}
            ignoreWhitespace={ignoreWhitespace}
            onToggleWhitespace={() => {
              const next = !ignoreWhitespace
              setIgnoreWhitespace(next)
              writePref('dsh.scm.ignoreWhitespace', String(next))
              if (comparePath !== null) void openCompareFile(comparePath)
            }}
            refOptions={refOptions}
            comparison={comparison}
            comparePath={comparePath}
            compareFileDiff={compareFileDiff}
            onBase={(ref) => { setCompareBase(ref); void loadComparison(ref, compareHead, compareMode) }}
            onHead={(ref) => { setCompareHead(ref); void loadComparison(compareBase, ref, compareMode) }}
            onSwap={() => {
              const nextBase = compareHead
              const nextHead = compareBase
              setCompareBase(nextBase)
              setCompareHead(nextHead)
              void loadComparison(nextBase, nextHead, compareMode)
            }}
            onMode={(mode) => { setCompareMode(mode); void loadComparison(compareBase, compareHead, mode) }}
            onOpenCompareFile={(path) => { void openCompareFile(path) }}
          />
          <DetailMore
            t={t}
            tab={tab}
            busy={busy !== null}
            dirty={dirty}
            prs={prs}
            changeRequest={crDetail}
            tagsData={tagsData}
            shelvesData={shelvesData}
            shelfName={shelfName}
            setShelfName={setShelfName}
            onRefreshTags={() => { setTagsData(null) }}
            onRefreshPrs={() => { void reload() }}
            onOpenCommit={(commit) => { setSelected(commit); setTab('commit') }}
            onConfirmDeleteTag={(name) => { setConfirm({ text: t('confirm.deleteTag', { name }), run: () => { void deleteLabel(name) } }) }}
            onShelve={(keep) => { void shelveNow(keep) }}
            onRefreshShelves={() => { setShelvesData(null) }}
            onPushShelves={() => { void run('pushShelves', { kind: 'pushShelves' }).then(() => { setShelvesData(null) }) }}
            onPullShelves={() => { void run('pullShelves', { kind: 'pullShelves' }).then(() => { setShelvesData(null) }) }}
            onApplyShelf={(name) => { void applyShelfNow(name) }}
            onConfirmDeleteShelf={(name) => { setConfirm({ text: t('confirm.deleteShelf', { name }), run: () => { void removeShelfNow(name) } }) }}
          />
          <DetailExtras
            t={t}
            tab={tab}
            busy={busy !== null}
            selected={selected}
            commits={snapshot.commits}
            onOpenCommit={(id) => { setSelected(id); setTab('commit') }}
            githubData={githubData}
            showSignIn={showSignIn}
            setShowSignIn={setShowSignIn}
            token={token}
            setToken={setToken}
            signingIn={signingIn}
            signIn={() => { void signIn() }}
            setGithubData={setGithubData}
            cloneAndSwitch={(repo) => { cloneAndSwitch(repo) }}
            changesetFilter={changesetFilter}
            setChangesetFilter={setChangesetFilter}
            deepResults={deepResults}
            deepLabel={deepLabel}
            runSearch={() => { void runSearch() }}
            setDeepResults={setDeepResults}
            setDeepLabel={setDeepLabel}
            revealCommit={(id) => { revealCommit(id) }}
            blameData={blameData}
            blameError={blameError}
            workspaceHead={workspaceHead}
            showFileHistory={(path) => { void showFileHistory(path) }}
            openBlame={(path, revision) => { void openBlame(path, revision) }}
            openBlameParent={(path, commit) => { void openBlameParent(path, commit) }}
          />



          {tab === 'commit' && (
            <CommitPane
              t={t}
              detail={detail}
              patchOpen={patchOpen}
              onPatchOpenChange={updatePatchOpen}
              comments={comments}
              onBranch={() => { if (detail !== null) setDraft({ name: '', from: detail.id, label: detail.short }) }}
              onCompare={() => { if (detail !== null) void openCompare(detail.id, 'HEAD') }}
              onTag={() => { if (detail !== null) setTagDraft({ target: detail.id, label: detail.short, name: '' }) }}
              onBlame={(path) => { if (detail !== null) void openBlame(path, detail.id) }}
              onAddComment={(body, anchor) => { void addComment(body, anchor) }}
              onDeleteComment={(id) => { void removeComment(id) }}
              onPushNotes={() => { void run('pushNotes', { kind: 'pushReviewNotes' }) }}
              onPullNotes={() => { void run('pullNotes', { kind: 'pullReviewNotes' }) }}
              onPublish={() => { if (detail !== null) void publish(detail.id) }}
              onCherryPick={() => {
                if (detail === null) return
                setConfirm({
                  text: t('confirm.cherryPick', { commit: detail.short }),
                  run: () => { void run('cherryPick', { kind: 'cherryPick', commit: detail.id }) },
                })
              }}
            />
          )}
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