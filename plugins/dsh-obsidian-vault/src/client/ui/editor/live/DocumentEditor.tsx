import type { JSX } from 'react'
/**
 * Live Preview Markdown document editor: a CodeMirror 6 surface whose inactive
 * lines hide Markdown markers and render typography, images, checkboxes,
 * tables, callouts, and frontmatter while active lines keep editable source.
 * It adds a formatting toolbar, autosave with conflict handling, find/replace,
 * image insertion, and Ctrl/Cmd+click link activation; the host page supplies
 * navigation callbacks and the chunk loader.
 * @module dsh-obsidian-vault/client/ui/editor/live/DocumentEditor
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { indentUnit } from '@codemirror/language'
import { closeSearchPanel, openSearchPanel, search, searchKeymap, searchPanelOpen } from '@codemirror/search'
import { EditorState, Prec, type StateCommand } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { fetchFile, saveNote, writeAsset } from '../../../api.ts'
import type { Translate } from '../../../i18n.ts'
import type { NoteLinkDto } from '../../../../protocol.ts'
import { appendImageToCanvas, createCanvasWithImage } from '../../canvas-link.ts'
import { ImageInsertDialog, type ImageInsertMode } from '../../ImageInsertDialog.tsx'
import { css } from '../../theme.ts'
import { newlineContinuation, type EditResult } from '../source-edit.ts'
import { DocumentToolbar } from './DocumentToolbar.tsx'
import { resolveMarkdownHref } from './link-targets.ts'
import { analyzeBlocks, headingForSelection } from './markdown-blocks.ts'
import {
  formatDocument,
  headingLevelAt,
  setHeadingLevel,
  type FormatAction,
  type HeadingLevel,
} from './markdown-commands.ts'
import { previewExtensions, updatePreviewConfig, type PreviewConfig, type PreviewLabels } from './preview-decorations.ts'
import { SaveController, type SaveState, type SaveTransport } from './save-controller.ts'

/** Menu scene passed to the host's context menu for a non-empty selection. */
export interface DocumentEditorMenuScene {
  readonly kind: 'editor'
  readonly path: string
  readonly selection: string
  /** Note title for the quote block; the host's note title when provided. */
  readonly title?: string
  /** Nearest heading at or before the selection; absent when none precedes it. */
  readonly heading?: string
}

/** Props for {@link DocumentEditor}. */
export interface DocumentEditorProps {
  readonly t: Translate
  /** Vault-relative Markdown path. */
  readonly path: string
  /** Full note text the host already fetched; only the initial text is read. */
  readonly text: string
  /** Modification time that text came from; `undefined` disables the stale check. */
  readonly mtime: number | undefined
  /** Leave the editor for the reading view. */
  readonly onReading: () => void
  /** Leave the editor for the source view. */
  readonly onSource: () => void
  /** Called after a successful write so the host reloads the note index. */
  readonly onSaved?: () => void
  /** Open the host context menu for a non-empty selection. */
  readonly onMenu?: (scene: DocumentEditorMenuScene, x: number, y: number) => void
  /** Open one resolved wikilink or note link. */
  readonly onOpen?: (path: string, anchor?: string) => void
  /** Create an unresolved wikilink target. */
  readonly onCreate?: (target: string) => void
  /** Filter by a tag clicked with Ctrl/Cmd. */
  readonly onTag?: (tag: string) => void
  /** Note index links, used to resolve wikilinks and image embeds like reading view. */
  readonly links?: readonly NoteLinkDto[]
  /** Note title passed through to the selection menu for quote blocks. */
  readonly noteTitle?: string
  /** Autosave debounce; defaults to 800ms. */
  readonly autoSaveMs?: number
}

/** Apply one pure edit result through a single CodeMirror transaction. */
function applyEditResult(view: EditorView, result: EditResult): void {
  const current = view.state.doc.toString()
  if (result.text === current) {
    view.dispatch({ selection: { anchor: result.start, head: result.end }, scrollIntoView: true })
    return
  }
  view.dispatch({
    changes: { from: 0, to: current.length, insert: result.text },
    selection: { anchor: result.start, head: result.end },
    userEvent: 'input.format',
    scrollIntoView: true,
  })
}

