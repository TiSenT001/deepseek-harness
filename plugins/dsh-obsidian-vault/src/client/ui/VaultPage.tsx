import type { JSX } from 'react'
/**
 * The vault workspace page: explorer, reading area, right rail, quick switcher,
 * and the graph. Owns shared view state, the data fetches, and the one action
 * dispatcher every surface calls; layout composition lives in VaultWorkspace.
 * @module dsh-obsidian-vault/client/ui/VaultPage
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createNote, fetchNote, readObsidianConfig, saveNote } from '../api.ts'
import type { ConversationBridge } from '../dsh/bridge.ts'
import { ConversationLinkDialog } from '../dsh/ConversationLinkDialog.tsx'
import type { ConversationContentRequest } from '../dsh/types.ts'
import { createPurCanvas } from './newCanvas.ts'
import { importPurAsCanvas } from './canvas-import.ts'
import { createT } from '../i18n.ts'
import { fileTypeOf } from '../../filetypes.ts'
import { useVaultData } from './useVaultData.ts'
import { activeTab, pruneMissingTabs } from './tabs.ts'
import { collectPaths } from './explorer/model.ts'
import { panesFromSaved, savedFromPanes } from './panes.ts'
import type { PaneHandlers } from './PaneColumn.tsx'
import type { CommandEntry } from './commands.ts'
import type { Rail } from './Panels.tsx'
import type { RibbonId } from './Ribbon.tsx'
import { useHeadingShift } from './useHeadingShift.ts'
import { useOverlayState } from './useOverlayState.ts'
import { usePaneWidths } from './usePaneWidths.ts'
import { useResponsivePanes } from './useResponsivePanes.ts'
import { useVaultActions } from './useVaultActions.ts'
import { useAsk } from './kit/index.ts'
import { isPurCanvasPath, purPreviewKind, type PurRailPreview } from './kit/pur-inspection.ts'
import { useVaultAppearance } from './useVaultAppearance.ts'
import { useVaultBookmarks } from './useVaultBookmarks.ts'
import { useVaultCommands } from './useVaultCommands.ts'
import { useVaultShortcuts } from './useVaultShortcuts.ts'
import { useVaultTabs } from './useVaultTabs.ts'
import {
  createCanvasLinkResolver, resolveCanvasTabsLinks, resolvePanesCanvasLinks,
} from './pur-canvas-link.ts'
import { readHostViewMemory, readViewMemory, writeHostViewMemory, writeViewMemory, type ViewMemory, type WorkspaceLayout } from './viewMemory.ts'
import { WorkspaceLayoutsDialog } from './WorkspaceLayoutsDialog.tsx'
import { TemplatePickerDialog } from './TemplatePickerDialog.tsx'
import { HistoryDialog } from './HistoryDialog.tsx'
import { MergeNotesDialog } from './MergeNotesDialog.tsx'
import { SplitNoteDialog } from './SplitNoteDialog.tsx'
import { markdownPaths } from './note-merge.ts'
import { TagRenameDialog } from './TagRenameDialog.tsx'
import { PurCanvasDialog } from './PurCanvasDialog.tsx'
import { applyTemplate, parseTemplateFolder, templateNotes, templateTargetPath } from './templates.ts'
import { type VaultEmptyAction } from './VaultEmptyState.tsx'
import { VaultWorkspace } from './VaultWorkspace.tsx'
import type { NoteEditMode } from './MainPane.tsx'
import { isElementVisible } from './visibility.ts'
import type { PurConversationAccess } from '../pur/integration.ts'
import { css, STYLE } from './theme.ts'

/** Props for {@link VaultPage}. */
export interface VaultPageProps {
  /** Directory picking through the Host; absent where the shell has none. */
  readonly pickDirectory?: () => Promise<string | null>
  /** Probe for picker availability, evaluated when the vault manager opens. */
  readonly hasPicker?: () => boolean
  /** Which DSH surface hosts this workspace; the right Sidebar may add directly to the visible conversation. */
  readonly surface?: 'main' | 'sidebar'
  /** DSH conversation bridge; absent hides every add-to-conversation entry. */
  readonly conversation?: ConversationBridge
}

/**
 * Validate a remembered rail id.
 * @param value - stored rail, possibly absent or stale.
 * @returns the rail when it is one of the panels.
 */
function railOf(value: string | undefined): Rail {
  return value === 'backlinks' || value === 'bookmarks' || value === 'outgoing' ? value : 'outline'
}

