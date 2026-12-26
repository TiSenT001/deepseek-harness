import type { JSX } from 'react'
/**
 * File view: routes one vault path to the image, PDF, code, or download card
 * its extension registry entry names, keeps Markdown editing surfaces here
 * (Live Preview document and source) so the reading view stays unaware of
 * them, and hands `.PurStudio` documents to the Pur canvas pane. Every
 * read-only surface offers the file menu on right-click.
 * @module dsh-obsidian-vault/client/ui/files/FileView
 */
import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import type { FileDto, NoteLinkDto } from '../../../protocol.ts'
import type { Translate } from '../../i18n.ts'
import { assetUrl, fetchFile } from '../../api.ts'
import { ErrorState, LoadingState } from '../kit/index.ts'
import type { MenuScene } from '../menu/registry.ts'
import { css } from '../theme.ts'
import { PurStudioLazy, type PurConversationAccess } from '../../pur/integration.ts'
import { AssetView } from './AssetView.tsx'
import { CodeView, formatBytes } from './CodeView.tsx'
import { DocumentEditorLazy } from '../editor/live/lazy.tsx'
import { SourceEditor } from '../editor/SourceEditor.tsx'

/** Props for {@link FileView}. */
export interface FileViewProps {
  readonly t: Translate
  readonly path: string
  /** Markdown editing surface; absent for read-only file kinds. */
  readonly mode?: 'document' | 'source'
  /** Note index links used by document mode for wikilink/image resolution. */
  readonly links?: readonly NoteLinkDto[]
  /** Note title passed into document-mode selection quotes. */
  readonly noteTitle?: string
  /** Present when the file is Markdown; returns to reading. */
  readonly onReading?: () => void
  /** Present when the file is Markdown; switches to the Live Preview document view. */
  readonly onDocument?: () => void
  /** Present when the file is Markdown; switches to the source view. */
  readonly onSource?: () => void
  /** Called after the Markdown editor writes the file. */
  readonly onSaved?: () => void
  /** Open another vault path; the Pur pane navigates to freshly saved canvases. */
  readonly onOpenPath?: (path: string, destination?: 'current' | 'new-tab' | 'right') => void
  /** Open a note link resolved inside the document editor. */
  readonly onOpen?: (path: string, anchor?: string) => void
  /** Create an unresolved wikilink target from the document editor. */
  readonly onCreate?: (target: string) => void
  /** Filter by a tag clicked in the document editor. */
  readonly onTag?: (tag: string) => void
  /** Open the explorer's file menu; the read-only views show the file they render. */
  readonly onMenu?: (scene: MenuScene, x: number, y: number) => void
  /** DSH conversation capability handed to a Pur canvas pane; absent in a popout. */
  readonly purConversation?: PurConversationAccess
}

type State =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly file: FileDto }
  | { readonly status: 'error'; readonly message: string }

/**
 * Build the right-click handler that opens the file menu for the path a
 * read-only view renders. The embedded PDF frame owns its context menu, so
 * there only the surrounding header reaches this handler.
 * @param path - the vault path the view shows.
 * @param onMenu - the page's menu opener; `undefined` leaves right-click native.
 * @returns the handler, or `undefined` when the page offers no menu.
 */
function fileContextMenu(
  path: string,
  onMenu: FileViewProps['onMenu'],
): ((event: ReactMouseEvent<HTMLDivElement>) => void) | undefined {
  if (onMenu === undefined) return undefined
  return (event) => {
    event.preventDefault()
    onMenu({ kind: 'tree-file', path }, event.clientX, event.clientY)
  }
}

/**
 * Render one non-note file.
 * @param props - the path and the language dictionary.
 */
