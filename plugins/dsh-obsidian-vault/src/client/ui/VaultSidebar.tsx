/**
 * Compact vault view for the DSH right Sidebar: filter and pick a note, then
 * read it in place without leaving the conversation. The full workspace keeps
 * owning tabs, charts, and canvas; this view is intentionally one note deep.
 * @module dsh-obsidian-vault/client/ui/VaultSidebar
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { JSX } from 'react'
import { createT, detectLang } from '../i18n.ts'
import { markdownPaths } from './note-merge.ts'
import { NoteView } from './NoteView.tsx'
import { useVaultData } from './useVaultData.ts'
import { LoadingState } from './kit/index.ts'

const SURFACE = 'var(--dsw-alias-bg-base, #1e1e1e)'
const TEXT = 'var(--dsw-alias-label-primary, #e5e5e5)'
const MUTED = 'var(--dsw-alias-label-tertiary, #8b8b94)'
const HOVER = 'var(--dsw-alias-bg-layer-2, rgba(255,255,255,0.06))'
const BORDER = 'var(--dsw-alias-border-l2, rgba(255,255,255,0.12))'
const ACCENT = 'var(--dsw-alias-brand-primary, #4d6bfe)'
const STORAGE_KEY = 'dsh.obsidian.sidebar.note'

/** Read the last note opened in the compact Sidebar view. */
function readStoredNote(): string | undefined {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? undefined
  } catch {
    return undefined
  }
}

/** Remember one note path for the next compact Sidebar visit. */
function storeNote(path: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, path)
  } catch {
    // A disabled localStorage only loses the Sidebar selection preference.
  }
}

/** Props for {@link VaultSidebar}. */
export interface VaultSidebarProps {
  /** Open a note in the main workspace; absent when the host has no main panel. */
  readonly onOpenMain?: (path: string) => void
}

/**
 * Render the compact knowledge-base view inside the right Sidebar.
 * @param props - optional main-workspace navigation.
 * @returns the sidebar page.
 */
export function VaultSidebar({ onOpenMain }: VaultSidebarProps = {}): JSX.Element {
  const t = useMemo(() => createT(detectLang()), [])
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string | undefined>(readStoredNote)
  const scrollRef = useRef<HTMLDivElement>(null)
  const { status, tree, note, backlinks, error, reload } = useVaultData(selected)
  const files = useMemo(() => markdownPaths(tree, ''), [tree])
  const visible = useMemo(() => {
    const query = filter.trim().toLowerCase()
    return files.filter((path) => query === '' || path.toLowerCase().includes(query))
  }, [files, filter])
  const labels = useMemo(() => ({ code: { copyLabel: t('copyLabel'), copiedLabel: t('copiedLabel') }, footnotes: t('footnotes') }), [t])

  useEffect(() => {
    if (files.length > 0 && (selected === undefined || !files.includes(selected))) setSelected(files[0])
  }, [files, selected])

  useEffect(() => {
    if (selected !== undefined) storeNote(selected)
  }, [selected])

  if (status === undefined) return <div style={{ height: '100%', background: SURFACE }}><LoadingState label={t('loadingNote')} /></div>
  return (
    <div data-vault-sidebar="true" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: SURFACE, color: TEXT, fontSize: 13 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', borderBottom: `1px solid ${BORDER}` }}>
        <strong style={{ flex: 1, fontWeight: 600 }}>{t('vault')}</strong>
        {onOpenMain === undefined || selected === undefined
          ? null
          : (
            <button
              type="button"
              onClick={() => onOpenMain(selected)}
              title={t('openInMain')}
              aria-label={t('openInMain')}
              style={{ border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', padding: '2px 4px' }}
            >
              ↗
            </button>
          )}
        <button
          type="button"
          onClick={() => void reload()}
          title={t('refresh')}
          aria-label={t('refresh')}
          style={{ border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', padding: '2px 4px' }}
        >
          ↻
        </button>
      </div>
      <input
        data-vault-filter="true"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder={t('filterPlaceholder')}
        aria-label={t('filterPlaceholder')}
        style={{ margin: '8px 10px', padding: '5px 7px', border: `1px solid ${BORDER}`, borderRadius: 4, background: 'transparent', color: TEXT, outline: 'none' }}
      />
      <div style={{ overflow: 'auto', maxHeight: '38%', flexShrink: 0, borderBottom: `1px solid ${BORDER}`, padding: '0 4px 6px' }}>
        {visible.length === 0
          ? <div style={{ padding: 10, color: MUTED }}>{t('noResults')}</div>
          : visible.map((path) => (
            <button
              key={path}
              data-note-path={path}
              type="button"
              onClick={() => setSelected(path)}
              title={path}
              style={{
                display: 'block', width: '100%', textAlign: 'left', padding: '4px 6px', border: 'none', borderRadius: 4,
                cursor: 'pointer', background: path === selected ? HOVER : 'transparent', color: path === selected ? ACCENT : TEXT,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
            >
              {path.replace(/\.md$/i, '')}
            </button>
          ))}
      </div>
      <div data-vault-reader="true" ref={scrollRef} style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 10px 16px' }}>
        {error !== undefined
          ? <div style={{ padding: 12, color: MUTED }}>{t('loadFailed')}: {error}</div>
          : selected === undefined
            ? <div style={{ padding: 12, color: MUTED }}>{t('noResults')}</div>
            : note === undefined
              ? <LoadingState label={t('loadingNote')} />
              : (
                <NoteView
                  t={t}
                  labels={labels}
                  note={note}
                  scrollRef={scrollRef}
                  onOpen={path => setSelected(path)}
                  onCreate={() => undefined}
                  onTag={() => undefined}
                  onPathFilter={() => undefined}
                  backlinks={backlinks}
                  onMenu={() => undefined}
                />
              )}
      </div>
    </div>
  )
}
