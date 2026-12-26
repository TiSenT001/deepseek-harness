import type { JSX } from 'react'
/**
 * Explorer toolbar: new note, new folder, Markdown import, collapse all.
 * @module dsh-obsidian-vault/client/ui/explorer/Toolbar
 */
import type { Translate } from '../../i18n.ts'
import { Icon } from '../Icon.tsx'
import { css } from '../theme.ts'

/** Props for {@link ExplorerToolbar}. */
export interface ExplorerToolbarProps {
  readonly t: Translate
  readonly folder: string
  readonly onCreateNote: (folder: string) => void
  readonly onCreateFolder: (folder: string) => void
  /** Open the Markdown import dialog for the current folder. */
  readonly onImportMarkdown: () => void
  /** A batch is being written; the import button stays disabled until it settles. */
  readonly importing?: boolean
  readonly onCollapseAll: () => void
  /** Whether the tree currently hides attachments. */
  readonly notesOnly: boolean
  /** Flip the notes-only display switch. */
  readonly onToggleNotesOnly: () => void
}

/**
 * Arrow-into-tray glyph for Markdown import. The shared icon set has no import
 * symbol yet, so the toolbar carries this local glyph in the same stroke style.
 */
function ImportMarkdownIcon(): JSX.Element {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <polyline points="7 10 12 15 17 10" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </svg>
  )
}

/**
 * Render the toolbar above the tree.
 * @param props - current folder and file actions.
 */
export function ExplorerToolbar({
  t, folder, onCreateNote, onCreateFolder, onImportMarkdown, importing = false, onCollapseAll, notesOnly,
  onToggleNotesOnly,
}: ExplorerToolbarProps): JSX.Element {
  return (
    <div className={css.explorerTools}>
      <button type="button" className={css.explorerTool} title={t('newNote')} aria-label={t('newNote')} onClick={() => onCreateNote(folder)}>
        <Icon name="newNote" size={14} />
      </button>
      <button type="button" className={css.explorerTool} title={t('newFolder')} aria-label={t('newFolder')} onClick={() => onCreateFolder(folder)}>
        <Icon name="newFolder" size={14} />
      </button>
      <button
        type="button"
        className={css.explorerTool}
        title={t('markdownImportTitle')}
        aria-label={t('markdownImportTitle')}
        disabled={importing}
        onClick={onImportMarkdown}
      >
        <ImportMarkdownIcon />
      </button>
      <button type="button" className={css.explorerTool} title={t('collapseAll')} aria-label={t('collapseAll')} onClick={onCollapseAll}>
        <Icon name="collapseAll" size={14} />
      </button>
      <button
        type="button"
        className={css.explorerTool}
        title={t('notesOnlyHint')}
        aria-label={t('notesOnly')}
        aria-pressed={notesOnly}
        data-on={notesOnly}
        onClick={onToggleNotesOnly}
      >
        <Icon name="note" size={14} />
      </button>
    </div>
  )
}