export function FileView({
  t, path, mode, links, noteTitle,
  onReading, onDocument, onSource, onSaved, onOpenPath, onOpen, onCreate, onTag, onMenu, purConversation,
}: FileViewProps): JSX.Element {
  const isPur = /\.(purstudio|canvas)$/i.test(path)
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (isPur) return
    let cancelled = false
    setState({ status: 'loading' })
    void fetchFile(path)
      .then((file) => {
        if (!cancelled) setState({ status: 'ready', file })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ status: 'error', message: cause instanceof Error ? cause.message : String(cause) })
      })
    return () => {
      cancelled = true
    }
  }, [path, attempt, isPur, mode])

  const retry = useCallback(() => setAttempt(value => value + 1), [])
  const contextMenu = fileContextMenu(path, onMenu)

  if (isPur) {
    return (
      <PurStudioLazy
        t={t}
        path={path}
        {...(onOpenPath === undefined ? {} : { onOpenPath })}
        {...(purConversation === undefined ? {} : { conversation: purConversation })}
      />
    )
  }
  // A plugin asset is not a vault file: it has its own preview pane.
  if (path.startsWith('pur-asset:')) return <AssetView t={t} path={path} {...(onMenu === undefined ? {} : { onMenu })} />
  if (state.status === 'loading') return <LoadingState label={t('loadingFile')} />
  if (state.status === 'error') {
    return <ErrorState message={`${t('loadFailed')}: ${state.message}`} retryLabel={t('refresh')} onRetry={retry} />
  }

  const file = state.file
  if (file.kind === 'image') {
    return (
      <div className={css.fileView} onContextMenu={contextMenu}>
        <div className={css.codeHead}>
          <span className={css.codeLang}>{file.ext.toUpperCase()}</span>
          <span className={css.codeMeta}>{file.name} · {formatBytes(file.size)}</span>
        </div>
        <div className={css.fileMedia}>
          <img className={css.fileImage} src={assetUrl(file.path)} alt={file.name} />
        </div>
      </div>
    )
  }
  if (file.kind === 'pdf') {
    return (
      <div className={css.fileView} onContextMenu={contextMenu}>
        <div className={css.codeHead}>
          <span className={css.codeLang}>PDF</span>
          <span className={css.codeMeta}>{file.name} · {formatBytes(file.size)}</span>
        </div>
        <iframe className={css.fileFrame} src={assetUrl(file.path)} title={file.name} />
      </div>
    )
  }

  if (file.kind === 'binary') {
    return (
      <div className={css.fileView} onContextMenu={contextMenu}>
        <div className={css.fileInfo}>
          <div className={css.fileInfoRow}>
            <span className={css.fileInfoKey}>{t('fileMetaName')}</span>
            <span>{file.name}</span>
          </div>
          <div className={css.fileInfoRow}>
            <span className={css.fileInfoKey}>{t('fileMetaType')}</span>
            <span>{file.ext.length === 0 ? file.mime : `.${file.ext}`}</span>
          </div>
          <div className={css.fileInfoRow}>
            <span className={css.fileInfoKey}>{t('fileMetaSize')}</span>
            <span>{formatBytes(file.size)}</span>
          </div>
          {file.mtime === undefined ? null : (
            <div className={css.fileInfoRow}>
              <span className={css.fileInfoKey}>{t('fileMetaModified')}</span>
              <span>{new Date(file.mtime).toLocaleString()}</span>
            </div>
          )}
          <div className={css.codeMeta}>{t('fileBinaryHint')}</div>
          <a
            className={css.fileDownload}
            href={assetUrl(file.path, true)}
            download={file.name}
          >
            {t('download')}
          </a>
        </div>
      </div>
    )
  }

  if (file.kind === 'markdown' && mode === 'document') {
    // A truncated body cannot be edited safely; fall through to the read-only
    // code view with an explicit notice instead of opening a partial document.
    if (!file.truncated && onReading !== undefined && onSource !== undefined) {
      return (
        <DocumentEditorLazy
          key={file.path}
          t={t}
          path={file.path}
          text={file.text ?? ''}
          mtime={file.mtime}
          onReading={onReading}
          onSource={onSource}
          {...(onSaved === undefined ? {} : { onSaved })}
          {...(onMenu === undefined ? {} : { onMenu })}
          {...(onOpen === undefined ? {} : { onOpen })}
          {...(onCreate === undefined ? {} : { onCreate })}
          {...(onTag === undefined ? {} : { onTag })}
          {...(links === undefined ? {} : { links })}
          {...(noteTitle === undefined ? {} : { noteTitle })}
        />
      )
    }
  }

  if (file.kind === 'markdown' && mode !== 'document' && onReading !== undefined && !file.truncated) {
    return (
      <SourceEditor
        key={file.path}
        t={t}
        path={file.path}
        text={file.text ?? ''}
        mtime={file.mtime}
        onReading={onReading}
        {...(onDocument === undefined ? {} : { onDocument })}
        {...(onSaved === undefined ? {} : { onSaved })}
      />
    )
  }

  const truncatedDocument = mode === 'document' && file.kind === 'markdown' && file.truncated
  return (
    <div className={css.fileView} onContextMenu={contextMenu}>
      {truncatedDocument
        ? <div className={css.codeNotice} role="status">{t('editorDocumentTruncated')}</div>
        : null}
      <CodeView
        t={t}
        text={file.text ?? ''}
        language={file.language}
        truncated={file.truncated}
        {...(file.kind === 'markdown' && onReading !== undefined
          ? {
            action: (
              <button type="button" className={css.button} onClick={onReading} aria-label={t('reading')}>
                {t('reading')}
              </button>
            ),
          }
          : {})}
      />
    </div>
  )
}
