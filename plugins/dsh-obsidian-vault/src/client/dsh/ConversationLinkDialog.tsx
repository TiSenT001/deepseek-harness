import type { JSX } from 'react'
/**
 * Centered target chooser for "add to conversation": the current conversation
 * is pinned first, the list filters by title/Workspace/Session id, and a
 * new-conversation action uses the default Workspace. Picking a row or the
 * new action runs the parent's async insertion; a failure keeps the dialog open
 * and shows the error inside it.
 * @module dsh-obsidian-vault/client/dsh/ConversationLinkDialog
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Translate } from '../i18n.ts'
import { Icon } from '../ui/Icon.tsx'
import { css } from '../ui/theme.ts'
import { filterConversationTargets, type ConversationLinkSnapshot } from './targets.ts'

/** Props for {@link ConversationLinkDialog}. */
export interface ConversationLinkDialogProps {
  readonly t: Translate
  /** Dialog heading; selection requests name the selection. */
  readonly title: string
  /** Live chooser snapshot reader. */
  readonly getSnapshot: () => ConversationLinkSnapshot
  /** Subscription to DSH list changes backing the snapshot. */
  readonly subscribe: (listener: () => void) => () => void
  /** Insert into one existing Session; resolves on success, rejects with a user-facing error. */
  readonly onPick: (sessionId: string) => Promise<void>
  /** Create a new conversation in one Workspace and insert; rejects with a user-facing error. */
  readonly onCreate: (workspaceId: string) => Promise<void>
  /** Close the dialog after success, Escape, overlay click, or the close button. */
  readonly onClose: () => void
}

/**
 * Render the conversation chooser.
 * @param props - translator, live target snapshot, insertion callbacks, and close.
 */
export function ConversationLinkDialog({
  t, title, getSnapshot, subscribe, onPick, onCreate, onClose,
}: ConversationLinkDialogProps): JSX.Element {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const searchRef = useRef<HTMLInputElement>(null)
  const restoreRef = useRef<Element | null>(null)

  // Focus returns to the trigger after the dialog closes, when that element survived the menu.
  useEffect(() => {
    restoreRef.current = document.activeElement
    return () => {
      const target = restoreRef.current
      if (target instanceof HTMLElement && target.isConnected) target.focus()
    }
  }, [])

  useEffect(() => {
    if (!busy) searchRef.current?.focus()
  }, [busy])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || busy) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const filtered = useMemo(() => filterConversationTargets(snapshot.targets, query), [snapshot.targets, query])
  const newWorkspace = snapshot.newWorkspace

  const close = (): void => {
    if (!busy) onClose()
  }

  const run = async (work: () => Promise<void>): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await work()
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setBusy(false)
    }
  }

  return (
    <div
      className={`${css.dialogLayer} ${css.dialogLayerCenter}`}
      role="presentation"
      onMouseDown={close}
    >
      <div
        className={`${css.dialog} ${css.purCanvasDialog} ov-conv-link-dialog`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-busy={busy}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={css.dialogHead}>
          <span className={css.dialogTitle}>{title}</span>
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
          <p className="ov-conv-link-hint">{t('convLinkHint')}</p>
          {snapshot.available
            ? null
            : <div className={css.dialogError} role="alert">{t('convUnavailable')}</div>}
          <label className={`${css.purCanvasSearch} ov-conv-link-search`}>
            <Icon name="search" size={14} />
            <input
              ref={searchRef}
              className={`${css.purCanvasSearchInput} ov-conv-link-search-input`}
              value={query}
              placeholder={t('convLinkSearchPlaceholder')}
              aria-label={t('convLinkSearchPlaceholder')}
              disabled={busy}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || busy) return
                event.preventDefault()
                const first = filtered[0]
                if (first !== undefined) void run(() => onPick(first.sessionId))
              }}
            />
          </label>
          {snapshot.available && filtered.length === 0
            ? (
              <div className={`${css.purCanvasEmpty} ov-conv-link-empty`}>
                {query.trim() === '' ? t('convLinkEmpty') : t('convLinkNoMatch')}
              </div>
            )
            : (
              <ul className={`${css.purCanvasList} ov-conv-link-list`} aria-label={t('convLinkListLabel')}>
                {filtered.map(target => (
                  <li key={target.sessionId}>
                    <button
                      type="button"
                      className={`${css.purCanvasRow} ov-conv-link-row ${target.current ? 'ov-conv-link-row-current' : ''}`.trim()}
                      title={target.title}
                      data-session-id={target.sessionId}
                      disabled={busy}
                      onClick={() => { void run(() => onPick(target.sessionId)) }}
                    >
                      <Icon name="note" size={15} />
                      <span className={`${css.purCanvasRowMain} ov-conv-link-row-main`}>
                        <span className={`${css.purCanvasRowName} ov-conv-link-row-title`}>
                          <span className="ov-conv-link-row-name">{target.title}</span>
                          {target.current
                            ? <span className="ov-conv-link-badge">{t('convLinkCurrent')}</span>
                            : null}
                        </span>
                        <span className={`${css.purCanvasRowPath} ov-conv-link-row-workspace`}>
                          {target.workspaceName ?? t('convLinkUngrouped')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {error === undefined ? null : <div className={css.dialogError} role="alert">{error}</div>}
          <div className="ov-conv-link-new">
            <button
              type="button"
              className={`${css.dialogButton} ov-conv-link-new-button`}
              disabled={busy || newWorkspace === undefined || !snapshot.available}
              onClick={() => {
                if (newWorkspace !== undefined) void run(() => onCreate(newWorkspace.id))
              }}
            >
              <Icon name="newNote" size={14} />
              <span>{busy ? t('convLinkAdding') : t('convLinkNew')}</span>
            </button>
            <span className="ov-conv-link-new-workspace">
              {newWorkspace === undefined
                ? t('convLinkNoWorkspace')
                : t('convLinkNewWorkspace').replace('{workspace}', newWorkspace.name)}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
