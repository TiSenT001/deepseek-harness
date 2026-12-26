/**
 * Block-level analysis for the Live Preview document editor: frontmatter,
 * fenced code, tables, callouts, headings, lists/tasks, quotes, horizontal
 * rules, and multi-line comments, with the exact source ranges the preview
 * decorator hides or replaces. The source text is never rewritten; every range
 * points into the original document.
 * @module dsh-obsidian-vault/client/ui/editor/live/markdown-blocks
 */
import { CALLOUT_TYPES, type CalloutType } from '../../../markdown/callouts.ts'

/** One physical line of the document with its absolute offsets. */
export interface SourceLine {
  /** Zero-based line index. */
  readonly index: number
  /** Absolute offset of the first character. */
  readonly from: number
  /** Absolute offset just past the last character (before `\n`). */
  readonly to: number
  /** The line without its trailing newline. */
  readonly text: string
}

/** One `key: value` pair of the frontmatter block. */
export interface FrontmatterEntry {
  readonly key: string
  readonly value: string
  /** Zero-based line index inside the document. */
  readonly line: number
}

/** Column alignment read from a GFM delimiter row. */
export type TableAlignment = 'left' | 'center' | 'right' | 'none'

/** Leading YAML block delimited by `---`. */
export interface FrontmatterBlock {
  readonly kind: 'frontmatter'
  readonly fromLine: number
  readonly toLine: number
  readonly from: number
  readonly to: number
  readonly entries: readonly FrontmatterEntry[]
}

/** Fenced code block; `toLine` is the closing fence or the last line when unclosed. */
export interface FenceBlock {
  readonly kind: 'fence'
  readonly fromLine: number
  readonly toLine: number
  readonly from: number
  readonly to: number
  readonly marker: '`' | '~'
  readonly length: number
  readonly info: string
  readonly closed: boolean
  /** Inner source between the fences, without fence lines. */
  readonly content: string
}

/** One GFM table block. */
export interface TableBlock {
  readonly kind: 'table'
  readonly fromLine: number
  readonly toLine: number
  readonly from: number
  readonly to: number
  readonly header: readonly string[]
  readonly alignments: readonly TableAlignment[]
  readonly rows: readonly (readonly string[])[]
}

/** One Obsidian callout block (`> [!type] Title` plus its quoted body). */
export interface CalloutBlock {
  readonly kind: 'callout'
  readonly fromLine: number
  readonly toLine: number
  readonly from: number
  readonly to: number
  readonly type: CalloutType
  readonly title: string
  readonly foldable: boolean
  readonly folded: boolean
}

/** One ATX heading. */
export interface HeadingBlock {
  readonly kind: 'heading'
  readonly line: number
  readonly level: 1 | 2 | 3 | 4 | 5 | 6
  /** Range of the leading spaces, hashes and separator spaces. */
  readonly markerFrom: number
  readonly markerTo: number
  /** Text after the marker, before any trailing `\r`. */
  readonly contentFrom: number
  readonly contentTo: number
}

/** One horizontal rule. */
export interface HrBlock {
  readonly kind: 'hr'
  readonly line: number
}

/** Task marker inside a list item's content. */
export interface TaskMark {
  /** Range of `[ ]` / `[x]`. */
  readonly from: number
  readonly to: number
  readonly checked: boolean
  /** Offset where the task text starts, after the marker and its spaces. */
  readonly contentFrom: number
}

/** One unordered, ordered, or task list line. */
export interface ListBlock {
  readonly kind: 'list'
  readonly line: number
  readonly ordered: boolean
  /** Range of the bullet or number marker including the following spaces. */
  readonly markerFrom: number
  readonly markerTo: number
  /** Offset where the item content starts. */
  readonly contentFrom: number
  readonly task: TaskMark | undefined
}

/** One non-callout blockquote line. */
export interface QuoteBlock {
  readonly kind: 'quote'
  readonly line: number
  readonly prefixFrom: number
  readonly prefixTo: number
}

/** A standalone `%% ... %%` multi-line comment. */
export interface CommentBlock {
  readonly kind: 'comment'
  readonly fromLine: number
  readonly toLine: number
  readonly from: number
  readonly to: number
}

/** Every block the preview decorator recognizes. */
export type DocumentBlock =
  | FrontmatterBlock
  | FenceBlock
  | TableBlock
  | CalloutBlock
  | HeadingBlock
  | HrBlock
  | ListBlock
  | QuoteBlock
  | CommentBlock

