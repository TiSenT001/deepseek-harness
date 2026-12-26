import type { JSX } from 'react'
/**
 * The Markdown import dialog: pick local `.md`/`.markdown` files, choose a
 * target folder, and write them into the vault with collision-safe names.
 * @module dsh-obsidian-vault/client/ui/MarkdownImportDialog
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { ApiError } from '../api-core.ts'
import { createNote, deleteEntry, fetchFile, fetchPurClientSettings, saveNote } from '../api-vault.ts'
import type { Translate } from '../i18n.ts'
import { Icon } from './Icon.tsx'
import { Select, type SelectOption } from './kit/index.ts'
import {
  DEFAULT_MARKDOWN_IMPORT_MAX_BYTES,
  formatImportFileSize,
  importMarkdownFiles,
  isMarkdownImportName,
  type MarkdownImportFailure,
  type MarkdownImportFailureCode,
  type MarkdownImportFile,
  type MarkdownImportResult,
  type MarkdownPathState,
} from './markdown-import.ts'
import { css } from './theme.ts'

/** Props for {@link MarkdownImportDialog}. */
export interface MarkdownImportDialogProps {
  readonly t: Translate
  /** Folder preselected in the target dropdown; `''` is the vault root. */
  readonly initialFolder: string
  /** Every folder path in the current tree, root excluded. */
  readonly folders: readonly string[]
  /** Every path in the current tree, used for case-insensitive name collision checks. */
  readonly existingPaths: ReadonlySet<string>
  /** Called after a batch when at least one file was written or failed. */
  readonly onImported: (result: MarkdownImportResult) => void
  /** Called with true while a batch runs and false when it settles. */
  readonly onBusy?: (busy: boolean) => void
  /** Close the dialog; ignored while a batch runs. */
  readonly onClose: () => void
}

/** One local file waiting in the dialog's list. */
interface PendingFile {
  readonly id: number
  readonly file: File
  readonly name: string
  readonly size: number
}

/** Counts of one finished batch, shown above the failure list. */
interface ImportSummary {
  readonly done: number
  readonly failed: number
}

const FAILURE_REASON_KEYS: Record<MarkdownImportFailureCode, Parameters<Translate>[0]> = {
  unsupported: 'markdownImportReasonUnsupported',
  'too-large': 'markdownImportReasonTooLarge',
  decode: 'markdownImportReasonDecode',
  create: 'markdownImportReasonCreate',
  save: 'markdownImportReasonSave',
  read: 'markdownImportReasonRead',
}

/** Localized reason for one failure; save cleanup failures have their own copy. */
function failureReason(t: Translate, failure: MarkdownImportFailure, maxBytes: number): string {
  if (failure.code === 'save' && failure.cleanupFailed === true) return t('markdownImportReasonSaveCleanup')
  return t(FAILURE_REASON_KEYS[failure.code]).replace('{limit}', formatImportFileSize(maxBytes))
}

/** Dedupe key: the same local file selected twice keeps one list row. */
function pendingKey(entry: PendingFile): string {
  return `${entry.name}:${entry.size}:${entry.file.lastModified}`
}

/**
 * Probe one candidate path through the vault file route. `fetchFile` reads the
 * real file metadata, so a note written outside the Host index is still seen;
 * only a 404 counts as absent, and any other failure rejects so the importer
 * reports that file instead of writing blindly.
 * @param path - vault-relative candidate path.
 * @returns whether the path is absent, an empty file, or holds content.
 */
async function probeVaultPath(path: string): Promise<MarkdownPathState> {
  try {
    const file = await fetchFile(path)
    const mtime = file.mtime
    if (file.size === 0) return mtime === undefined ? { kind: 'empty' } : { kind: 'empty', mtime }
    return mtime === undefined ? { kind: 'content' } : { kind: 'content', mtime }
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 404) return { kind: 'absent' }
    throw cause
  }
}

/**
 * Render the Markdown import dialog.
 * @param props - translator, tree folders and paths, and page callbacks.
 */
