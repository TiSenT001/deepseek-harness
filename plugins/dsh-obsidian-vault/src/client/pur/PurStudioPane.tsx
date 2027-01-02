import type { JSX } from 'react'
/**
 * The React Pur Studio pane: hosts the kernel controller over a `<canvas>`,
 * repainting on a rAF loop (dirty flag plus momentum frames), persisting
 * debounced through the bridge, and routing kernel effects to the overlays.
 * A popout window can merge back to its opener and, on Windows, toggle the OS
 * topmost flag through the menu host; unsupported features report a notice.
 * @module dsh-obsidian-vault/client/pur/PurStudioPane
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PurController, createElementId, elementAt, executeEffects, findElement, pushHistory, screenToWorld } from '../../pur-kernel/index.ts'
import type { PurElement, PurStudioDocument, PurViewState } from '../../pur-kernel/index.ts'
import type { PurControllerEffect, PurControllerEnv, PurMenuContext, PurPointerEvent } from '../../pur-kernel/index.ts'
import type { Translate } from '../i18n.ts'
import { createPurMenuHost, exportSelectedText, isWindowsBrowser } from './host.ts'
import type { PurMenuHostDeps } from './host.ts'
import { purBundles } from './labels.ts'
import { PurImageCache, applyRemoteStudioSave, cacheRemoteStudioDocument, isStudioDocumentMissing, loadStudioDocument, resolveNoteLink, saveStudioDocument } from './loader.ts'
import type { PurStudioSaveStamp } from './loader.ts'
import { runPurCode } from '../api-vault.ts'
import { canvasHintFor } from './hint.ts'
import { fetchCodeSnippets, fetchOpenPrograms, saveCodeSnippet } from '../api.ts'
import type { CodeSnippetDto } from '../api.ts'
import { refreshNoteLinks } from './refresh-links.ts'
import { css, LoadingState, useAsk } from '../ui/kit/index.ts'
import type { PurMenuState } from './menu.tsx'
import type { PurOpenDestination } from '../../pur-kernel/index.ts'
import { createPurPaneHandlers, registerPurPaneCommands } from './pane-commands.ts'
import { PurPaneOverlays } from './pane-overlays.tsx'
import type { PurEditorState, PurPickerState, PurPromptState } from './pane-overlays.tsx'
import { pointerEventOf } from './pane-events.ts'
import { startPurPaintLoop, wirePurPaneDrop, wirePurPaneWheel } from './pane-paint.ts'
import { pasteIntoCanvas } from './paste-drop.ts'
import type { PurInsertDeps } from './paste-drop.ts'
import { usePurClientSettings } from './pane-settings.ts'
import { usePurScheduledSave } from './pane-save.ts'
import { createPurSink } from './sink.ts'
import { usePurInspectionBridge } from './inspection.ts'
import { copyPurImagesToClipboard, purClipboardImageSources } from '../ui/kit/pur-clipboard.ts'
import { PurDocumentSync } from './sync.ts'
import type { PurRemoteSaved, PurRemoteState } from './sync.ts'
import type { PurConversationAccess } from './conversation.ts'

/** Props for {@link PurStudioPane}. */
export interface PurStudioPaneProps {
  /** The workspace translator. */
  readonly t: Translate
  /** Vault-relative `.PurStudio` document path. */
  readonly path: string
  /** Open another vault path; newly created canvases navigate to themselves. */
  readonly onOpenPath?: (path: string, destination?: PurOpenDestination) => void
  /** Whether this pane is the standalone popout window. */
  readonly popout?: boolean
  /** DSH conversation capability handed down by the workspace; absent in a popout. */
  readonly conversation?: PurConversationAccess
}

/**
 * Count the bytes a document carries as inline data URLs.
 * @param elements - the element tree.
 * @returns the summed string length of inline pictures.
 */
function embeddedBytesOf(elements: readonly PurElement[]): number {
  let total = 0
  for (const element of elements) {
    if (element.type === 'image') total += element.dataURL?.length ?? 0
    if (element.type === 'group') total += embeddedBytesOf(element.children)
  }
  return total
}

/** How long the pointer must rest before the double-click hint appears. */
const HINT_DELAY_MS = 600

/** How long a local commit waits before its snapshot is announced to sibling windows. */
const SYNC_BROADCAST_DEBOUNCE_MS = 150

/** How long a closing pane keeps its channel open for its final write report. */
const FINAL_SAVE_ANNOUNCE_GRACE_MS = 2000