/** Complete block analysis of one document. */
export interface BlockAnalysis {
  readonly lines: readonly SourceLine[]
  readonly blocks: readonly DocumentBlock[]
  readonly frontmatter: FrontmatterBlock | undefined
  readonly fences: readonly FenceBlock[]
  readonly tables: readonly TableBlock[]
  readonly callouts: readonly CalloutBlock[]
  readonly comments: readonly CommentBlock[]
  readonly headings: readonly HeadingBlock[]
  readonly hrs: readonly HrBlock[]
  readonly lists: readonly ListBlock[]
  readonly quotes: readonly QuoteBlock[]
}

const KNOWN_CALLOUTS = new Set<string>(CALLOUT_TYPES)
const HEADING = /^(\s{0,3})(#{1,6})([ \t]+|$)/
const CALLOUT_HEADER = /^\s{0,3}>\s*\[!([A-Za-z][A-Za-z0-9-]*)\]([+-]?)\s*(.*)$/
const QUOTE_PREFIX = /^\s{0,3}>\s?/
const FENCE_OPEN = /^\s*(`{3,}|~{3,})(.*)$/
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})[ \t]*$/
const HR = /^[ \t]{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/
const LIST_ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+|$)/
const TASK_MARK = /^\[([ xX])\]([ \t]+|$)/
const DELIMITER_CELL = /^:?-+:?$/
const FRONTMATTER_LINE = /^([^\s:#][^:]*):(?:[ \t]+(.*))?$/

/**
 * Split a document into lines carrying absolute offsets.
 * @param text - complete document source.
 * @returns the lines in source order.
 */
export function sourceLines(text: string): SourceLine[] {
  const lines: SourceLine[] = []
  let offset = 0
  for (const [index, line] of text.split('\n').entries()) {
    lines.push({ index, from: offset, to: offset + line.length, text: line })
    offset += line.length + 1
  }
  return lines
}

/**
 * Length of one line's blockquote marker (`>` plus one optional space).
 * @param line - one source line.
 * @returns the prefix length, or 0 when the line is not quoted.
 */
export function quotePrefixLength(line: string): number {
  return QUOTE_PREFIX.exec(line)?.[0].length ?? 0
}

/**
 * Split one table row into trimmed cells, honoring `\|` and inline code.
 * @param line - one source line.
 * @returns the cells without the outer pipes.
 */
export function splitTableRow(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let trimmedEnd = line.trimEnd()
  let start = 0
  while (start < trimmedEnd.length && (trimmedEnd[start] === ' ' || trimmedEnd[start] === '\t')) start += 1
  let end = trimmedEnd.length
  if (trimmedEnd[start] === '|') start += 1
  if (end > start && trimmedEnd[end - 1] === '|' && !isEscaped(trimmedEnd, end - 1)) end -= 1
  let inCode = false
  for (let index = start; index < end; index += 1) {
    const char = trimmedEnd[index]
    if (char === '\\' && index + 1 < end) {
      current += trimmedEnd[index + 1]
      index += 1
      continue
    }
    if (char === '`') {
      inCode = !inCode
      current += char
      continue
    }
    if (char === '|' && !inCode) {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  cells.push(current.trim())
  return cells
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) backslashes += 1
  return backslashes % 2 === 1
}

/**
 * Read the alignments of a GFM delimiter row.
 * @param line - candidate delimiter line.
 * @returns alignments, or undefined when the line is not a delimiter row.
 */
export function parseTableDelimiter(line: string): TableAlignment[] | undefined {
  if (!line.includes('-') || !/^[ \t|:-]+$/.test(line)) return undefined
  const cells = splitTableRow(line)
  if (cells.length === 0) return undefined
  const alignments: TableAlignment[] = []
  for (const cell of cells) {
    if (!DELIMITER_CELL.test(cell)) return undefined
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    alignments.push(left && right ? 'center' : left ? 'left' : right ? 'right' : 'none')
  }
  return alignments
}

/** Read top-level frontmatter entries for display. */
function frontmatterEntries(lines: readonly SourceLine[], fromLine: number, toLine: number): FrontmatterEntry[] {
  const entries: FrontmatterEntry[] = []
  let current: { key: string; line: number; values: string[] } | undefined
  const flush = (): void => {
    if (current === undefined) return
    entries.push({ key: current.key, value: current.values.join(', '), line: current.line })
    current = undefined
  }
  for (let index = fromLine; index < toLine; index += 1) {
    const line = lines[index]
    if (line === undefined) continue
    const text = line.text
    const trimmed = text.trim()
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue
    const item = /^[ \t]*-[ \t]+(.*)$/.exec(text)
    if (item !== null && current !== undefined) {
      current.values.push(item[1]!.trim())
      continue
    }
    const pair = FRONTMATTER_LINE.exec(text)
    if (pair === null) continue
    flush()
    const raw = (pair[2] ?? '').trim()
    current = { key: pair[1]!.trim(), line: index, values: raw.length === 0 ? [] : [raw] }
  }
  flush()
  return entries
}