/** Run one formatting action on the editor's main selection. */
function runFormatAction(view: EditorView, action: FormatAction): void {
  const { from, to } = view.state.selection.main
  applyEditResult(view, formatDocument(view.state.doc.toString(), from, to, action))
}

/** Set or toggle the heading level of the main selection's lines. */
function runHeadingAction(view: EditorView, level: HeadingLevel): void {
  const { from, to } = view.state.selection.main
  applyEditResult(view, setHeadingLevel(view.state.doc.toString(), from, to, level))
}

/** Run a state command through the editor view, then keep focus in the editor. */
function runStateCommand(view: EditorView, command: StateCommand): void {
  command({ state: view.state, dispatch: transaction => view.dispatch(transaction) })
  view.focus()
}

/** Text selected in the editor, joined across multiple ranges. */
function selectionText(view: EditorView): string {
  return view.state.selection.ranges
    .map(range => view.state.sliceDoc(range.from, range.to))
    .filter(text => text.length > 0)
    .join('\n')
}

/** Selected text plus the line where the main selection starts. */
function selectionDetails(view: EditorView): { readonly text: string; readonly line: number } | undefined {
  const text = selectionText(view)
  if (text.length === 0) return undefined
  return { text, line: view.state.doc.lineAt(view.state.selection.main.from).number - 1 }
}

/** Read one clipboard or dropped file as a data URL. */
function readDataUrl(file: File, failureMessage: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error(failureMessage))
    reader.readAsDataURL(file)
  })
}

/** Phrases the CodeMirror search panel reads through `state.phrase`. */
function searchPhrases(t: Translate): Record<string, string> {
  return {
    Find: t('editorFind'),
    Replace: t('editorReplace'),
    next: t('editorFindNext'),
    previous: t('editorFindPrev'),
    all: t('editorSearchAll'),
    'match case': t('editorSearchMatchCase'),
    regexp: t('editorSearchRegexp'),
    'by word': t('editorSearchByWord'),
    replace: t('editorReplaceOne'),
    'replace all': t('editorReplaceAll'),
    close: t('close'),
    'current match': t('editorSearchCurrentMatch'),
    'on line': t('editorSearchOnLine'),
    'Go to line': t('editorGotoLine'),
    go: t('editorGoto'),
    'replaced match on line $': t('editorReplacedOnLine'),
    'replaced $ matches': t('editorReplacedMatches'),
  }
}

/** Widget labels derived from the active translator. */
function previewLabels(t: Translate): PreviewLabels {
  return {
    taskToggle: t('editorTaskToggle'),
    frontmatterEdit: t('editorFrontmatterEdit'),
    tableEdit: t('editorTableEdit'),
    codeEdit: t('editorCodeEdit'),
  }
}

/**
 * Initial caret offset: after the frontmatter so its properties render
 * collapsed on open instead of showing raw YAML.
 */
function initialAnchorFor(text: string): number {
  const analysis = analyzeBlocks(text)
  if (analysis.frontmatter === undefined) return 0
  return analysis.lines[analysis.frontmatter.toLine + 1]?.from ?? analysis.frontmatter.to
}

/** Preview configuration for one note and its current link index. */
function previewConfigOf(t: Translate, path: string, links: readonly NoteLinkDto[] | undefined): PreviewConfig {
  return {
    notePath: path,
    ...(links === undefined ? {} : { links }),
    labels: previewLabels(t),
  }
}

/**
 * Render the Live Preview document editor for one note.
 * @param props - note text and mtime, view switches, navigation callbacks, and labels.
 */
