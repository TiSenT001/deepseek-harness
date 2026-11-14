/** Rendering of one unified patch as a single numbered column. */

import type { CSSProperties, ReactNode } from 'react'

const WRAP: CSSProperties = {
  border: '1px solid var(--dsw-alias-border-l1)',
  borderRadius: 6,
  overflow: 'auto',
  maxHeight: 280,
  fontSize: 11,
  lineHeight: '16px',
  fontFamily: 'monospace',
  whiteSpace: 'pre',
}

const GUTTER: CSSProperties = {
  textAlign: 'right',
  padding: '0 4px',
  color: 'var(--dsw-alias-label-secondary)',
  background: 'var(--dsw-alias-bg-layer-1)',
  userSelect: 'none',
}

const CELL: CSSProperties = { padding: '0 6px', overflow: 'hidden' }

/**
 * Render a unified patch. Hunk headers carry `data-hunk` so the toolbar can
 * jump between change blocks.
 * @param props - patch text and an optional line-comment callback.
 * @returns the patch view.
 */
export function DiffView({ text, onComment, highlight }: {
  readonly text: string
  readonly onComment?: (path: string, side: 'L' | 'R', line: number) => void
  readonly highlight?: { readonly path: string; readonly side: 'L' | 'R'; readonly line: number } | null
}): ReactNode {
  const marked = (file: string, side: 'L' | 'R', line: number | null): boolean => {
    if (highlight === undefined || highlight === null || line === null) return false
    return highlight.path === file && highlight.side === side && highlight.line === line
  }
  return (
    <div style={WRAP}>
      {toUnifiedRows(text).map((row, index) => row.kind === 'header'
        ? (
          <div
            key={index}
            {...(row.text.startsWith('@@') ? { 'data-hunk': true } : {})}
            style={{ padding: '2px 6px', color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-2)' }}
          >
            {row.text}
          </div>
        )
        : (
          <div
            key={index}
            style={{
              display: 'grid',
              gridTemplateColumns: '38px 38px minmax(0, 1fr)',
              background: marked(row.file, 'L', row.oldNo) || marked(row.file, 'R', row.newNo)
                ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent)'
                : undefined,
            }}
          >
            {onComment === undefined || row.oldNo === null
              ? <span id={marked(row.file, 'L', row.oldNo) ? lineId(row.file, 'L', row.oldNo ?? 0) : undefined} style={GUTTER}>{row.oldNo ?? ''}</span>
              : (
                <button
                  type="button"
                  id={marked(row.file, 'L', row.oldNo) ? lineId(row.file, 'L', row.oldNo) : undefined}
                  title={`${row.file}:${row.oldNo}`}
                  style={{ ...GUTTER, border: 'none', cursor: 'pointer' }}
                  onClick={() => { if (row.oldNo !== null) onComment(row.file, 'L', row.oldNo) }}
                >
                  {row.oldNo}
                </button>
              )}
            {onComment === undefined || row.newNo === null
              ? <span id={marked(row.file, 'R', row.newNo) ? lineId(row.file, 'R', row.newNo ?? 0) : undefined} style={GUTTER}>{row.newNo ?? ''}</span>
              : (
                <button
                  type="button"
                  id={marked(row.file, 'R', row.newNo) ? lineId(row.file, 'R', row.newNo) : undefined}
                  title={`${row.file}:${row.newNo}`}
                  style={{ ...GUTTER, border: 'none', cursor: 'pointer' }}
                  onClick={() => { if (row.newNo !== null) onComment(row.file, 'R', row.newNo) }}
                >
                  {row.newNo}
                </button>
              )}
            <span style={{
              ...CELL,
              background: row.sign === '-' ? 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent)'
                : row.sign === '+' ? 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent)'
                  : undefined,
            }}>
              {row.text}
            </span>
          </div>
        ))}
    </div>
  )
}

/**
 * DOM id of one commentable line.
 * @param file - repository-relative path.
 * @param side - compared side.
 * @param line - line number.
 * @returns the element id used for scrolling.
 */
export function lineId(file: string, side: 'L' | 'R', line: number): string {
  return `scm-line-${side}-${encodeURIComponent(file)}-${line}`
}

/** One header row or one numbered line of a single-column patch. */
export type UnifiedRow =
  | { readonly kind: 'header'; readonly text: string }
  | {
    readonly kind: 'line'
    readonly file: string
    readonly text: string
    readonly sign: string
    readonly oldNo: number | null
    readonly newNo: number | null
  }

/** Patch metadata that names files without carrying content. */
const FILE_META = /^(--- |\+\+\+ |index |new file|deleted file)/

/**
 * Turn one unified patch into numbered single-column rows. Hunk headers and file
 * metadata (renames, mode changes, binary notices) stay visible as header rows;
 * content lines carry their old and new line numbers.
 * @param text - unified patch.
 * @returns headers and lines with their old and new line numbers.
 */
export function toUnifiedRows(text: string): readonly UnifiedRow[] {
  const rows: UnifiedRow[] = []
  let oldNo = 0
  let newNo = 0
  let file = ''
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('diff --git')) {
      const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line)
      if (match !== null) file = match[2] ?? match[1] ?? file
      rows.push({ kind: 'header', text: file.length === 0 ? line : file })
      continue
    }
    if (line.startsWith('@@')) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
      if (match !== null) {
        oldNo = Number.parseInt(match[1] ?? '0', 10)
        newNo = Number.parseInt(match[2] ?? '0', 10)
      }
      rows.push({ kind: 'header', text: line })
      continue
    }
    if (FILE_META.test(line) || line.startsWith('\\')) continue
    if (line.startsWith('-')) {
      rows.push({ kind: 'line', file, text: line, sign: '-', oldNo, newNo: null })
      oldNo += 1
      continue
    }
    if (line.startsWith('+')) {
      rows.push({ kind: 'line', file, text: line, sign: '+', oldNo: null, newNo })
      newNo += 1
      continue
    }
    if (line.startsWith(' ')) {
      rows.push({ kind: 'line', file, text: line, sign: ' ', oldNo, newNo })
      oldNo += 1
      newNo += 1
      continue
    }
    // Remaining lines are metadata a reader still needs: renames, mode changes, binary notices.
    if (line.length > 0) rows.push({ kind: 'header', text: line })
  }
  return rows
}
