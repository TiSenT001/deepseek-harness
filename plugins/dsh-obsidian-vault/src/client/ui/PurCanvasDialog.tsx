import type { JSX } from 'react'
/**
 * The shared Pur canvas chooser opened from the rail canvas icon and the home
 * page card: searchable list of existing canvases, new canvas, or PureRef import.
 * @module dsh-obsidian-vault/client/ui/PurCanvasDialog
 */
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import type { Translate } from '../i18n.ts'
import { canvasFolderOf, filterCanvases, listCanvases, type CanvasOption } from './canvas-link.ts'
import { suggestedCanvasName } from './canvas-import.ts'
import { Icon, type IconName } from './Icon.tsx'
import { css } from './theme.ts'

/** The three ways to enter a canvas. */
type CanvasMode = 'open' | 'new' | 'pur'

/** Mode tab metadata. */
const MODES: readonly { readonly id: CanvasMode; readonly label: Parameters<Translate>[0]; readonly icon: IconName }[] = [
  { id: 'open', label: 'canvasOpenExisting', icon: 'files' },
  { id: 'new', label: 'canvasNew', icon: 'newNote' },
  { id: 'pur', label: 'canvasOpenPur', icon: 'canvas' },
]

/** Props for {@link PurCanvasDialog}. */
export interface PurCanvasDialogProps {
  readonly t: Translate
  readonly onClose: () => void
  /** Open an existing canvas path in the workspace. */
  readonly onOpenCanvas: (path: string) => void
  /** Create a new empty canvas and open it. */
  readonly onCreateCanvas: (name: string) => Promise<void>
  /** Import a PureRef file as a new canvas and open it. */
  readonly onImportPur: (file: File, name: string) => Promise<void>
}

/**
 * Render the canvas chooser.
 * @param props - translator and the three canvas actions.
 */