/** Parse a heading line, or undefined when it is not an ATX heading. */
function parseHeading(line: SourceLine): HeadingBlock | undefined {
  const match = HEADING.exec(line.text)
  if (match === null) return undefined
  const level = match[2]!.length as 1 | 2 | 3 | 4 | 5 | 6
  const markerTo = line.from + match[0].length
  const contentTo = line.text.endsWith('\r') ? line.to - 1 : line.to
  return { kind: 'heading', line: line.index, level, markerFrom: line.from, markerTo, contentFrom: markerTo, contentTo }
}

/** Parse the callout type, title, and fold flags of a header line. */
function parseCalloutHeader(text: string): Pick<CalloutBlock, 'type' | 'title' | 'foldable' | 'folded'> | undefined {
  const match = CALLOUT_HEADER.exec(text)
  if (match === null) return undefined
  const name = match[1]!.toLowerCase()
  return {
    type: (KNOWN_CALLOUTS.has(name) ? name : 'note') as CalloutType,
    title: (match[3] ?? '').trim(),
    foldable: match[2]!.length > 0,
    folded: match[2] === '-',
  }
}

/** Parse a list or task line. */
function parseList(line: SourceLine): ListBlock | undefined {
  const match = LIST_ITEM.exec(line.text)
  if (match === null) return undefined
  const markerFrom = line.from + match[1]!.length
  const markerTo = line.from + match[0].length
  const contentFrom = markerTo
  const rest = line.text.slice(match[0].length)
  const taskMatch = TASK_MARK.exec(rest)
  const task: TaskMark | undefined = taskMatch === null
    ? undefined
    : {
        from: contentFrom,
        to: contentFrom + 3,
        checked: taskMatch[1] !== ' ',
        contentFrom: contentFrom + taskMatch[0].length,
      }
  return {
    kind: 'list',
    line: line.index,
    ordered: /^\d/.test(match[2]!),
    markerFrom,
    markerTo,
    contentFrom: task === undefined ? contentFrom : task.contentFrom,
    task,
  }
}

/**
 * Analyze the block structure of one Markdown document.
 * @param text - complete document source, never modified.
 * @returns every recognized block with absolute source ranges.
 */