/** Viewport used before a document has loaded. */
const EMPTY_VIEW: PurViewState = { offsetX: 0, offsetY: 0, scale: 1 }

/** Session key remembering the popout's current OS topmost state across reloads. */
const PINNED_SESSION_KEY = 'dsh.obsidian-vault.pur-pinned'

/**
 * Read the popout's remembered pinned state from this window's session storage.
 * A fresh popout window starts unpinned.
 * @param enabled - whether this pane is the popout window.
 * @returns the remembered pinned state.
 */
function readPinnedState(enabled: boolean): boolean {
  if (!enabled) return false
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(PINNED_SESSION_KEY) === '1'
  } catch (_storageUnavailable) {
    return false
  }
}

/**
 * Remember the popout's pinned state for reloads of the same window.
 * @param pinned - current OS topmost state.
 */
function writePinnedState(pinned: boolean): void {
  try {
    if (pinned) sessionStorage.setItem(PINNED_SESSION_KEY, '1')
    else sessionStorage.removeItem(PINNED_SESSION_KEY)
  } catch (_storageUnavailable) {
    // A blocked storage area only loses the state when the popout reloads.
  }
}

/** Viewport of the state a pane last loaded, saved or saw written by a peer. */
interface PurPersistBaseline {
  /** Fingerprint of the persisted element tree. */
  readonly elementsJson: string
  /** Viewport persisted with it. */
  readonly view: PurViewState
}

/**
 * Whether two viewports differ in pan or zoom.
 * @param left - one viewport.
 * @param right - the other.
 * @returns true when any of the three values differs.
 */
function viewChanged(left: PurViewState, right: PurViewState): boolean {
  return left.offsetX !== right.offsetX || left.offsetY !== right.offsetY || left.scale !== right.scale
}

/**
 * Render one `.PurStudio` document as an interactive canvas.
 * @param props - the translator and the document path.
 */