export function PurCanvasDialog({ t, onClose, onOpenCanvas, onCreateCanvas, onImportPur }: PurCanvasDialogProps): JSX.Element {
  const [mode, setMode] = useState<CanvasMode>('open')
  const [canvases, setCanvases] = useState<readonly CanvasOption[] | undefined>()
  const [listFailed, setListFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [name, setName] = useState(() => t('pur.newCanvasName'))
  const [purFile, setPurFile] = useState<File | undefined>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const searchRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    void listCanvases().then((items) => {
      if (cancelled) return
      setCanvases(items)
      setListFailed(false)
    }).catch(() => {
      if (cancelled) return
      setCanvases([])
      setListFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (busy) return
    if (mode === 'open') searchRef.current?.focus()
    else if (mode === 'new') {
      nameRef.current?.focus()
      nameRef.current?.select()
    }
  }, [busy, mode])

  useEffect(() => {
    if (busy || mode !== 'pur' || purFile === undefined) return
    nameRef.current?.focus()
    nameRef.current?.select()
  }, [busy, mode, purFile])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || busy) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const filtered = useMemo(() => filterCanvases(canvases ?? [], query), [canvases, query])

  const close = (): void => {
    if (!busy) onClose()
  }

  const chooseMode = (next: CanvasMode): void => {
    if (busy) return
    setMode(next)
    setError(undefined)
    if (next === 'new') setName(t('pur.newCanvasName'))
    if (next === 'pur') {
      setPurFile(undefined)
      setName('')
    }
  }

  const openCanvas = (path: string): void => {
    if (busy) return
    onOpenCanvas(path)
    onClose()
  }

  const create = async (): Promise<void> => {
    const trimmed = name.trim()
    if (busy || trimmed === '') return
    setBusy(true)
    setError(undefined)
    try {
      await onCreateCanvas(trimmed)
      onClose()
    } catch {
      setError(t('canvasCreateFailed'))
      setBusy(false)
    }
  }

  const chooseFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file === undefined) return
    if (!/\.(pur|purz)$/i.test(file.name)) {
      setPurFile(undefined)
      setError(t('pur.importFailed'))
      return
    }
    setPurFile(file)
    const suggested = suggestedCanvasName(file.name)
    setName(suggested === '' ? t('pur.newCanvasName') : suggested)
    setError(undefined)
  }

  const importPur = async (): Promise<void> => {
    const trimmed = name.trim()
    if (busy || purFile === undefined || trimmed === '') return
    setBusy(true)
    setError(undefined)
    try {
      await onImportPur(purFile, trimmed)
      onClose()
    } catch {
      setError(t('pur.importFailed'))
      setBusy(false)
    }
  }

  return (
    <div
      className={css.dialogLayer}
      role="presentation"
      onMouseDown={close}
    >
      <div
        className={`${css.dialog} ${css.purCanvasDialog}`}
        role="dialog"
        aria-modal="true"
        aria-label={t('canvasDialogTitle')}
        aria-busy={busy}
        onMouseDown={event => event.stopPropagation()}
      >
        <header className={css.dialogHead}>
          <span className={css.dialogTitle}>{t('canvasDialogTitle')}</span>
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
          <div className={css.purCanvasModes} role="group" aria-label={t('canvasDialogTitle')}>
            {MODES.map((entry) => {
              const active = entry.id === mode
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`${css.purCanvasMode} ${active ? css.purCanvasModeActive : ''}`.trim()}
                  aria-pressed={active}
                  disabled={busy}
                  onClick={() => chooseMode(entry.id)}
                >
                  <Icon name={entry.icon} size={14} />
                  <span>{t(entry.label)}</span>
                </button>
              )
            })}
          </div>

          {mode === 'open'
            ? (
              <>
                <label className={css.purCanvasSearch}>
                  <Icon name="search" size={14} />
                  <input
                    ref={searchRef}
                    className={css.purCanvasSearchInput}
                    value={query}
                    placeholder={t('canvasSearchPlaceholder')}
                    aria-label={t('canvasSearchPlaceholder')}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      event.preventDefault()
                      const first = filtered[0]
                      if (first !== undefined) openCanvas(first.path)
                    }}
                  />
                </label>
                {canvases === undefined
                  ? <p className={css.purCanvasHint}>{t('loadingVaults')}</p>
                  : listFailed
                    ? <div className={css.dialogError} role="alert">{t('canvasListFailed')}</div>
                    : filtered.length === 0
                      ? (
                        <div className={css.purCanvasEmpty}>
                          {query.trim() === '' ? t('canvasEmpty') : t('canvasNoMatch')}
                        </div>
                      )
                      : (
                        <ul className={css.purCanvasList}>
                          {filtered.map(canvas => (
                            <li key={canvas.path}>
                              <button
                                type="button"
                                className={css.purCanvasRow}
                                title={canvas.path}
                                disabled={busy}
                                onClick={() => openCanvas(canvas.path)}
                              >
                                <Icon name="canvas" size={15} />
                                <span className={css.purCanvasRowMain}>
                                  <span className={css.purCanvasRowName}>{canvas.name}</span>
                                  <span className={css.purCanvasRowPath}>
                                    {canvasFolderOf(canvas.path) === '' ? t('vaultRoot') : canvasFolderOf(canvas.path)}
                                  </span>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
              </>
            )
            : null}

          {mode === 'new'
            ? (
              <div className={css.purCanvasField}>
                <label className={css.purCanvasFieldLabel} htmlFor="ov-pur-canvas-new-name">
                  {t('canvasNamePlaceholder')}
                </label>
                <input
                  ref={nameRef}
                  id="ov-pur-canvas-new-name"
                  className={css.dialogInput}
                  value={name}
                  placeholder={t('canvasNamePlaceholder')}
                  aria-label={t('canvasNamePlaceholder')}
                  disabled={busy}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    void create()
                  }}
                />
              </div>
            )
            : null}

          {mode === 'pur'
            ? (
              <>
                <p className={css.purCanvasHint}>{t('canvasPurHint')}</p>
                <div className={css.purCanvasFileRow}>
                  <button
                    type="button"
                    className={css.dialogButton}
                    disabled={busy}
                    onClick={() => fileRef.current?.click()}
                  >
                    <Icon name="canvas" size={14} />
                    <span>{t('canvasChoosePurFile')}</span>
                  </button>
                  {purFile === undefined ? null : <span className={css.purCanvasFileName}>{purFile.name}</span>}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pur,.purz"
                  style={{ display: 'none' }}
                  onChange={chooseFile}
                />
                {purFile === undefined
                  ? null
                  : (
                    <div className={css.purCanvasField}>
                      <label className={css.purCanvasFieldLabel} htmlFor="ov-pur-canvas-import-name">
                        {t('canvasNamePlaceholder')}
                      </label>
                      <input
                        ref={nameRef}
                        id="ov-pur-canvas-import-name"
                        className={css.dialogInput}
                        value={name}
                        placeholder={t('canvasNamePlaceholder')}
                        aria-label={t('canvasNamePlaceholder')}
                        disabled={busy}
                        onChange={(event) => setName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter') return
                          event.preventDefault()
                          void importPur()
                        }}
                      />
                    </div>
                  )}
              </>
            )
            : null}

          {error === undefined ? null : <div className={css.dialogError} role="alert">{error}</div>}

          <div className={css.dialogActions}>
            <button type="button" className={css.dialogButton} disabled={busy} onClick={close}>
              {t('cancel')}
            </button>
            {mode === 'new'
              ? (
                <button
                  type="button"
                  className={`${css.dialogButton} ${css.dialogButtonPrimary}`.trim()}
                  disabled={busy || name.trim() === ''}
                  onClick={() => { void create() }}
                >
                  {t('create')}
                </button>
              )
              : mode === 'pur'
                ? (
                  <button
                    type="button"
                    className={`${css.dialogButton} ${css.dialogButtonPrimary}`.trim()}
                    disabled={busy || purFile === undefined || name.trim() === ''}
                    onClick={() => { void importPur() }}
                  >
                    {busy ? t('canvasImporting') : t('canvasImportAction')}
                  </button>
                )
                : null}
          </div>
        </div>
      </div>
    </div>
  )
}