export function analyzeBlocks(text: string): BlockAnalysis {
  const lines = sourceLines(text)
  const blocks: DocumentBlock[] = []
  const fences: FenceBlock[] = []
  const tables: TableBlock[] = []
  const callouts: CalloutBlock[] = []
  const comments: CommentBlock[] = []
  const headings: HeadingBlock[] = []
  const hrs: HrBlock[] = []
  const lists: ListBlock[] = []
  const quotes: QuoteBlock[] = []

  let index = 0
  let frontmatter: FrontmatterBlock | undefined

  // Frontmatter only exists at the very top of the file and must be closed.
  if (lines[0]?.text.trim() === '---') {
    let close = -1
    for (let cursor = 1; cursor < lines.length; cursor += 1) {
      const trimmed = lines[cursor]!.text.trim()
      if (trimmed === '---' || trimmed === '...') {
        close = cursor
        break
      }
    }
    if (close !== -1) {
      const first = lines[0]!
      const last = lines[close]!
      frontmatter = {
        kind: 'frontmatter',
        fromLine: 0,
        toLine: close,
        from: first.from,
        to: last.to,
        entries: frontmatterEntries(lines, 1, close),
      }
      blocks.push(frontmatter)
      index = close + 1
    }
  }

  while (index < lines.length) {
    const line = lines[index]!
    const trimmed = line.text.trim()
    const next = lines[index + 1]

    // Fenced code: scan to its closing fence so inner lines are never parsed.
    const open = FENCE_OPEN.exec(line.text.replace(/\r$/, ''))
    if (open !== null) {
      const run = open[1]!
      const marker = run[0] === '~' ? '~' : '`'
      let close = -1
      for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
        const candidate = FENCE_CLOSE.exec(lines[cursor]!.text.replace(/\r$/, ''))
        if (candidate !== null && candidate[1]![0] === marker && candidate[1]!.length >= run.length) {
          close = cursor
          break
        }
      }
      const toLine = close === -1 ? lines.length - 1 : close
      const body = lines.slice(index + 1, close === -1 ? lines.length : close).map(entry => entry.text).join('\n')
      const block: FenceBlock = {
        kind: 'fence',
        fromLine: index,
        toLine,
        from: line.from,
        to: lines[toLine]!.to,
        marker,
        length: run.length,
        info: open[2]!.trim(),
        closed: close !== -1,
        content: body,
      }
      blocks.push(block)
      fences.push(block)
      index = toLine + 1
      continue
    }

    // GFM table: header line plus delimiter line, then rows that keep pipes.
    if (next !== undefined && line.text.includes('|')) {
      const alignments = parseTableDelimiter(next.text)
      if (alignments !== undefined) {
        const header = splitTableRow(line.text)
        if (header.length === alignments.length) {
          let last = index + 1
          const rows: string[][] = []
          let cursor = last + 1
          while (cursor < lines.length) {
            const rowText = lines[cursor]!.text.trim()
            if (rowText.length === 0 || !rowText.includes('|')) break
            if (FENCE_OPEN.test(rowText.replace(/\r$/, '')) || isQuoted(rowText)) break
            const cells = splitTableRow(lines[cursor]!.text)
            while (cells.length < alignments.length) cells.push('')
            rows.push(cells.slice(0, alignments.length))
            last = cursor
            cursor += 1
          }
          const block: TableBlock = {
            kind: 'table',
            fromLine: index,
            toLine: last,
            from: line.from,
            to: lines[last]!.to,
            header,
            alignments,
            rows,
          }
          blocks.push(block)
          tables.push(block)
          index = last + 1
          continue
        }
      }
    }

    // Obsidian callout: header plus every following quoted line.
    const calloutHead = parseCalloutHeader(line.text.replace(/\r$/, ''))
    if (calloutHead !== undefined) {
      let last = index
      let cursor = index + 1
      while (cursor < lines.length && isQuoted(lines[cursor]!.text)) {
        last = cursor
        cursor += 1
      }
      const block: CalloutBlock = {
        kind: 'callout',
        fromLine: index,
        toLine: last,
        from: line.from,
        to: lines[last]!.to,
        ...calloutHead,
      }
      blocks.push(block)
      callouts.push(block)
      index = last + 1
      continue
    }

    // Standalone multi-line %% comment; inline comments stay with the inline pass.
    if (trimmed.startsWith('%%') && !hasClosingComment(trimmed.slice(2))) {
      let last = index
      let cursor = index + 1
      while (cursor < lines.length) {
        last = cursor
        if (lines[cursor]!.text.includes('%%')) break
        cursor += 1
      }
      const multi = cursor >= lines.length ? lines.length - 1 : last
      const block: CommentBlock = {
        kind: 'comment',
        fromLine: index,
        toLine: multi,
        from: line.from,
        to: lines[multi]!.to,
      }
      blocks.push(block)
      comments.push(block)
      index = multi + 1
      continue
    }

    const heading = parseHeading(line)
    if (heading !== undefined) {
      blocks.push(heading)
      headings.push(heading)
      index += 1
      continue
    }

    if (HR.test(line.text.replace(/\r$/, ''))) {
      const block: HrBlock = { kind: 'hr', line: index }
      blocks.push(block)
      hrs.push(block)
      index += 1
      continue
    }

    const quoteLength = quotePrefixLength(line.text)
    if (quoteLength > 0) {
      const block: QuoteBlock = {
        kind: 'quote',
        line: index,
        prefixFrom: line.from,
        prefixTo: line.from + quoteLength,
      }
      blocks.push(block)
      quotes.push(block)
      index += 1
      continue
    }

    const list = parseList(line)
    if (list !== undefined) {
      blocks.push(list)
      lists.push(list)
      index += 1
      continue
    }

    index += 1
  }

  return { lines, blocks, frontmatter, fences, tables, callouts, comments, headings, hrs, lists, quotes }
}

/**
 * Nearest heading at or before one source line, as a selection quote names its
 * section. Closing ATX hashes are not part of the heading text.
 * @param analysis - block analysis of the current document.
 * @param fromLine - zero-based line where the selection starts.
 * @returns the heading text, or undefined before the first heading.
 */
export function headingForSelection(analysis: BlockAnalysis, fromLine: number): string | undefined {
  let found: HeadingBlock | undefined
  for (const heading of analysis.headings) {
    if (heading.line > fromLine) break
    found = heading
  }
  if (found === undefined) return undefined
  const line = analysis.lines[found.line]
  if (line === undefined) return undefined
  const raw = line.text.slice(found.contentFrom - line.from, found.contentTo - line.from)
  const text = raw.replace(/[ \t]+#+[ \t]*$/, '').trim()
  return text.length > 0 ? text : undefined
}

function isQuoted(text: string): boolean {
  return QUOTE_PREFIX.test(text)
}

/** True when text after an opening `%%` closes the comment on the same line. */
function hasClosingComment(rest: string): boolean {
  return rest.includes('%%')
}