export function MarkdownImportDialog({
  t, initialFolder, folders, existingPaths, onImported, onBusy, onClose,
}: MarkdownImportDialogProps): JSX.Element {
  const [files, setFiles] = useState<readonly PendingFile[]>([])
  const [folder, setFolder] = useState(initialFolder)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [failures, setFailures] = useState<readonly MarkdownImportFailure[]>([])
  const [summary, setSummary] = useState<ImportSummary | undefined>()
  const [progress, setProgress] = useState<{ readonly done: number; readonly total: number } | undefined>()
  const [dragActive, setDragActive] = useState(false)
  const [maxBytes, setMaxBytes] = useState(DEFAULT_MARKDOWN_IMPORT_MAX_BYTES)
  const dialogRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const chooseRef = useRef<HTMLButtonElement>(null)
  const nextId = useRef(1)

  useEffect(() => {
    chooseRef.current?.focus()
  }, [])

  // The Host's configured per-note limit is the one saveNote enforces; keep the
  // default when settings cannot be read so the pre-check still catches large files.
  useEffect(() => {
    let cancelled = false
    void fetchPurClientSettings().then((settings) => {
      if (!cancelled && Number.isFinite(settings.maxFileBytes) && settings.maxFileBytes > 0) {
        setMaxBytes(settings.maxFileBytes)
      }
    }).catch(() => {
      // Settings are optional here; the default limit applies.
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || busy) return
      // The kit Select closes its listbox on Escape while the menu is open; let
      // that first press dismiss the list instead of the whole dialog.
      if (dialogRef.current?.querySelector('.ov-select-menu') !== null) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const close = (): void => {
    if (!busy) onClose()
  }

  const folderOptions = useMemo<readonly SelectOption[]>(() => {
    const listed = folder === '' || folders.includes(folder) ? folders : [folder, ...folders]
    return [
      { value: '', label: t('vaultRoot') },
      ...listed.map(path => ({ value: path, label: path })),
    ]
  }, [folder, folders, t])

  const addFiles = useCallback((incoming: readonly File[]): void => {
    if (incoming.length === 0) return
    const accepted = incoming.filter(file => isMarkdownImportName(file.name))
    const ignored = incoming.filter(file => !isMarkdownImportName(file.name)).map(file => file.name)
    setError(ignored.length === 0 ? undefined : t('markdownImportUnsupported').replace('{names}', ignored.join(', ')))
    if (accepted.length === 0) return
    const entries: PendingFile[] = accepted.map((file) => {
      const id = nextId.current
      nextId.current += 1
      return { id, file, name: file.name, size: file.size }
    })
    setFiles((previous) => {
      const keys = new Set(previous.map(pendingKey))
      const additions = entries.filter((entry) => {
        const key = pendingKey(entry)
        if (keys.has(key)) return false
        keys.add(key)
        return true
      })
      return additions.length === 0 ? previous : [...previous, ...additions]
    })
  }, [t])

  const removeFile = (id: number): void => {
    if (busy) return
    setFiles(previous => previous.filter(entry => entry.id !== id))
  }

  const pickFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = Array.from(event.target.files ?? [])
    event.target.value = ''
    addFiles(chosen)
  }

  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    if (!busy) setDragActive(true)
  }

  const onDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    const next = event.relatedTarget
    if (next instanceof Node && event.currentTarget.contains(next)) return
    setDragActive(false)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    setDragActive(false)
    if (busy) return
    addFiles(Array.from(event.dataTransfer.files))
  }

  const runImport = async (): Promise<void> => {
    if (busy || files.length === 0) return
    const batch = files
    setBusy(true)
    onBusy?.(true)
    setError(undefined)
    setFailures([])
    setSummary(undefined)
    setProgress(undefined)
    let closeAfter = false
    try {
      const inputs: MarkdownImportFile[] = []
      const pendingIndexByInput: number[] = []
      const readFailures: MarkdownImportFailure[] = []
      for (let index = 0; index < batch.length; index += 1) {
        const entry = batch[index]
        if (entry === undefined) continue
        try {
          const buffer = await entry.file.arrayBuffer()
          inputs.push({ name: entry.name, bytes: new Uint8Array(buffer) })
          pendingIndexByInput.push(index)
        } catch (cause) {
          readFailures.push({
            sourceIndex: index,
            sourceName: entry.name,
            code: 'read',
            detail: cause instanceof Error ? cause.message : String(cause),
          })
        }
      }
      const result: MarkdownImportResult = inputs.length === 0
        ? { succeeded: [], failed: [] }
        : await importMarkdownFiles(inputs, folder, {
          existingPaths,
          probePath: probeVaultPath,
          createNote,
          saveNote,
          deleteEntry,
          maxBytes,
          fallbackName: t('markdownImportFallbackName'),
          onProgress: (done, total) => setProgress({ done, total }),
        })
      const pendingIndexOf = (inputIndex: number): number => pendingIndexByInput[inputIndex] ?? inputIndex
      const succeeded = result.succeeded.map((item) => {
        const mapped = pendingIndexOf(item.sourceIndex)
        return { ...item, sourceIndex: mapped, sourceName: batch[mapped]?.name ?? item.sourceName }
      })
      const batchFailures = result.failed.map((item) => {
        const mapped = pendingIndexOf(item.sourceIndex)
        return { ...item, sourceIndex: mapped, sourceName: batch[mapped]?.name ?? item.sourceName }
      })
      const allFailures = [...readFailures, ...batchFailures].sort((left, right) => left.sourceIndex - right.sourceIndex)
      const failedIndexes = new Set(allFailures.map(item => item.sourceIndex))
      setFailures(allFailures)
      setFiles(previous => previous.filter((_, index) => failedIndexes.has(index)))
      setSummary({ done: succeeded.length, failed: allFailures.length })
      if (succeeded.length > 0 || allFailures.length > 0) onImported({ succeeded, failed: allFailures })
      closeAfter = allFailures.length === 0
    } catch (cause) {
      setError(t('markdownImportFailed').replace('{error}', cause instanceof Error ? cause.message : String(cause)))
    } finally {
      setBusy(false)
      onBusy?.(false)
    }
    if (closeAfter) onClose()
  }

  return (
    <div
      className={css.dialogLayer}
      role="presentation"
      onMouseDown={close}
    >
      <div
        ref={dialogRef}
        className={`${css.dialog} ov-md-import-dialog`}
        role="dialog"
        aria-modal="true"
        aria-label={t('markdownImportTitle')}
        aria-busy={busy}
        onMouseDown={event => event.stopPropagation()}
      >
        <header className={css.dialogHead}>
          <span className={css.dialogTitle}>{t('markdownImportTitle')}</span>
          <button
            type="button"
            className={css.dialogClose}
            aria-label={t('close')}
            title={t('close')}
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={14} />
          </button>
        </header>
        <div className={css.dialogBody}>
          <div
            className="ov-md-import-picker"
            data-dragging={dragActive}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            <button
              ref={chooseRef}
              type="button"
              className={`${css.dialogButton} ov-md-import-choose`}
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="files" size={14} />
              <span>{t('markdownImportChooseFiles')}</span>
            </button>
            <span className="ov-md-import-drop-hint">{t('markdownImportDropHint')}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.markdown,text/markdown"
              multiple
              aria-label={t('markdownImportChooseFiles')}
              style={{ display: 'none' }}
              onChange={pickFiles}
            />
          </div>

          <div className="ov-md-import-files-head">
            <span>{t('markdownImportListLabel')}</span>
            {files.length === 0
              ? null
              : (
                <span className="ov-md-import-count">
                  {t('markdownImportSelectedCount').replace('{count}', String(files.length))}
                </span>
              )}
          </div>
          {files.length === 0
            ? <p className="ov-md-import-empty">{t('markdownImportEmpty')}</p>
            : (
              <ul className="ov-md-import-files">
                {files.map(item => (
                  <li key={item.id} className="ov-md-import-file">
                    <span className="ov-md-import-file-icon" aria-hidden="true">
                      <Icon name="note" size={13} />
                    </span>
                    <span className="ov-md-import-file-name" title={item.name}>{item.name}</span>
                    <span className="ov-md-import-file-size">{formatImportFileSize(item.size)}</span>
                    <button
                      type="button"
                      className="ov-md-import-remove"
                      aria-label={t('markdownImportRemoveNamed').replace('{name}', item.name)}
                      title={t('markdownImportRemoveNamed').replace('{name}', item.name)}
                      disabled={busy}
                      onClick={() => removeFile(item.id)}
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

          <div className="ov-md-import-folder">
            <span className="ov-md-import-folder-label">{t('markdownImportFolder')}</span>
            <Select
              value={folder}
              options={folderOptions}
              onChange={setFolder}
              ariaLabel={t('markdownImportFolder')}
            />
          </div>

          <p className={css.dialogHint}>{t('markdownImportRenameHint')}</p>
          <p className={css.dialogHint}>{t('markdownImportAttachmentsHint')}</p>

          {busy
            ? (
              <p className="ov-md-import-progress" role="status">
                {progress === undefined
                  ? t('markdownImportBusy')
                  : t('markdownImportProgress')
                    .replace('{done}', String(progress.done))
                    .replace('{total}', String(progress.total))}
              </p>
            )
            : null}

          {error === undefined ? null : <div className={css.dialogError} role="alert">{error}</div>}

          {failures.length === 0
            ? null
            : (
              <div className="ov-md-import-failures" role="alert">
                <div className="ov-md-import-failures-title">{t('markdownImportFailedTitle')}</div>
                {summary === undefined
                  ? null
                  : (
                    <div className="ov-md-import-summary">
                      {t('markdownImportPartial')
                        .replace('{done}', String(summary.done))
                        .replace('{failed}', String(summary.failed))}
                    </div>
                  )}
                <ul className="ov-md-import-failure-list">
                  {failures.map((failure, index) => (
                    <li key={`${failure.sourceIndex}:${failure.sourceName}:${index}`} className="ov-md-import-failure">
                      <span className="ov-md-import-failure-name">{failure.sourceName}</span>
                      <span className="ov-md-import-failure-reason">{failureReason(t, failure, maxBytes)}</span>
                      {failure.detail === undefined
                        ? null
                        : <span className="ov-md-import-failure-detail">{failure.detail}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

          <div className={css.dialogActions}>
            <button type="button" className={css.dialogButton} disabled={busy} onClick={close}>
              {t('cancel')}
            </button>
            <button
              type="button"
              className={`${css.dialogButton} ${css.dialogButtonPrimary}`.trim()}
              disabled={busy || files.length === 0}
              onClick={() => { void runImport() }}
            >
              {busy ? t('markdownImportBusy') : t('markdownImportAction')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