export function PurStudioPane({ t, path, onOpenPath, popout = false, conversation }: PurStudioPaneProps): JSX.Element {
  const labels = useMemo(() => purBundles(t), [t])
  const ask = useAsk(t)
  const isPopout = popout
  const canPinTop = isPopout && isWindowsBrowser()
  const [ready, setReady] = useState(false)
  const [hintState, setHintState] = useState<{ x: number; y: number; text: string } | null>(null)
  const [canvasStatus, setCanvasStatus] = useState('')
  const hintTimerRef = useRef<number | null>(null)
  const [menu, setMenu] = useState<PurMenuState | null>(null)
  const [editor, setEditor] = useState<PurEditorState | null>(null)
  const [prompt, setPrompt] = useState<PurPromptState | null>(null)
  const [picker, setPicker] = useState<PurPickerState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pinned, setPinnedState] = useState(() => readPinnedState(isPopout))
  const pinnedRef = useRef(pinned)
  const setPinned = useCallback((value: boolean) => {
    pinnedRef.current = value
    setPinnedState(value)
    if (isPopout) writePinnedState(value)
  }, [isPopout])
  const [openPrograms, setOpenPrograms] = useState<readonly { id: string; label: string }[]>([])
  const openProgramsRef = useRef<readonly { id: string; label: string }[]>([])
  const [snippets, setSnippets] = useState<readonly CodeSnippetDto[]>([])
  const snippetsRef = useRef<readonly CodeSnippetDto[]>([])
  const [preview, setPreview] = useState<{ id: string; destination: PurOpenDestination } | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  // Canvas size is read on demand: the controller uses it for fit-to-view and
  // paste centring, and the element only exists after the first paint.
  const [env] = useState((): PurControllerEnv => ({
    get canvasWidth(): number {
      return canvasRef.current?.clientWidth ?? 1
    },
    get canvasHeight(): number {
      return canvasRef.current?.clientHeight ?? 1
    },
    createId: createElementId,
    now: () => Date.now(),
    hasOpenDialog: () => dialogRef.current,
  }))
  const [images] = useState(() => new PurImageCache())
  const containerRef = useRef<HTMLDivElement | null>(null)
  const controllerRef = useRef<PurController | null>(null)
  const hostDepsRef = useRef<PurMenuHostDeps | null>(null)
  const openMenuRef = useRef<(clientX: number, clientY: number) => void>(() => undefined)
  const dialogRef = useRef(false)
  // Code nodes currently being evaluated; the paint loop reads this set per frame.
  const runningIdsRef = useRef(new Set<string>())
  const dirtyRef = useRef(true)
  // Set when a controller effect queues an automatic write. Unmounting a canvas
  // that never had a backing file must not recreate it from its empty load.
  const editedRef = useRef(false)
  // Cross-window sync: one channel session per path, the newest remote tree held
  // while the local document is still loading, and the persisted baseline the
  // closing flush compares against so an unchanged pane does not rewrite the file.
  const syncRef = useRef<PurDocumentSync | null>(null)
  const pendingRemoteRef = useRef<PurRemoteState | null>(null)
  const loadedRef = useRef(false)
  const baselineRef = useRef<PurPersistBaseline | null>(null)
  const loadedViewRef = useRef<PurViewState | null>(null)
  const broadcastTimerRef = useRef<number | null>(null)
  const pendingFlushRef = useRef<Promise<void> | null>(null)
  const pathRef = useRef(path)
  const applyRemoteRef = useRef<(remote: PurRemoteState) => void>(() => undefined)
  const applySavedRef = useRef<(saved: PurRemoteSaved) => void>(() => undefined)
  const { clientSettingsRef, preferences } = usePurClientSettings(controllerRef, dirtyRef)
  const noticeTimerRef = useRef<number | null>(null)

  // Updated on commit rather than during render: async callbacks compare the
  // committed path, and a discarded concurrent render must not move it first.
  useEffect(() => {
    pathRef.current = path
  }, [path])

  useEffect(() => {
    dialogRef.current = editor !== null || prompt !== null || picker !== null
  }, [editor, prompt, picker])

  const showNotice = useCallback((text: string) => {
    setNotice(text)
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3000)
  }, [])

  /**
   * Mirror the internal clipboard's images into the system clipboard. The
   * canvas keeps its own element clipboard for in-canvas paste; this extra
   * write is what lets Ctrl+C/右键复制 paste into chat, notes, and other apps.
   */
  const copySelectedImages = useCallback((controller: PurController): void => {
    const sources = purClipboardImageSources(controller.state.clipboard)
    if (sources.length === 0) return
    void copyPurImagesToClipboard(sources).then((result) => {
      showNotice(result.copied > 0 ? t('pur.copiedImage') : t('pur.copyImageFailed'))
    })
  }, [showNotice, t])

  /**
   * Record one completed local write: announce the version now on disk so
   * sibling windows can save without a stale-version conflict, and remember the
   * persisted snapshot as the closing flush's baseline. A write that lands after
   * the pane moved to another path belongs to the old document and is skipped.
   */
  const handleLocalSaved = useCallback((document: PurStudioDocument, stamp: PurStudioSaveStamp, savedPath: string): void => {
    if (pathRef.current !== savedPath) return
    syncRef.current?.announceSaved(document.elements, stamp.mtime)
    baselineRef.current = {
      elementsJson: JSON.stringify(document.elements),
      view: { ...document.viewState },
    }
  }, [])

  const { schedule: scheduleSave, saveNow } = usePurScheduledSave({
    path,
    t,
    askConfirm: ask.askConfirm,
    showNotice,
    controllerRef,
    clientSettingsRef,
    onSaved: handleLocalSaved,
  })

  /**
   * Announce the local tree after a short quiet period. Every commit emits a
   * save effect; debouncing coalesces a burst of nudges or drags and keeps the
   * fingerprinting of a large document out of the input handler, and the sync
   * session skips content identical to the last announced state. This runs even
   * when autosave is off: live sync is independent from writing the file.
   */
  const scheduleLocalBroadcast = useCallback(() => {
    if (broadcastTimerRef.current !== null) window.clearTimeout(broadcastTimerRef.current)
    broadcastTimerRef.current = window.setTimeout(() => {
      broadcastTimerRef.current = null
      const controller = controllerRef.current
      if (controller === null || !loadedRef.current) return
      syncRef.current?.announceLocal(controller.state.elements)
    }, SYNC_BROADCAST_DEBOUNCE_MS)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
      const container = containerRef.current
      if (container === null || !container.isConnected || container.getClientRects().length === 0) return
      const active = document.activeElement
      if (active === null || !container.contains(active)) {
        // A canvas pinned inside the right Sidebar saves only while its own
        // canvas has focus; otherwise the conversation's Ctrl+S belongs to the
        // chat. Outside the Sidebar the global shortcut stays available unless
        // a text field or dialog owns the keyboard.
        if (container.closest('[data-sidebar-right-session]') !== null) return
        if (active !== null) {
          const tag = active.tagName
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
          if (active instanceof HTMLElement && active.isContentEditable) return
          if (active.closest('[role="dialog"], [role="menu"]') !== null) return
        }
      }
      event.preventDefault()
      saveNow()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [saveNow])

  const sink = useMemo(
    () =>
      createPurSink(() => ({
        markDirty: () => {
          dirtyRef.current = true
        },
        scheduleSave: () => {
          editedRef.current = true
          scheduleSave()
          scheduleLocalBroadcast()
        },
        notice: showNotice,
        setCursor: (cursor) => {
          const canvas = canvasRef.current
          if (canvas !== null) canvas.style.cursor = cursor
        },
        openEditor: (kind, id) => setEditor({ kind, id }),
        ...(onOpenPath === undefined ? {} : { openPath: (next: string) => onOpenPath(next) }),
        openMenu: (clientX, clientY) => openMenuRef.current(clientX, clientY),
        exportText: () => {
          const hostDeps = hostDepsRef.current
          if (hostDeps !== null) exportSelectedText(hostDeps)
        },
        markRunning: (id: string, running: boolean) => {
          if (running) runningIdsRef.current.add(id)
          else runningIdsRef.current.delete(id)
          dirtyRef.current = true
        },
        runCode: (id, code, inputs) => {
          if (!clientSettingsRef.current.allowCodeExecution) {
            showNotice(t('pur.runDisabled'))
            return
          }
          runningIdsRef.current.add(id)
          dirtyRef.current = true
          void runPurCode(code, inputs)
            .then((result) => {
              const controller = controllerRef.current
              if (controller === null) return
              runRef.current(controller.applyRunResult(id, result))
              showNotice(result.ok
                ? t('pur.runOk').replace('{ms}', String(result.ms))
                : t('pur.runFailed').replace('{error}', result.error ?? ''))
            })
            .catch(() => showNotice(t('pur.runFailed').replace('{error}', t('pur.runNetwork'))))
            .finally(() => {
              runningIdsRef.current.delete(id)
              dirtyRef.current = true
            })
        },
      })),
    [scheduleLocalBroadcast, scheduleSave, showNotice, t],
  )

  const run = useCallback((effects: readonly PurControllerEffect[]) => executeEffects(effects, sink), [sink])
  const runRef = useRef(run)
  runRef.current = run
  usePurInspectionBridge({ path, controller: controllerRef, ready, run })

  /**
   * Apply a remote tree that won the revision order. A viewport that is still
   * loading holds the tree until its controller exists; once loaded, the tree
   * replaces the controller's elements (the method keeps the local pan/zoom and
   * surviving selection and clears in-flight gestures), stale overlays close,
   * and the repaint travels through the same `run` drain as local input so
   * observers see the change. No save effect is produced: receiving remote state
   * never writes the file or queues an autosave.
   */
  const handleRemoteSnapshot = useCallback((remote: PurRemoteState): void => {
    const controller = controllerRef.current
    const view = controller?.state.view ?? loadedViewRef.current ?? EMPTY_VIEW
    if (!remote.saved) cacheRemoteStudioDocument(pathRef.current, remote.elements, view)
    if (controller === null || !loadedRef.current) {
      pendingRemoteRef.current = remote
      return
    }
    pendingRemoteRef.current = null
    runRef.current(controller.applyRemoteDocument(remote.elements))
    setMenu(null)
    setEditor((current) => {
      if (current === null) return null
      const active = controllerRef.current
      if (active === null) return null
      return findElement(active.state.elements, current.id) === null ? null : current
    })
  }, [])

  /**
   * Record a write another window completed: adopt its version stamp and cached
   * tree, and reset the persisted baseline to the saved elements so closing an
   * unchanged pane does not rewrite the same bytes and bump the mtime again.
   */
  const handleRemoteSaved = useCallback((saved: PurRemoteSaved): void => {
    const view = controllerRef.current?.state.view ?? loadedViewRef.current ?? EMPTY_VIEW
    applyRemoteStudioSave(pathRef.current, saved.elements, saved.mtime, view)
    baselineRef.current = {
      elementsJson: JSON.stringify(saved.elements),
      view: { ...view },
    }
  }, [])

  applyRemoteRef.current = handleRemoteSnapshot
  applySavedRef.current = handleRemoteSaved

  // The snippet library lives in plugin data, so it is read once per mount and
  // refreshed whenever the user saves a node.
  useEffect(() => {
    snippetsRef.current = snippets
  }, [snippets])

  useEffect(() => {
    openProgramsRef.current = openPrograms
  }, [openPrograms])

  useEffect(() => {
    if (!ready) return
    void fetchOpenPrograms()
      .then((programs) => setOpenPrograms(programs.filter((program) => program.available).map((program) => ({ id: program.id, label: program.label }))))
      .catch(() => undefined)
    void fetchCodeSnippets()
      .then((nodes) => setSnippets(nodes))
      .catch(() => undefined)
  }, [ready])

  // A note-link card caches the note text, so it drifts when the note changes
  // on disk. Re-read on focus: no polling, and an open dialog or editor is
  // left alone.
  useEffect(() => {
    if (!ready) return undefined
    const refresh = (): void => {
      const controller = controllerRef.current
      if (controller === null || dialogRef.current) return
      void refreshNoteLinks(controller).then((result) => {
        if (result.updated > 0) {
          run([{ type: 'render' }])
          // Refreshed note text is a local element change, so sibling windows see
          // it even though no save effect was requested.
          scheduleLocalBroadcast()
        }
      }).catch(() => undefined)
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [ready, run, scheduleLocalBroadcast])

  const openMenu = useCallback(
    (clientX: number, clientY: number): void => {
      const canvas = canvasRef.current
      const controller = controllerRef.current
      if (canvas === null || controller === null) return
      const rect = canvas.getBoundingClientRect()
      const canvasX = clientX - rect.left
      const canvasY = clientY - rect.top
      // A popout can merge back and, on Windows, ask the Host to pin its own
      // window; the workspace pane cannot reveal files.
      const supportsConversation = conversation?.available() === true
      const context: PurMenuContext = {
        activeFileIsMarkdown: false,
        isPopout,
        isPinned: pinnedRef.current,
        supportsPopout: true,
        supportsPinTop: canPinTop,
        supportsReveal: false,
        codeSnippets: snippetsRef.current,
        openPrograms: openProgramsRef.current,
        ...(supportsConversation
          ? {
            supportsConversation: true,
            hasCurrentConversation: conversation?.hasCurrent() === true,
            directConversation: conversation?.direct() === true,
          }
          : {}),
      }
      const { model, effects } = controller.contextMenu(canvasX, canvasY, context)
      run(effects)
      const world = screenToWorld(controller.state.view, canvasX, canvasY)
      const target = elementAt(controller.state.elements, world.x, world.y, controller.state.view.scale)
      setMenu({ x: clientX, y: clientY, world, ...(target !== null ? { targetId: target.id } : {}), model })
    },
    [run, isPopout, canPinTop, conversation],
  )

  // The sink is memoized ahead of `openMenu`; the ref keeps the entry fresh.
  useEffect(() => {
    openMenuRef.current = openMenu
  }, [openMenu])

  const menuHost = useMemo(
    () =>
      createPurMenuHost(() => {
        const hostDeps = hostDepsRef.current
        if (hostDeps === null) throw new Error('pur pane: menu dispatched before the document loaded')
        return hostDeps
      }),
    [],
  )

  const insertDeps = useMemo((): PurInsertDeps => ({
    webLinkCard: labels.controller.webLinkCard,
    resolveNote: resolveNoteLink,
    run,
    canvas: path,
  }), [labels, path, run])

  // Load the document; recreating the controller drops undo history, so this
  // runs only when the path or the language actually changes.
  useEffect(() => {
    let cancelled = false
    loadedRef.current = false
    loadedViewRef.current = null
    pendingRemoteRef.current = null
    baselineRef.current = null
    setReady(false)
    controllerRef.current = null
    void loadStudioDocument(path).then((document) => {
      if (cancelled) return
      const settings = clientSettingsRef.current
      const controller = new PurController(env, labels.controller, document.elements, document.viewState, {
        snapEnabled: settings.snapEnabled,
        snapDistance: settings.snapDistance,
        autoPanMaxSpeed: settings.autoPanMaxSpeed,
        lineHitTolerance: settings.lineHitTolerance,
      })
      controllerRef.current = controller
      loadedViewRef.current = { ...controller.state.view }
      // A sibling window may have answered the handshake while the file was still
      // loading; apply that newest tree before the pane becomes interactive.
      const pending = pendingRemoteRef.current
      pendingRemoteRef.current = null
      if (pending !== null) {
        runRef.current(controller.applyRemoteDocument(pending.elements))
        if (pending.saved && pending.mtime !== undefined) {
          // A peer's write may have landed while this pane was reading the file;
          // the pending tree is that write, so its version outranks the older read.
          applyRemoteStudioSave(path, controller.state.elements, pending.mtime, controller.state.view)
        } else {
          cacheRemoteStudioDocument(path, controller.state.elements, controller.state.view)
        }
      }
      // A canvas that still embeds its pictures is tens of megabytes of JSON; say so
      // once, because the fix is one menu entry away.
      const embedded = embeddedBytesOf(controller.state.elements)
      const hintBytes = clientSettingsRef.current.largeCanvasHintMb * 1024 * 1024
      if (embedded > hintBytes) {
        showNotice(t('largeEmbeddedHint').replace('{mb}', String(Math.round(embedded / 1048576))).replace('{action}', t('externalizeImages')))
      }
      // The loaded document becomes the first snapshot, so the first edit can be
      // undone instead of landing on an empty stack.
      pushHistory(controller.history, controller.state.elements)
      // The tree shown at load is the baseline the closing flush compares against:
      // closing a pane that only received remote state must not rewrite the file.
      baselineRef.current = {
        elementsJson: JSON.stringify(controller.state.elements),
        view: { ...controller.state.view },
      }
      loadedRef.current = true
      syncRef.current?.noteLocalLoaded(controller.state.elements)
      dirtyRef.current = true
      editedRef.current = false
      setReady(true)
    })
    return () => {
      cancelled = true
      loadedRef.current = false
      // A commit whose broadcast is still debounced must not be lost when the
      // pane switches path or closes; the channel stays open until the flush
      // below resolves, so announce it on the outgoing document's session.
      if (broadcastTimerRef.current !== null) {
        window.clearTimeout(broadcastTimerRef.current)
        broadcastTimerRef.current = null
        const active = controllerRef.current
        if (active !== null) syncRef.current?.announceLocal(active.state.elements)
      }
      const controller = controllerRef.current
      // Never recreate a missing canvas just because its tab was closed or
      // switched away; only an actual edit may bring it into existence.
      const edited = editedRef.current
      if (controller === null || !clientSettingsRef.current.autoSaveEnabled) return
      if (isStudioDocumentMissing(path) && !edited) return
      // Only persist when this pane actually moved away from the state it last
      // loaded, saved or saw written by a peer: an unchanged pane rewriting the
      // same bytes would bump the mtime and make a peer's version stale.
      const baseline = baselineRef.current
      const elementsJson = JSON.stringify(controller.state.elements)
      if (baseline !== null && elementsJson === baseline.elementsJson && !viewChanged(controller.state.view, baseline.view)) return
      const session = syncRef.current
      const live: PurStudioDocument = { elements: controller.state.elements, viewState: controller.state.view }
      const savedElements = structuredClone(controller.state.elements)
      const savedView = { ...controller.state.view }
      let flush: Promise<void>
      flush = saveStudioDocument(path, live).then((stamp) => {
        // The sync effect keeps this channel open until the flush settles so the
        // final version reaches peers instead of leaving them stale.
        session?.announceSaved(savedElements, stamp.mtime)
        if (controllerRef.current === controller) {
          baselineRef.current = { elementsJson, view: savedView }
        }
      }).catch(() => undefined)
      pendingFlushRef.current = flush
      void flush.finally(() => {
        if (pendingFlushRef.current === flush) pendingFlushRef.current = null
      })
    }
  }, [path, labels, env])

  // Cross-window state: one channel session per path. The hello handshake pulls
  // the latest unsaved tree from an already-open pane; local commits announce
  // debounced; writes announce their version stamp. Remote state is applied
  // through `handleRemoteSnapshot`, which never schedules a save.
  useEffect(() => {
    const sessionPath = path
    const session = new PurDocumentSync({
      path,
      // The committed path guard keeps a closing session from reading the next
      // document's tree while its final write report is still in flight.
      readLocal: () => (pathRef.current === sessionPath && loadedRef.current ? controllerRef.current?.state.elements : undefined),
      onRemoteSnapshot: (remote) => {
        if (pathRef.current === sessionPath) applyRemoteRef.current(remote)
      },
      onRemoteSaved: (saved) => {
        if (pathRef.current === sessionPath) applySavedRef.current(saved)
      },
    })
    syncRef.current = session
    session.start()
    return () => {
      // Defensive flush for a debounced commit; the load effect normally flushes
      // it before this cleanup runs.
      if (broadcastTimerRef.current !== null) {
        window.clearTimeout(broadcastTimerRef.current)
        broadcastTimerRef.current = null
        const active = controllerRef.current
        if (active !== null) session.announceLocal(active.state.elements)
      }
      const pending = pendingFlushRef.current
      if (pending === null) {
        if (syncRef.current === session) syncRef.current = null
        session.dispose()
        return
      }
      // The load effect starts a final best-effort write when a pane closes; keep
      // the channel open until it reports its version, bounded by a grace timer so
      // a stalled write cannot leak the channel. An autosave already in flight can
      // still announce through this session while it stays open.
      let disposed = false
      const dispose = (): void => {
        if (disposed) return
        disposed = true
        if (syncRef.current === session) syncRef.current = null
        session.dispose()
      }
      const grace = window.setTimeout(dispose, FINAL_SAVE_ANNOUNCE_GRACE_MS)
      void pending.finally(() => {
        window.clearTimeout(grace)
        dispose()
      })
    }
  }, [path])

  // The host context is refreshed every render; the registration below must not
  // depend on it, or a prop whose identity changes would re-register the
  // commands, notify the palette holder, re-render this pane and loop.
  useEffect(() => {
    const controller = controllerRef.current
    if (controller === null || !ready) return
    hostDepsRef.current = {
      t,
      labels,
      controller,
      path,
      images,
      preferences,
      exportOptions: {
        scale: clientSettingsRef.current.exportScale,
        transparent: clientSettingsRef.current.exportTransparent,
        jpgQuality: clientSettingsRef.current.exportJpgQuality,
      },
      notice: showNotice,
      run,
      openEditor: (kind, id) => setEditor({ kind, id }),
      promptText: (title, initial) => new Promise((resolve) => setPrompt({ title, initial, resolve })),
      pickNote: () => new Promise((resolve) => setPicker({ resolve })),
      ...(onOpenPath === undefined ? {} : { openPath: onOpenPath }),
      reloadSnippets: () => {
        void fetchCodeSnippets()
          .then((nodes) => setSnippets(nodes))
          .catch(() => undefined)
      },
      openPreview: (id, destination) => setPreview({ id, destination }),
      isPopout,
      isPinned: pinnedRef.current,
      canPinTop,
      setPinned,
      ...(conversation === undefined ? {} : { conversation }),
    }
  })

  // Palette commands live while the document is loaded; the palette mirrors
  // them while this file is the active tab.
  useEffect(() => {
    if (!ready) return undefined
    return registerPurPaneCommands(path, createPurPaneHandlers(() => controllerRef.current, () => hostDepsRef.current, menuHost, run))
  }, [path, ready, menuHost, run])

  // Non-passive wheel: zoom must never scroll the workspace.
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null || !ready) return
    return wirePurPaneWheel(canvas, () => controllerRef.current, run)
  }, [ready, run])

  // Native drop: the kernel flow needs the container as `currentTarget`.
  useEffect(() => {
    const container = containerRef.current
    if (container === null || !ready) return
    return wirePurPaneDrop(container, () => controllerRef.current, insertDeps)
  }, [ready, insertDeps])

  // Listen on the window so Ctrl+V works after a click on the canvas even when
  // the browser does not focus the canvas element; editors keep their own paste.
  useEffect(() => {
    if (!ready) return undefined
    const onPaste = (event: ClipboardEvent): void => {
      const target = event.target
      if (target instanceof HTMLElement
        && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return
      const controller = controllerRef.current
      if (controller !== null) pasteIntoCanvas(controller, event, insertDeps)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [ready, insertDeps])

  // Assistive technology cannot read a canvas, so the selection and zoom are
  // mirrored into a polite live region; polling keeps that out of the paint loop.
  useEffect(() => {
    if (!ready) return undefined
    const timer = window.setInterval(() => {
      const controller = controllerRef.current
      if (controller === null) return
      const count = controller.state.selectedIds.size
      const zoom = Math.round(controller.state.view.scale * 100)
      setCanvasStatus(t('ariaCanvasStatus').replace('{count}', String(count)).replace('{zoom}', String(zoom)))
    }, 500)
    return () => {
      window.clearInterval(timer)
    }
  }, [ready, t])

  // The frame loop: advance momentum, repaint when dirty, repaint on resize.
  useEffect(() => {
    if (!ready) return
    const canvas = canvasRef.current
    const container = containerRef.current
    if (canvas === null || container === null) return
    return startPurPaintLoop(container, canvas, {
      env,
      images,
      preferences,
      controller: () => controllerRef.current,
      labels: () => labels.render,
      dirtyRef,
      runningIds: () => runningIdsRef.current,
    })
  }, [ready, labels, env, images])

  if (!ready) return <LoadingState label={t('loadingFile')} />
  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}
    >
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label={t('canvasLabel')}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'none',
          outline: 'none',
        }}
        onPointerLeave={() => {
          if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current)
          setHintState(null)
        }}
        onPointerDown={(event) => {
          if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current)
          setHintState(null)
          event.currentTarget.setPointerCapture(event.pointerId)
          event.currentTarget.focus()
          const controller = controllerRef.current
          if (controller !== null) run(controller.pointerDown(pointerEventOf(event)))
        }}
        onPointerMove={(event) => {
          const controller = controllerRef.current
          if (controller === null) return
          run(controller.pointerMove(pointerEventOf(event)))
          // The canvas has no affordance of its own, so a still pointer explains
          // what a double click would do after a short delay.
          const rect = event.currentTarget.getBoundingClientRect()
          const localX = event.clientX - rect.left
          const localY = event.clientY - rect.top
          if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current)
          hintTimerRef.current = window.setTimeout(() => {
            const active = controllerRef.current
            if (active === null) return
            const world = screenToWorld(active.state.view, localX, localY)
            const element = elementAt(active.state.elements, world.x, world.y, active.state.view.scale)
            // Keep the chip inside the canvas instead of clipping it at an edge.
            const box = containerRef.current
            const maxX = (box?.clientWidth ?? 0) - 180
            const maxY = (box?.clientHeight ?? 0) - 40
            setHintState({
              x: Math.max(4, Math.min(maxX, localX + 14)),
              y: Math.max(4, Math.min(maxY, localY + 14)),
              text: canvasHintFor(element, t),
            })
          }, HINT_DELAY_MS)
        }}
        onPointerUp={(event) => {
          const controller = controllerRef.current
          if (controller !== null) run(controller.pointerUp(pointerEventOf(event)))
        }}
        onDoubleClick={(event) => {
          const controller = controllerRef.current
          if (controller !== null) run(controller.doubleClick(pointerEventOf(event)))
        }}
        onKeyDown={(event) => {
          const controller = controllerRef.current
          if (controller === null) return
          const result = controller.keyDown({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey })
          if (!result.handled) return
          event.preventDefault()
          run(result.effects)
          const accel = event.ctrlKey || event.metaKey
          const key = event.key.toLowerCase()
          if (accel && (key === 'c' || key === 'x')) copySelectedImages(controller)
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div
        role="status"
        aria-live="polite"
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}
      >
        {canvasStatus}
      </div>
      {hintState === null ? null : (
        <div
          className={css.purHint}
          data-pur-hint="true"
          style={{ left: hintState.x, top: hintState.y }}
        >
          {hintState.text}
        </div>
      )}
      <PurPaneOverlays
        t={t}
        labels={labels}
        snippets={snippets}
        onSaveSnippet={async (snippet) => {
          const nodes = await saveCodeSnippet(snippet).catch(() => null)
          if (nodes === null) return false
          setSnippets(nodes)
          return true
        }}
        menu={menu}
        editor={editor}
        prompt={prompt}
        picker={picker}
        notice={notice}
        controller={() => controllerRef.current}
        menuHost={menuHost}
        run={run}
        onMenuActionDone={(id) => {
          if (id !== 'copy' && id !== 'cut') return
          const active = controllerRef.current
          if (active !== null) copySelectedImages(active)
        }}
        closeMenu={() => {
          // Dismissing the drop menu without a choice cancels the pending connection.
          const active = controllerRef.current
          if (active !== null) run(active.cancelPinDrop())
          setMenu(null)
        }}
        closeEditor={() => setEditor(null)}
        closePrompt={() => setPrompt(null)}
        closePicker={() => setPicker(null)}
      />
      {ask.node}
    </div>
  )
}