/** Rail preview bound to the canvas path it was opened on. */
interface PurPreviewState extends PurRailPreview {
  readonly path: string
}

/** One open add-to-conversation target chooser. */
interface ConversationLinkRequest {
  readonly request: ConversationContentRequest
}

/**
 * Render the full vault workspace. The same component backs the global main
 * panel and the opt-in right Sidebar tab.
 */
export function VaultPage({ pickDirectory, hasPicker, surface = 'main', conversation }: VaultPageProps = {}): JSX.Element {
  // What the user left open last time; read once, before the first paint, so
  // the reading area opens on the same page instead of an empty state.
  const remembered = useRef(readViewMemory())
  /** Workspace restored before the first paint, so tabs never flash empty. */
  const restoredWorkspace = remembered.current?.workspace
  /** Last real tab path; kept while the graph view shows without a tab. */
  const lastPathRef = useRef(remembered.current?.path)
  const [activeHeading, setActiveHeading] = useState<string | undefined>()
  const [filter, setFilter] = useState('')
  const [rail, setRail] = useState<Rail>(() => railOf(remembered.current?.rail))
  /** Right-rail preview target opened by the canvas "open on right" action. */
  const [purPreview, setPurPreview] = useState<PurPreviewState | undefined>()
  const [view, setView] = useState<'note' | 'graph'>(() => (remembered.current?.view === 'graph' ? 'graph' : 'note'))
  /** Newest first; the empty start page lists these. */
  const [recent, setRecent] = useState<readonly string[]>(() => remembered.current?.recent ?? [])
  /** Obsidian-style named layouts saved for this vault. */
  const [layouts, setLayouts] = useState<readonly WorkspaceLayout[]>(() => remembered.current?.layouts ?? [])
  const [layoutsOpen, setLayoutsOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [tagDialogOpen, setTagDialogOpen] = useState(false)
  const [canvasDialogOpen, setCanvasDialogOpen] = useState(false)
  /** Content waiting for a target conversation from the chooser. */
  const [linkRequest, setLinkRequest] = useState<ConversationLinkRequest | undefined>()
  /** Guards a direct insertion while its retain/insert round-trip is in flight. */
  const conversationAdding = useRef(false)
  /** Template folder from .obsidian/templates.json, or the 模板 convention. */
  const [templateFolder, setTemplateFolder] = useState('模板')
  // Reading, Live Preview document, and source are three views of the same
  // Markdown file; attachments and code files always render through FileView.
  const [mode, setMode] = useState<NoteEditMode>('reading')
  const collapseRef = useRef<(() => void) | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  // Each mounted pane registers its reading handlers here, keyed by pane id, so
  // page-level callbacks (outline clicks, vault switches) reach the right one.
  const paneHandlers = useRef<Map<number, PaneHandlers>>(new Map())

  const { lang, variant, setVariant } = useVaultAppearance(rootRef)
  // Stable initial open state from the workspace record; `useResponsivePanes`
  // reads it on first measure so restored docked columns keep their width.
  const paneMemory = useMemo(
    () => ({ treeOpen: remembered.current?.explorerOpen, railOpen: remembered.current?.railOpen }),
    [],
  )
  const { railNarrow, treeNarrow, treeOpen, railOpen, setTreeOpen, setRailOpen } = useResponsivePanes(rootRef, paneMemory)
  const widths = usePaneWidths()
  const tabsApi = useVaultTabs(restoredWorkspace === undefined ? undefined : panesFromSaved(restoredWorkspace))
  const {
    tabs, panes, activePane, direction, openPath, goBack, goForward, closeTab, mapTabs, splitPane, closePane,
    reset: resetTabs, restore: restoreTabs, selectTab, newTab: addEmptyTab,
  } = tabsApi
  const current = activeTab(tabs)
  /** The empty new-tab page has no file; the reading area shows the start page. */
  const path = current?.path === '' ? undefined : current?.path
  const kind = path === undefined ? undefined : fileTypeOf(path).kind
  const isMarkdown = kind === 'markdown'
  const isCanvas = path !== undefined && isPurCanvasPath(path)
  const { status, tree, tags, note, backlinks, unlinked, error, setError, reload } = useVaultData(path, remembered.current?.root)
  const resolveCanvasPath = useMemo(() => createCanvasLinkResolver(tree), [tree])
  const t = useMemo(() => createT(lang), [lang])
  // A stale bundle must not render under a newly selected path.
  const activeNote = note !== undefined && note.path === path ? note : undefined
  const activeBacklinks = activeNote === undefined ? [] : backlinks
  const activeUnlinked = activeNote === undefined ? [] : unlinked
  const onHeading = useCallback((text: string) => {
    const pane = panes[activePane]
    if (pane !== undefined) paneHandlers.current.get(pane.id)?.onHeading(text)
  }, [panes, activePane])
  const clearScroll = useCallback(() => {
    for (const handlers of paneHandlers.current.values()) handlers.clear()
  }, [])
  const onShiftHeading = useHeadingShift({ path: isMarkdown ? path : undefined, reload, setError })

  // Saved workspaces can hold the canonical `Pur画布/<canvas>.PurStudio` link
  // target; rewrite open tabs once the tree can locate the canvas document.
  useEffect(() => {
    mapTabs(tabs => resolveCanvasTabsLinks(tabs, resolveCanvasPath))
  }, [mapTabs, resolveCanvasPath])

  // Restore the page the user left open. The status tells us which vault the
  // record belongs to; a mismatch keeps the first-paint state instead of
  // opening a path that may not exist in this vault.
  const viewRestored = useRef(restoredWorkspace !== undefined)
  /** Restored tab paths are checked against the tree once it has loaded. */
  const missingTabsPruned = useRef(false)
  useEffect(() => {
    if (status === undefined) return
    const local = remembered.current
    // A record from another vault must not restore tabs, view, or a path.
    if (local?.root !== undefined && local.root !== status.root) {
      resetTabs()
      setView('note')
      setRail('outline')
      if (!treeNarrow) setTreeOpen(true)
      if (!railNarrow) setRailOpen(true)
      setLayouts([])
      viewRestored.current = true
      return
    }
    if (viewRestored.current) return
    const apply = (memory: ViewMemory, withTabs: boolean): void => {
      if (withTabs && memory.workspace !== undefined) {
        restoreTabs(resolvePanesCanvasLinks(panesFromSaved(memory.workspace), resolveCanvasPath))
      }
      if (memory.view !== undefined) setView(memory.view)
      if (memory.rail !== undefined) setRail(railOf(memory.rail))
      if (memory.explorerOpen !== undefined && !treeNarrow) setTreeOpen(memory.explorerOpen)
      if (memory.railOpen !== undefined && !railNarrow) setRailOpen(memory.railOpen)
      if (memory.recent !== undefined) setRecent(memory.recent)
      if (memory.layouts !== undefined) setLayouts(memory.layouts)
      // A legacy record has no workspace and only remembers the active path.
      if (memory.workspace === undefined && memory.path !== undefined) openPath(resolveCanvasPath(memory.path))
    }
    if (local !== undefined) {
      viewRestored.current = true
      apply(local, false)
      return
    }
    // No local record (another browser profile, or site data was cleared):
    // fall back to the Host copy before showing the empty tab.
    let cancelled = false
    void readHostViewMemory(status.root).then((host) => {
      if (cancelled || viewRestored.current) return
      viewRestored.current = true
      if (host !== undefined) apply(host, true)
    })
    return () => {
      cancelled = true
    }
  }, [openPath, railNarrow, resetTabs, resolveCanvasPath, restoreTabs, setRailOpen, setTreeOpen, status, treeNarrow])

  // Every visited document joins the recent list; reopening one moves it back
  // to the front instead of duplicating the entry.
  useEffect(() => {
    if (path === undefined) return
    setRecent(previous => [path, ...previous.filter(item => item !== path)].slice(0, 8))
  }, [path])

  // Persist whatever the reading area shows, including every pane and tab, so a
  // restart restores the workspace instead of only the active note.
  useEffect(() => {
    if (status === undefined) return
    // Until the remembered page is applied (local record or Host fallback), a
    // write would replace the Host copy with the first-paint state and lose it.
    if (!viewRestored.current) return
    if (path !== undefined) lastPathRef.current = path
    const memory = {
      root: status.root,
      ...(lastPathRef.current === undefined ? {} : { path: lastPathRef.current }),
      view,
      rail,
      ...(treeNarrow
        ? (paneMemory.treeOpen === undefined ? {} : { explorerOpen: paneMemory.treeOpen })
        : { explorerOpen: treeOpen }),
      ...(railNarrow
        ? (paneMemory.railOpen === undefined ? {} : { railOpen: paneMemory.railOpen })
        : { railOpen }),
      workspace: savedFromPanes({ panes, active: activePane, direction, nextId: panes.length }),
      ...(recent.length === 0 ? {} : { recent }),
      ...(layouts.length === 0 ? {} : { layouts }),
    }
    writeViewMemory(memory)
    writeHostViewMemory(status.root, memory)
  }, [activePane, direction, layouts, paneMemory, panes, path, rail, railNarrow, railOpen, recent, status, treeNarrow, treeOpen, view])

  // A deleted file can linger in the local workspace record; drop those tabs
  // and their recent entries once the vault tree is known, so a removed canvas
  // does not reopen as a ghost tab (and autosave never has to guard it). This
  // runs after the recent and persistence effects so their same-commit writes
  // cannot put the missing path back.
  useEffect(() => {
    if (status === undefined || !viewRestored.current || missingTabsPruned.current) return
    missingTabsPruned.current = true
    const paths = new Set<string>()
    collectPaths(tree, paths)
    mapTabs(current => pruneMissingTabs(current, paths))
    setRecent((previous) => {
      const next = previous.filter(path => paths.has(path))
      return next.length === previous.length ? previous : next
    })
    if (lastPathRef.current !== undefined && !paths.has(lastPathRef.current)) lastPathRef.current = undefined
  }, [mapTabs, panes, status, tree])

  const overlays = useOverlayState({ openPath })
  const {
    menu, newTabPending, openQuick, openSearch, openCommands, openTagSearch, toggleQuick,
    closeQuick, openMenu, openVaults, openSettings, closeTransient,
  } = overlays
  const ask = useAsk(t)
  const openDocument = useCallback(() => setMode('document'), [])
  const openEdit = useCallback(() => setMode('source'), [])
  const openReading = useCallback(() => setMode('reading'), [])
  const openPurStudio = useCallback(() => {
    setCanvasDialogOpen(true)
  }, [])
  const openCanvasFromDialog = useCallback((target: string) => {
    setView('note')
    openPath(target)
  }, [openPath])
  const createCanvasFromDialog = useCallback(async (name: string) => {
    await createPurCanvas(name, openCanvasFromDialog)
  }, [openCanvasFromDialog])
  const importPurFromDialog = useCallback(async (file: File, name: string) => {
    await importPurAsCanvas(file, name, openCanvasFromDialog)
  }, [openCanvasFromDialog])
  /** Route a canvas "open on right" target into the rail preview and expand the rail. */
  const openPurPreview = useCallback((target: string) => {
    if (path === undefined) return
    setPurPreview({ path, target, kind: purPreviewKind(target) })
    setRailOpen(true)
  }, [path, setRailOpen])
  /** Leave rail preview mode; the canvas sections return. */
  const closePurPreview = useCallback(() => {
    setPurPreview(undefined)
  }, [])
  const openNewTab = useCallback(() => {
    addEmptyTab()
  }, [addEmptyTab])
  /** Save the current panes, tabs, view, and rail under a name. */
  const saveLayout = useCallback((name: string) => {
    const layout: WorkspaceLayout = {
      name,
      workspace: savedFromPanes({ panes, active: activePane, direction, nextId: panes.length }),
      view,
      rail,
      savedAt: Date.now(),
    }
    setLayouts(previous => [layout, ...previous.filter(item => item.name !== name)].slice(0, 20))
  }, [activePane, direction, panes, rail, view])
  /** Replace the current arrangement with a saved one. */
  const applyLayout = useCallback((layout: WorkspaceLayout) => {
    restoreTabs(resolvePanesCanvasLinks(panesFromSaved(layout.workspace), resolveCanvasPath))
    setView(layout.view)
    setRail(railOf(layout.rail))
    setMode('reading')
  }, [resolveCanvasPath, restoreTabs])
  const deleteLayout = useCallback((name: string) => {
    setLayouts(previous => previous.filter(item => item.name !== name))
  }, [])
  useEffect(() => {
    let cancelled = false
    void readObsidianConfig('templates')
      .then((doc) => {
        if (!cancelled) setTemplateFolder(parseTemplateFolder(doc.value) ?? '模板')
      })
      .catch(() => {
        // A vault without a readable templates config keeps the 模板 convention.
        if (!cancelled) setTemplateFolder('模板')
      })
    return () => { cancelled = true }
  }, [status?.root])

  /** Seeded notes under the configured template folder. */
  const templates = useMemo(() => templateNotes(tree, templateFolder), [tree, templateFolder])
  const createFromTemplate = useCallback((templatePath: string, title: string) => {
    void (async () => {
      try {
        const target = templateTargetPath(title)
        const source = await fetchNote(templatePath)
        const body = applyTemplate(source.content, { title, date: new Date() })
        if (!(await createNote(target))) {
          setError(t('createFailed'))
          return
        }
        await saveNote(target, body)
        await reload()
        openPath(target)
        setTemplatesOpen(false)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
    })()
  }, [openPath, reload, setError, t])

  useVaultShortcuts({
    root: rootRef,
    onToggleQuick: toggleQuick,
    onSearch: openSearch,
    onCommands: openCommands,
    onNewTab: openNewTab,
    onNextTab: () => {
      if (tabs.items.length > 1) selectTab((tabs.active + 1) % tabs.items.length)
    },
    onPrevTab: () => {
      if (tabs.items.length > 1) selectTab((tabs.active - 1 + tabs.items.length) % tabs.items.length)
    },
    onEscape: closeTransient,
    onBack: goBack,
    onForward: goForward,
  })

  // Ctrl/Cmd+E toggles reading and the Live Preview document view. The source
  // editor keeps its own Ctrl+E (back to reading), and the document editor
  // handles Ctrl+E itself (back to reading) without letting it reach here.
  useEffect(() => {
    if (view !== 'note' || !isMarkdown || path === undefined) return undefined
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      if (event.key.toLowerCase() !== 'e' || event.defaultPrevented) return
      if (overlays.quick !== undefined || overlays.menu !== undefined || overlays.vaultOpen || overlays.settingsOpen) return
      const target = event.target
      if (target instanceof Element) {
        if (target.closest('[role="dialog"], [role="menu"]') !== null) return
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        if (target instanceof HTMLElement && target.isContentEditable) return
      }
      event.preventDefault()
      if (mode === 'reading') openDocument()
      else openReading()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isMarkdown, mode, openDocument, openReading, overlays.menu, overlays.quick, overlays.settingsOpen, overlays.vaultOpen, path, view])

  // `@笔记` chips open their note here; when no workspace is visible the
  // bridge reveals this panel and this registration consumes the pending path.
  useEffect(() => {
    if (conversation === undefined) return undefined
    return conversation.registerVault({
      surface,
      openPath: (next) => {
        setView('note')
        setMode('reading')
        openPath(next)
      },
      isVisible: () => {
        return isElementVisible(rootRef.current)
      },
    })
  }, [conversation, openPath, surface])

  // A vault switch invalidates every per-vault view: tabs, filter, and scroll.
  const onVaultSwitched = useCallback(() => {
    resetTabs()
    setFilter('')
    setView('note')
    setPurPreview(undefined)
    if (!treeNarrow) setTreeOpen(true)
    if (!railNarrow) setRailOpen(true)
    setActiveHeading(undefined)
    setMode('reading')
    setLayouts([])
    setTemplatesOpen(false)
    setTagDialogOpen(false)
    clearScroll()
    void reload()
  }, [clearScroll, railNarrow, reload, resetTabs, setRailOpen, setTreeOpen, treeNarrow])

  useEffect(() => {
    setMode('reading')
    setPurPreview(undefined)
  }, [path])

  const selectRibbon = useCallback((id: RibbonId) => {
    if (id === 'graph') {
      setView(value => (value === 'graph' ? 'note' : 'graph'))
      return
    }
    if (id === 'settings') {
      // Settings is an action: it opens the dialog and never stays pressed.
      openSettings()
      return
    }
    if (id === 'rail') {
      // Toggling the rail never changes the main view (graph stays open).
      setRailOpen(value => !value)
      return
    }
    if (id === 'plugin') {
      // Action: open the shared canvas chooser (new, existing, or PureRef).
      openPurStudio()
      return
    }
    setView('note')
    if (id === 'search') {
      // Search is an action: it opens the switcher and never stays pressed.
      openSearch()
      return
    }
    const shouldOpen = !treeOpen
    setTreeOpen(shouldOpen)
    if (shouldOpen) setFilter('')
  }, [openPurStudio, openSettings, openSearch, setRailOpen, setTreeOpen, treeOpen])

  const createTarget = useCallback((target: string) => {
    const trimmed = target.trim()
    if (trimmed.length === 0) return
    const next = /\.md$/i.test(trimmed) ? trimmed : `${trimmed}.md`
    void createNote(next)
      .then(async (ok) => {
        if (!ok) {
          setError(t('createFailed'))
          return
        }
        // Publish the new index version before the reading view asks for the
        // note, so the first fetch cannot miss a just-created entry.
        await reload()
        openPath(next)
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
  }, [openPath, reload, setError, t])

  const bookmarks = useVaultBookmarks({ root: status?.root, setError })

  /**
   * Route one add-to-conversation request: directly into the visible
   * conversation when the vault sits in the Sidebar beside it, otherwise
   * through the target chooser.
   * @param request - content to put into a draft.
   * @param mode - primary entry behaviour, or the other-conversation chooser.
   */
  const addToConversation = useCallback((request: ConversationContentRequest, mode: 'primary' | 'other'): void => {
    if (conversation === undefined || !conversation.available()) {
      setError(t('convUnavailable'))
      return
    }
    if (mode === 'primary' && surface === 'sidebar') {
      const currentId = conversation.currentConversationId()
      if (currentId !== undefined) {
        if (conversationAdding.current) return
        conversationAdding.current = true
        void conversation.addContent(request, { sessionId: currentId, open: false })
          .catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : String(cause))
          })
          .finally(() => {
            conversationAdding.current = false
          })
        return
      }
    }
    setLinkRequest({ request })
  }, [conversation, setError, surface, t])

  const addToConversationPrimary = useCallback((request: ConversationContentRequest) => {
    addToConversation(request, 'primary')
  }, [addToConversation])
  const addToOtherConversation = useCallback((request: ConversationContentRequest) => {
    addToConversation(request, 'other')
  }, [addToConversation])

  // Menu entries read these facts while the menu renders; opening a menu
  // re-renders this page, so a conversation that appeared since the last paint
  // is still seen.
  const conversationReady = conversation !== undefined && conversation.available()
  const conversationHasCurrent = conversationReady && conversation.currentConversationId() !== undefined
  const conversationMenu = conversationReady
    ? { direct: surface === 'sidebar' && conversationHasCurrent, hasCurrent: conversationHasCurrent }
    : undefined

  /** Same bridge facts and actions, shaped for the Pur canvas pane. */
  const purConversation = useMemo<PurConversationAccess | undefined>(() => {
    if (conversation === undefined) return undefined
    return {
      available: () => conversation.available(),
      hasCurrent: () => conversation.currentConversationId() !== undefined,
      direct: () => conversation.available() && surface === 'sidebar' && conversation.currentConversationId() !== undefined,
      addImages: (images, mode) => {
        addToConversation({ kind: 'pur-images', images }, mode)
      },
    }
  }, [addToConversation, conversation, surface])

  const vaultActions = useVaultActions({
    t,
    ...(status === undefined ? {} : { vaultRoot: status.root }),
    openPath,
    createTarget,
    mapTabs,
    reload,
    setError,
    closeTab,
    closeOthers: tabsApi.closeOthers,
    closeAllTabs: tabsApi.closeAll,
    pinTab: tabsApi.pinTab,
    splitPane,
    closePane,
    setView,
    setTreeOpen,
    setRailOpen,
    setRail,
    setFilter,
    openQuickSwitcher: openQuick,
    newTabPending,
    addEmptyTab,
    collapseRef,
    toggleBookmark: bookmarks.toggle,
    openHistory: () => setHistoryOpen(true),
    openMerge: () => setMergeOpen(true),
    openSplit: () => setSplitOpen(true),
    askText: ask.askText,
    askConfirm: ask.askConfirm,
    addToConversation: addToConversationPrimary,
    addToOtherConversation,
    ...(conversationMenu === undefined ? {} : { conversationMenu }),
  })

  const emptyActions = useMemo<readonly VaultEmptyAction[]>(() => [
    { id: 'new-note', label: t('newNote'), hint: 'Ctrl+N', icon: 'newNote', run: () => vaultActions.createNote('') },
    { id: 'open-note', label: t('openNote'), hint: 'Ctrl+O', icon: 'note', run: openQuick },
    { id: 'new-canvas', label: t('purNewCanvas'), icon: 'canvas', run: openPurStudio },
    { id: 'graph', label: t('graph'), icon: 'graph', run: () => setView('graph') },
    { id: 'search', label: t('searchAll'), hint: 'Ctrl+F', icon: 'search', run: openSearch },
    { id: 'switch-vault', label: t('switchVault'), icon: 'files', run: openVaults },
  ], [openPurStudio, openQuick, openSearch, openVaults, t, vaultActions])

  const layoutCommands = useMemo<readonly CommandEntry[]>(() => [
    { id: 'workspace.layouts', label: `${t('workspaces')}…`, run: () => setLayoutsOpen(true) },
    { id: 'templates.new', label: `${t('newFromTemplate')}…`, run: () => setTemplatesOpen(true) },
    { id: 'tags.rename', label: `${t('renameTagTitle')}…`, run: () => setTagDialogOpen(true) },
    ...(isMarkdown && path !== undefined
      ? [
          { id: 'history.open', label: `${t('fileHistory')}…`, run: () => setHistoryOpen(true) },
          { id: 'note.merge', label: `${t('mergeNotes')}…`, run: () => setMergeOpen(true) },
          { id: 'note.split', label: `${t('splitNotes')}…`, run: () => setSplitOpen(true) },
        ]
      : []),
  ], [isMarkdown, path, t])

  const { menuGroups, commands, runCommand } = useVaultCommands({
    askText: ask.askText,
    t,
    actions: vaultActions,
    menu,
    tabCount: tabs.items.length,
    closeQuick,
    openSearch,
    openDocument,
    openEdit,
    openReading,
    openSettings,
    openVaults,
    openPurStudio,
    closeCurrentTab: () => closeTab(tabs.active),
    openBookmarks: () => {
      setRail('bookmarks')
      setRailOpen(true)
    },
    notePath: isMarkdown ? path : undefined,
    bookmarked: path !== undefined && bookmarks.has(path),
    toggleBookmark: bookmarks.toggle,
    editable: isMarkdown && path !== undefined,
    tree,
    bookmarkEntries: bookmarks.entries,
    openPath,
    reload,
    setError,
    root: status?.root,
    splitPane,
    closePane,
    paneCount: panes.length,
    purPath: isCanvas ? path : undefined,
    pageCommands: layoutCommands,
  })

  // A canvas keeps its own rail; the graph view replaces the reading surface,
  // so the canvas rail stays hidden there instead of showing a loading state.
  const canvasRail = isCanvas && view === 'note'
  const showRail = path !== undefined && (isMarkdown || canvasRail)
  // A preview belongs to one canvas; switching files hides it before the
  // effect that drops the state runs.
  const purRailPreview: PurRailPreview | undefined = purPreview !== undefined && purPreview.path === path
    ? { target: purPreview.target, kind: purPreview.kind }
    : undefined
  const overlayOpen = (treeNarrow && treeOpen) || (railNarrow && railOpen && showRail)

  return (
    <div
      className={css.root}
      ref={rootRef}
      data-ov-root="true"
      data-ov-variant={variant}
      data-ov-rail-narrow={railNarrow ? 'true' : undefined}
      data-ov-tree-narrow={treeNarrow ? 'true' : undefined}
    >
      <style>{STYLE}</style>
      <VaultWorkspace
        t={t}
        emptyActions={emptyActions}
        onEmptySearch={openQuick}
        recentPaths={recent}
        onOpenRecent={(next) => openPath(resolveCanvasPath(next))}
        status={status}
        tabs={tabsApi}
        bookmarks={bookmarks}
        overlays={overlays}
        menuGroups={menuGroups}
        commands={commands}
        pickDirectory={pickDirectory}
        hasPicker={hasPicker}
        view={view}
        rail={rail}
        showRail={showRail}
        overlayOpen={overlayOpen}
        railOpen={railOpen}
        treeOpen={treeOpen}
        treeNarrow={treeNarrow}
        railNarrow={railNarrow}
        widths={widths}
        openMenu={openMenu}
        onSelectRibbon={selectRibbon}
        tree={tree}
        tags={tags}
        path={path}
        filter={filter}
        onFilter={setFilter}
        onTagSearch={openTagSearch}
        actions={vaultActions}
        collapseRef={collapseRef}
        paneHandlers={paneHandlers}
        activeNote={activeNote}
        activeBacklinks={activeBacklinks}
        activeUnlinked={activeUnlinked}
        mode={mode}
        error={error}
        onActiveHeading={setActiveHeading}
        onNewTab={openNewTab}
        reload={reload}
        onReading={openReading}
        onDocument={openDocument}
        onSource={openEdit}
        onShowNoteView={() => setView('note')}
        onOpenWithAnchor={(next, nextAnchor) => openPath(resolveCanvasPath(next), { anchor: nextAnchor })}
        onCreateNote={(target) => {
          setView('note')
          createTarget(target)
        }}
        onOpenPath={(next, destination) => {
          const target = resolveCanvasPath(next)
          if (destination === 'right') {
            // The canvas rail previews the target instead of splitting the main
            // area, so the canvas keeps every pane it has.
            if (isCanvas) {
              openPurPreview(target)
              return
            }
            // Splitting moves the active tab into the new pane, so open first and
            // let the split carry it to the right half.
            openPath(target, { newTab: true })
            splitPane('row')
            return
          }
          openPath(target, destination === 'new-tab' ? { newTab: true } : {})
        }}
        activeHeading={activeHeading}
        onRail={setRail}
        onHeading={onHeading}
        onShiftHeading={onShiftHeading}
        {...(canvasRail && path !== undefined
          ? {
            purRail: {
              path,
              preview: purRailPreview,
              onClosePreview: closePurPreview,
              onOpenRight: openPurPreview,
            },
          }
          : {})}
        onClosePanes={() => {
          setTreeOpen(false)
          setRailOpen(false)
          // Closing the drawer dismisses a rail preview so reopening the rail
          // never lands on a stale target.
          setPurPreview(undefined)
        }}
        onQuickCommand={runCommand}
        onQuickReplaced={() => { void reload() }}
        onVaultSwitched={onVaultSwitched}
        purConversation={purConversation}
        variant={variant}
        onVariant={setVariant}
      />
      {templatesOpen
        ? (
          <TemplatePickerDialog
            t={t}
            templates={templates}
            onCreate={createFromTemplate}
            onClose={() => setTemplatesOpen(false)}
          />
        )
        : null}
      {tagDialogOpen
        ? (
          <TagRenameDialog
            t={t}
            tags={tags}
            onRenamed={() => {
              setTagDialogOpen(false)
              void reload()
            }}
            onClose={() => setTagDialogOpen(false)}
          />
        )
        : null}
      {historyOpen && path !== undefined
        ? (
          <HistoryDialog
            t={t}
            path={path}
            onRestored={() => { setHistoryOpen(false); void reload() }}
            onClose={() => setHistoryOpen(false)}
          />
        )
        : null}
      {mergeOpen && path !== undefined
        ? (
          <MergeNotesDialog
            t={t}
            path={path}
            notes={markdownPaths(tree, path)}
            onMerged={() => { setMergeOpen(false); void reload() }}
            onClose={() => setMergeOpen(false)}
          />
        )
        : null}
      {splitOpen && path !== undefined
        ? (
          <SplitNoteDialog
            t={t}
            path={path}
            notes={markdownPaths(tree, path)}
            onSplit={() => { setSplitOpen(false); void reload() }}
            onClose={() => setSplitOpen(false)}
          />
        )
        : null}
      {layoutsOpen
        ? (
          <WorkspaceLayoutsDialog
            t={t}
            layouts={layouts}
            onSave={saveLayout}
            onApply={applyLayout}
            onDelete={deleteLayout}
            onClose={() => setLayoutsOpen(false)}
          />
        )
        : null}
      {canvasDialogOpen
        ? (
          <PurCanvasDialog
            t={t}
            onClose={() => setCanvasDialogOpen(false)}
            onOpenCanvas={openCanvasFromDialog}
            onCreateCanvas={createCanvasFromDialog}
            onImportPur={importPurFromDialog}
          />
        )
        : null}
      {linkRequest !== undefined && conversation !== undefined
        ? (
          <ConversationLinkDialog
            t={t}
            title={linkRequest.request.kind === 'selection' ? t('addSelectionToConversation') : t('addToConversation')}
            getSnapshot={conversation.getSnapshot}
            subscribe={conversation.subscribe}
            onPick={async (sessionId) => {
              const open = surface === 'main' || sessionId !== conversation.currentConversationId()
              await conversation.addContent(linkRequest.request, { sessionId, open })
            }}
            onCreate={async (workspaceId) => {
              await conversation.addContent(linkRequest.request, { workspaceId, open: true })
            }}
            onClose={() => setLinkRequest(undefined)}
          />
        )
        : null}
      {ask.node}
    </div>
  )
}
