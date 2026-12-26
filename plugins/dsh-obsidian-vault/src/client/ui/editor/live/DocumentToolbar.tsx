import type { JSX } from 'react'
/**
 * Formatting toolbar for the Live Preview document editor: headings, inline
 * styles, links, lists, quote, code block, table, image insertion, undo/redo.
 * Every control carries a localized label, `title`, and `aria-label`.
 * @module dsh-obsidian-vault/client/ui/editor/live/DocumentToolbar
 */
import type { Translate } from '../../../i18n.ts'
import { Select } from '../../kit/select.tsx'
import type { FormatAction, HeadingLevel } from './markdown-commands.ts'

/** Props for {@link DocumentToolbar}. */
export interface DocumentToolbarProps {
  readonly t: Translate
  readonly headingLevel: HeadingLevel
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly onAction: (action: FormatAction) => void
  readonly onHeading: (level: HeadingLevel) => void
  readonly onUndo: () => void
  readonly onRedo: () => void
  readonly onImage: () => void
}

interface ToolButton {
  readonly key: string
  readonly label: string
  readonly run: () => void
  readonly disabled?: boolean
}

/**
 * Render the document format toolbar.
 * @param props - translator, current heading level, history flags, and handlers.
 */
export function DocumentToolbar({
  t, headingLevel, canUndo, canRedo, onAction, onHeading, onUndo, onRedo, onImage,
}: DocumentToolbarProps): JSX.Element {
  const headingOptions = [
    { value: '0', label: t('editorParagraph') },
    { value: '1', label: 'H1' },
    { value: '2', label: 'H2' },
    { value: '3', label: 'H3' },
    { value: '4', label: 'H4' },
    { value: '5', label: 'H5' },
    { value: '6', label: 'H6' },
  ]
  const groups: readonly (readonly ToolButton[])[] = [
    [
      { key: 'bold', label: t('editorBold'), run: () => onAction('bold') },
      { key: 'italic', label: t('editorItalic'), run: () => onAction('italic') },
      { key: 'strike', label: t('editorStrikethrough'), run: () => onAction('strikethrough') },
      { key: 'code', label: t('editorInlineCode'), run: () => onAction('inline-code') },
      { key: 'link', label: t('editorLink'), run: () => onAction('link') },
      { key: 'wikilink', label: t('editorWikilink'), run: () => onAction('wikilink') },
    ],
    [
      { key: 'ul', label: t('editorUnorderedList'), run: () => onAction('unordered-list') },
      { key: 'ol', label: t('editorOrderedList'), run: () => onAction('ordered-list') },
      { key: 'task', label: t('editorTaskList'), run: () => onAction('task-list') },
      { key: 'quote', label: t('editorQuote'), run: () => onAction('quote') },
    ],
    [
      { key: 'codeblock', label: t('editorCodeBlock'), run: () => onAction('code-block') },
      { key: 'table', label: t('editorTable'), run: () => onAction('table') },
      { key: 'image', label: t('editorImage'), run: onImage },
    ],
    [
      { key: 'undo', label: t('editorUndo'), run: onUndo, disabled: !canUndo },
      { key: 'redo', label: t('editorRedo'), run: onRedo, disabled: !canRedo },
    ],
  ]

  return (
    <div className="ov-lp-toolbar" role="toolbar" aria-label={t('editorToolbar')}>
      <div className="ov-lp-tool-heading">
        <Select
          value={String(headingLevel)}
          options={headingOptions}
          ariaLabel={t('editorHeading')}
          className="ov-lp-heading-select"
          onChange={(value) => onHeading(Number(value) as HeadingLevel)}
        />
      </div>
      {/* The scroll region is separate so the themed heading listbox is never
          clipped by the toolbar's horizontal scroll container. */}
      <div className="ov-lp-tool-scroll">
        {groups.map((group, index) => (
          <span key={`g${index}`} className="ov-lp-tool-group">
            {index > 0 ? <span className="ov-lp-tool-sep" aria-hidden="true" /> : null}
            {group.map(button => (
              <button
                key={button.key}
                type="button"
                className="ov-lp-tool"
                title={button.label}
                aria-label={button.label}
                disabled={button.disabled === true}
                onClick={button.run}
              >
                {button.label}
              </button>
            ))}
          </span>
        ))}
      </div>
    </div>
  )
}