export function DocumentEditor(props: DocumentEditorProps): JSX.Element {
  const { t, path, text, mtime, links } = props
  const rootRef = useRef<HTMLDivElement | null>(null)
  const mountRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const controllerRef = useRef<SaveController | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const queueImagesRef = useRef<((files: readonly File[]) => void) | undefined>(undefined)
  const pendingInsertPosRef = useRef<number | undefined>(undefined)
  const rightClickSelectionRef = useRef<{ readonly text: string; readonly line: number } | undefined>(undefined)
  const filesInputRef = useRef<HTMLInputElement | null>(null)
  const leavingRef = useRef(false)

  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' })
  const [dirty, setDirty] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [pendingFiles, setPendingFiles] = useState<readonly File[] | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [headingLevel, setHeadingLevel] = useState<HeadingLevel>(() => headingLevelAt(text, initialAnchorFor(text)))
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  /** Leave the editor after flushing dirty text; a conflict keeps it open. */
  const leave = useCallback(async (go: () => void): Promise<void> => {
    if (leavingRef.current) return
    const controller = controllerRef.current
    if (controller === null || !controller.dirty) {
      go()
      return
    }
    leavingRef.current = true
    try {
      const ok = await controller.flushOnLeave()
      if (ok) go()
    } finally {
      leavingRef.current = false
    }
  }, [])

  /** Reload the conflict document from disk and reset the baseline. */
  const reloadFromDisk = useCallback((): void => {
    const view = viewRef.current
    const controller = controllerRef.current
    if (view === null || controller === null) return
    setNotice(undefined)
    void fetchFile(path)
      .then((file) => {
        if (viewRef.current !== view) return
        const next = file.text ?? ''
        controller.reload(next, file.mtime)
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: next },
          selection: { anchor: 0 },
          userEvent: 'input.reload',
        })
        view.focus()
      })
      .catch((cause: unknown) => {
        setNotice(`${propsRef.current.t('loadFailed')}: ${cause instanceof Error ? cause.message : String(cause)}`)
      })
  }, [path])

  // The editor owns its document once mounted; text and mtime are initial
  // baselines, and a path change rebuilds the view and save controller.
  useEffect(() => {
    const root = rootRef.current
    const mount = mountRef.current
    if (root === null || mount === null) return
    const initial = propsRef.current
    const translate = initial.t
    const anchor = initialAnchorFor(initial.text)
    setSaveState({ kind: 'idle' })
    setDirty(false)
    setUploading(false)
    setPendingFiles(undefined)
    setNotice(undefined)
    setHeadingLevel(headingLevelAt(initial.text, anchor))
    setCanUndo(false)
    setCanRedo(false)

    const transport: SaveTransport = {
      save: (notePath, content, baseMtime) => saveNote(notePath, content, baseMtime),
    }
    const controller = new SaveController({
      path: initial.path,
      initialText: initial.text,
      mtime: initial.mtime,
      transport,
      ...(initial.autoSaveMs === undefined ? {} : { delayMs: initial.autoSaveMs }),
      onState: (state, isDirty) => {
        setSaveState(state)
        setDirty(isDirty)
      },
      onSaved: () => { propsRef.current.onSaved?.() },
    })
    controllerRef.current = controller

    /** Queue image files for the placement dialog, remembering the caret. */
    const queueImages = (files: readonly File[]): void => {
      const images = files.filter(file => file.type.startsWith('image/'))
      if (images.length === 0) return
      pendingInsertPosRef.current = viewRef.current?.state.selection.main.head
      setPendingFiles(images)
    }
    queueImagesRef.current = queueImages

    const enterCommand = (view: EditorView): boolean => {
      const selection = view.state.selection
      if (selection.ranges.length !== 1 || !selection.main.empty) return false
      const from = selection.main.from
      const line = view.state.doc.lineAt(from)
      const continuation = newlineContinuation(line.text, from - line.from)
      if (continuation === null) return false
      view.dispatch({
        changes: { from, to: from, insert: continuation },
        selection: { anchor: from + continuation.length },
        userEvent: 'input',
      })
      return true
    }

    const formatKey = (action: FormatAction) => (view: EditorView): boolean => {
      runFormatAction(view, action)
      return true
    }

    const previewConfig = previewConfigOf(translate, initial.path, initial.links)
    const state = EditorState.create({
      doc: initial.text,
      selection: { anchor },
      extensions: [
        markdown(),
        history(),
        search({ top: true }),
        EditorState.phrases.of(searchPhrases(translate)),
        EditorState.tabSize.of(2),
        indentUnit.of('  '),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          'aria-label': translate('editorDocumentLabel'),
          spellcheck: 'false',
          autocapitalize: 'off',
        }),
        ...previewExtensions(previewConfig),
        Prec.highest(keymap.of([
          { key: 'Mod-b', run: formatKey('bold') },
          { key: 'Mod-i', run: formatKey('italic') },
          { key: 'Mod-k', run: formatKey('link') },
          { key: 'Enter', run: enterCommand },
          { key: 'Tab', run: indentMore },
          { key: 'Shift-Tab', run: indentLess },
        ])),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        EditorView.domEventHandlers({
          paste: (event) => {
            const files = [...((event as ClipboardEvent).clipboardData?.files ?? [])]
            if (!files.some(file => file.type.startsWith('image/'))) return false
            event.preventDefault()
            queueImages(files)
            return true
          },
          drop: (event) => {
            const files = [...((event as DragEvent).dataTransfer?.files ?? [])]
            if (files.length === 0) return false
            event.preventDefault()
            queueImages(files)
            return true
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) controller.change(update.state.doc.toString())
          if (update.docChanged || update.selectionSet) {
            const level = headingLevelAt(update.state.doc.toString(), update.state.selection.main.head)
            setHeadingLevel(current => (current === level ? current : level))
            const nextUndo = undoDepth(update.state) > 0
            const nextRedo = redoDepth(update.state) > 0
            setCanUndo(current => (current === nextUndo ? current : nextUndo))
            setCanRedo(current => (current === nextRedo ? current : nextRedo))
          }
        }),
      ],
    })
    const view = new EditorView({ state, parent: mount })
    viewRef.current = view

    /** Activate a Ctrl/Cmd+clicked link or tag. */
    const activateLink = (element: HTMLElement): void => {
      const current = propsRef.current
      const kind = element.getAttribute('data-ov-link')
      if (kind === 'external') {
        const href = element.getAttribute('data-ov-href') ?? ''
        if (href.length > 0) window.open(href, '_blank', 'noopener,noreferrer')
        return
      }
      if (kind === 'wiki') {
        const action = element.getAttribute('data-ov-kind')
        if (action === 'open') {
          const target = element.getAttribute('data-ov-path') ?? ''
          const anchor = element.getAttribute('data-ov-anchor') ?? undefined
          if (target.length > 0) current.onOpen?.(target, anchor)
        } else if (action === 'new') {
          const target = element.getAttribute('data-ov-target') ?? ''
          if (target.length > 0) current.onCreate?.(target)
        }
        return
      }
      if (kind === 'tag') {
        const tag = element.getAttribute('data-ov-tag') ?? ''
        if (tag.length > 0) current.onTag?.(tag)
        return
      }
      if (kind === 'markdown') {
        const href = element.getAttribute('data-ov-href') ?? ''
        const action = resolveMarkdownHref(href, {
          notePath: current.path,
          ...(current.links === undefined ? {} : { links: current.links }),
        })
        if (action === undefined) return
        if (action.kind === 'external') window.open(action.href, '_blank', 'noopener,noreferrer')
        else if (action.kind === 'open') current.onOpen?.(action.path, action.anchor)
      }
    }

    /** Remember the selection before a right-click and activate modified clicks. */
    const onMouseDownCapture = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest('[role="dialog"]') !== null) return
      if (event.button === 2) {
        rightClickSelectionRef.current = selectionDetails(view)
        return
      }
      if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) return
      const target = event.target
      if (!(target instanceof Element)) return
      const link = target.closest<HTMLElement>('[data-ov-link]')
      if (link === null || !root.contains(link)) return
      event.preventDefault()
      event.stopPropagation()
      activateLink(link)
    }

    /** Editor-scoped shortcuts that must not reach the page-wide handlers. */
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.target instanceof Element && event.target.closest('[role="dialog"]') !== null) return
      const accel = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (accel && key === 'f') {
        event.preventDefault()
        event.stopPropagation()
        if (!searchPanelOpen(view.state)) openSearchPanel(view)
        return
      }
      if (accel && key === 's') {
        event.preventDefault()
        event.stopPropagation()
        void controller.saveNow(false)
        return
      }
      if (accel && key === 'e') {
        event.preventDefault()
        event.stopPropagation()
        void leave(() => propsRef.current.onReading())
        return
      }
      if (accel && (key === 'b' || key === 'i' || key === 'k')) {
        if (event.defaultPrevented) return
        event.preventDefault()
        event.stopPropagation()
        runFormatAction(view, key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'link')
        view.focus()
        return
      }
      if (event.key === 'Escape' && searchPanelOpen(view.state)) {
        event.preventDefault()
        event.stopPropagation()
        closeSearchPanel(view)
        view.focus()
      }
    }

    root.addEventListener('mousedown', onMouseDownCapture, true)
    root.addEventListener('keydown', onKeyDown)
    view.focus()

    return () => {
      root.removeEventListener('mousedown', onMouseDownCapture, true)
      root.removeEventListener('keydown', onKeyDown)
      queueImagesRef.current = undefined
      rightClickSelectionRef.current = undefined
      view.destroy()
      viewRef.current = null
      controller.dispose()
      controllerRef.current = null
    }
  }, [leave, path])

  // Follow a refreshed note index or language without rebuilding the editor.
  useEffect(() => {
    const view = viewRef.current
    if (view === null) return
    updatePreviewConfig(view, previewConfigOf(t, path, links))
  }, [links, path, t])

  /** Open the search panel from the header or toolbar. */
  const openFind = useCallback((): void => {
    const view = viewRef.current
    if (view === null) return
    openSearchPanel(view)
  }, [])

  /** Toolbar action handlers. */
  const onAction = useCallback((action: FormatAction): void => {
    const view = viewRef.current
    if (view === null) return
    runFormatAction(view, action)
    view.focus()
  }, [])

  const onHeading = useCallback((level: HeadingLevel): void => {
    const view = viewRef.current
    if (view === null) return
    runHeadingAction(view, level)
    view.focus()
  }, [])

  const onUndo = useCallback((): void => {
    const view = viewRef.current
    if (view !== null) runStateCommand(view, undo)
  }, [])

  const onRedo = useCallback((): void => {
    const view = viewRef.current
    if (view !== null) runStateCommand(view, redo)
  }, [])

  /** Confirm the image insertion dialog and insert the embeds. */
  const applyInsert = useCallback((mode: ImageInsertMode): void => {
    const files = pendingFiles ?? []
    setPendingFiles(undefined)
    const view = viewRef.current
    if (files.length === 0 || view === null) return
    const position = pendingInsertPosRef.current ?? view.state.selection.main.head
    void (async () => {
      setUploading(true)
      setNotice(undefined)
      try {
        let offset = 0
        for (const file of files) {
          const dataUrl = await readDataUrl(file, propsRef.current.t('imageUploadFailed'))
          const alt = file.name.replace(/\.[^.]+$/, '') || propsRef.current.t('untitled')
          let snippet: string
          if (mode.kind === 'file') {
            snippet = `\n![[${await writeAsset(file.name, dataUrl)}]]\n`
          } else {
            const placed = mode.kind === 'new-canvas'
              ? await createCanvasWithImage(mode.name, file.name, dataUrl)
              : await appendImageToCanvas(mode.path, file.name, dataUrl)
            snippet = `\n![${alt}](${placed.link})\n`
          }
          const activeView = viewRef.current
          if (activeView === null) return
          const at = Math.min(position + offset, activeView.state.doc.length)
          activeView.dispatch({
            changes: { from: at, insert: snippet },
            selection: { anchor: at + snippet.length },
            userEvent: 'input',
          })
          offset += snippet.length
        }
        viewRef.current?.focus()
      } catch (cause) {
        setNotice(`${propsRef.current.t('imageUploadFailed')}: ${cause instanceof Error ? cause.message : String(cause)}`)
      } finally {
        setUploading(false)
      }
    })()
  }, [pendingFiles])

  const status = saveState.kind === 'saving'
    ? t('saving')
    : saveState.kind === 'saved' && !dirty
      ? t('saved')
      : dirty
        ? t('unsaved')
        : t('editorHint')
  const imageName = t('editorImageDefaultName').replace(
    '{name}',
    path.split('/').pop()?.replace(/\.md$/i, '') || t('untitled'),
  )

  return (
    <div
      ref={rootRef}
      className={`${css.editorView} ov-lp-editor`}
      onContextMenu={(event) => {
        if (event.target instanceof Element && event.target.closest('[role="dialog"]') !== null) return
        const onMenu = propsRef.current.onMenu
        const view = viewRef.current
        if (onMenu === undefined || view === null) return
        const details = rightClickSelectionRef.current ?? selectionDetails(view)
        rightClickSelectionRef.current = undefined
        if (details === undefined || details.text.trim().length === 0) return
        const heading = headingForSelection(analyzeBlocks(view.state.doc.toString()), details.line)
        const title = propsRef.current.noteTitle
        event.preventDefault()
        onMenu({
          kind: 'editor',
          path,
          selection: details.text,
          ...(title === undefined || title.length === 0 ? {} : { title }),
          ...(heading === undefined ? {} : { heading }),
        }, event.clientX, event.clientY)
      }}
    >
      <div className={css.codeHead}>
        <span className={css.codeLang}>{t('modeDocument')}</span>
        <span className={css.codeMeta}>{t('editorHint')}</span>
        <span className={css.codeActions}>
          <button type="button" className={css.button} onClick={openFind} aria-label={t('editorFind')} title={t('editorFind')}>
            {t('editorFind')}
          </button>
          <button
            type="button"
            className={css.button}
            onClick={() => { void leave(() => propsRef.current.onReading()) }}
            aria-label={t('reading')}
            title={t('reading')}
          >
            {t('reading')}
          </button>
          <button
            type="button"
            className={css.button}
            onClick={() => { void leave(() => propsRef.current.onSource()) }}
            aria-label={t('source')}
            title={t('source')}
          >
            {t('source')}
          </button>
        </span>
      </div>
      <DocumentToolbar
        t={t}
        headingLevel={headingLevel}
        canUndo={canUndo}
        canRedo={canRedo}
        onAction={onAction}
        onHeading={onHeading}
        onUndo={onUndo}
        onRedo={onRedo}
        onImage={() => filesInputRef.current?.click()}
      />
      {saveState.kind === 'conflict'
        ? (
          <div className={css.editorConflict} role="alert">
            <span className={css.editorConflictText}>{t('conflictTitle')}</span>
            <button type="button" className={css.button} onClick={reloadFromDisk}>{t('conflictReload')}</button>
            <button type="button" className={css.button} onClick={() => { void controllerRef.current?.saveNow(true) }}>
              {t('conflictOverwrite')}
            </button>
          </div>
        )
        : null}
      {saveState.kind === 'error'
        ? <div className={css.codeNotice} role="alert">{t('saveFailed')}: {saveState.message}</div>
        : null}
      {notice === undefined ? null : <div className={css.codeNotice} role="alert">{notice}</div>}
      {uploading ? <div className={css.codeNotice}>{t('imageUploading')}</div> : null}
      <div ref={mountRef} className="ov-lp-surface" />
      <div className={`${css.editorStatus} ov-lp-status`}>{status}</div>
      <input
        ref={filesInputRef}
        type="file"
        accept="image/*"
        multiple
        className="ov-lp-file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])]
          event.currentTarget.value = ''
          queueImagesRef.current?.(files)
        }}
      />
      {pendingFiles === undefined
        ? null
        : (
          <ImageInsertDialog
            t={t}
            count={pendingFiles.length}
            defaultName={imageName}
            onCancel={() => setPendingFiles(undefined)}
            onConfirm={applyInsert}
          />
        )}
    </div>
  )
}
