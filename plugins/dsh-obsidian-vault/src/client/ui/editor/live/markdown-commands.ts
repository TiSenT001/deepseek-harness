/**
 * Pure editing operations behind the Live Preview format toolbar and Markdown
 * shortcuts. Each returns the next document text plus the selection to restore,
 * so the CodeMirror adapter stays a thin dispatch wrapper and the operations are
 * unit-tested without a DOM.
 * @module dsh-obsidian-vault/client/ui/editor/live/markdown-commands
 */
import { wrapSelection, type EditResult } from '../source-edit.ts'

/** Formatting actions offered by the document toolbar and keymap. */
export type FormatAction =
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'inline-code'
  | 'link'
  | 'wikilink'
  | 'unordered-list'
  | 'ordered-list'
  | 'task-list'
  | 'quote'
  | 'code-block'
  | 'table'

/** ATX heading level; `0` means ordinary paragraph text. */
export type HeadingLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** One full line covered by a selection. */
export interface LineSegment {
  readonly start: number
  readonly end: number
  readonly text: string
}

const HEADING_PREFIX = /^([ \t]*)(#{1,6})(?:[ \t]+|$)/
const TASK_PREFIX = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\](?:[ \t]+|$)/
const LIST_PREFIX = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:[ \t]+|$)/
const QUOTE_PREFIX = /^([ \t]*)(>[ \t]?)/

/** Clamp a selection to the current text, keeping start <= end. */
function clampRange(text: string, from: number, to: number): { from: number; to: number } {
  const start = Math.min(Math.max(Math.min(from, to), 0), text.length)
  const end = Math.min(Math.max(Math.max(from, to), 0), text.length)
  return { from: start, to: end }
}

/**
 * Expand the selection to the full lines it touches.
 * @param text - current document text.
 * @param from - selection start.
 * @param to - selection end.
 * @returns the covered lines with offsets.
 */
export function selectedLineSegments(text: string, from: number, to: number): LineSegment[] {
  const range = clampRange(text, from, to)
  let cursor = text.lastIndexOf('\n', Math.max(0, range.from - 1)) + 1
  let lastPosition = range.to
  if (lastPosition > range.from && text[lastPosition - 1] === '\n') lastPosition -= 1
  const segments: LineSegment[] = []
  while (cursor <= lastPosition) {
    const nextBreak = text.indexOf('\n', cursor)
    const end = nextBreak === -1 ? text.length : nextBreak
    segments.push({ start: cursor, end, text: text.slice(cursor, end) })
    if (nextBreak === -1) break
    cursor = nextBreak + 1
  }
  if (segments.length === 0) {
    segments.push({ start: range.from, end: range.from, text: '' })
  }
  return segments
}

/** Heading level at the line containing an offset. */
function headingOfLine(text: string): HeadingLevel {
  const match = HEADING_PREFIX.exec(text)
  if (match === null) return 0
  return match[2]!.length as HeadingLevel
}

/**
 * Heading level of the line containing an offset.
 * @param text - document text.
 * @param position - caret offset.
 * @returns the heading level, or 0 for body text.
 */
export function headingLevelAt(text: string, position: number): HeadingLevel {
  const range = clampRange(text, position, position)
  const start = text.lastIndexOf('\n', Math.max(0, range.from - 1)) + 1
  const nextBreak = text.indexOf('\n', range.from)
  const end = nextBreak === -1 ? text.length : nextBreak
  return headingOfLine(text.slice(start, end))
}

/** Replace a selected line range and map the caret through the length changes. */
function replaceLines(
  text: string,
  segments: readonly LineSegment[],
  nextLines: readonly string[],
  from: number,
  to: number,
): EditResult {
  const first = segments[0]!
  const last = segments[segments.length - 1]!
  const block = nextLines.join('\n')
  const nextText = text.slice(0, first.start) + block + text.slice(last.end)
  const starts: number[] = []
  let offset = first.start
  for (const line of nextLines) {
    starts.push(offset)
    offset += line.length + 1
  }
  const map = (position: number): number => {
    let index = segments.findIndex(segment => position >= segment.start && position <= segment.end)
    if (index === -1) index = position < first.start ? 0 : segments.length - 1
    const segment = segments[index]!
    const target = nextLines[index] ?? ''
    const delta = target.length - segment.text.length
    const local = position - segment.start
    const mapped = Math.min(Math.max(local + delta, 0), target.length)
    return starts[index]! + mapped
  }
  return { text: nextText, start: map(from), end: map(to) }
}

/** Wrap or unwrap a selection with a marker pair. */
function toggleWrap(text: string, from: number, to: number, before: string, after: string): EditResult {
  const range = clampRange(text, from, to)
  const selected = text.slice(range.from, range.to)
  if (selected.length >= before.length + after.length
    && selected.startsWith(before) && selected.endsWith(after)) {
    const inner = selected.slice(before.length, selected.length - after.length)
    return {
      text: text.slice(0, range.from) + inner + text.slice(range.to),
      start: range.from,
      end: range.from + inner.length,
    }
  }
  const hasBefore = range.from >= before.length && text.slice(range.from - before.length, range.from) === before
  const hasAfter = text.slice(range.to, range.to + after.length) === after
  if (hasBefore && hasAfter) {
    return {
      text: text.slice(0, range.from - before.length) + selected + text.slice(range.to + after.length),
      start: range.from - before.length,
      end: range.to - before.length,
    }
  }
  return wrapSelection(text, range.from, range.to, before, after)
}

/** Wrap or unwrap `[label](url)`; an empty selection inserts `[]()`. */
function toggleLink(text: string, from: number, to: number): EditResult {
  const range = clampRange(text, from, to)
  const selected = text.slice(range.from, range.to)
  const full = /^\[([^\]]*)\]\(([^)]*)\)$/.exec(selected)
  if (full !== null) {
    const label = full[1] ?? ''
    return {
      text: text.slice(0, range.from) + label + text.slice(range.to),
      start: range.from,
      end: range.from + label.length,
    }
  }
  if (range.from >= 1 && text[range.from - 1] === '[' && text.startsWith('](', range.to)) {
    const close = text.indexOf(')', range.to + 2)
    if (close !== -1) {
      return {
        text: text.slice(0, range.from - 1) + selected + text.slice(close + 1),
        start: range.from - 1,
        end: range.to - 1,
      }
    }
  }
  return wrapSelection(text, range.from, range.to, '[', ']()')
}

/** Wrap or unwrap `[[target]]`; an empty selection inserts `[[]]` with the caret inside. */
function toggleWikilink(text: string, from: number, to: number): EditResult {
  const range = clampRange(text, from, to)
  const selected = text.slice(range.from, range.to)
  const full = /^\[\[([^\]]*)\]\]$/.exec(selected)
  if (full !== null) {
    const inner = full[1] ?? ''
    return {
      text: text.slice(0, range.from) + inner + text.slice(range.to),
      start: range.from,
      end: range.from + inner.length,
    }
  }
  if (text.slice(range.from - 2, range.from) === '[[' && text.slice(range.to, range.to + 2) === ']]') {
    return {
      text: text.slice(0, range.from - 2) + selected + text.slice(range.to + 2),
      start: range.from - 2,
      end: range.to - 2,
    }
  }
  return wrapSelection(text, range.from, range.to, '[[', ']]')
}

/** Content after any list, task, or heading marker, keeping leading indentation. */
function stripMarker(line: string): { indent: string; body: string } {
  const indent = /^[ \t]*/.exec(line)?.[0] ?? ''
  let rest = line.slice(indent.length)
  const heading = HEADING_PREFIX.exec(line)
  if (heading !== null) rest = line.slice(heading[0].length)
  else {
    const task = TASK_PREFIX.exec(line)
    if (task !== null) rest = line.slice(task[0].length)
    else {
      const list = LIST_PREFIX.exec(line)
      if (list !== null) rest = line.slice(list[0].length)
    }
  }
  return { indent, body: rest }
}

/** Toggle one list marker kind across the selected lines. */
function toggleList(text: string, from: number, to: number, kind: 'unordered-list' | 'ordered-list' | 'task-list'): EditResult {
  const range = clampRange(text, from, to)
  const segments = selectedLineSegments(text, range.from, range.to)
  const nonBlank = segments.filter(segment => segment.text.trim().length > 0)
  const kindOf = (line: string): 'unordered-list' | 'ordered-list' | 'task-list' | 'none' => {
    if (TASK_PREFIX.test(line)) return 'task-list'
    const list = LIST_PREFIX.exec(line)
    if (list === null) return 'none'
    return /^\d/.test(list[2]!) ? 'ordered-list' : 'unordered-list'
  }
  const allKind = nonBlank.length > 0 && nonBlank.every(segment => kindOf(segment.text) === kind)
  let counter = 0
  const nextLines = segments.map((segment) => {
    if (segment.text.trim().length === 0) {
      if (allKind) return segment.text
      return segment.text
    }
    const { indent, body } = stripMarker(segment.text)
    if (allKind) return `${indent}${body}`
    counter += 1
    if (kind === 'task-list') return `${indent}- [ ] ${body}`
    if (kind === 'ordered-list') return `${indent}${counter}. ${body}`
    return `${indent}- ${body}`
  })
  return replaceLines(text, segments, nextLines, range.from, range.to)
}

/** Toggle a `> ` blockquote prefix across the selected lines. */
function toggleQuote(text: string, from: number, to: number): EditResult {
  const range = clampRange(text, from, to)
  const segments = selectedLineSegments(text, range.from, range.to)
  const nonBlank = segments.filter(segment => segment.text.trim().length > 0)
  const quoted = (line: string): boolean => QUOTE_PREFIX.test(line)
  const allQuoted = nonBlank.length > 0 && nonBlank.every(segment => quoted(segment.text))
  const nextLines = segments.map((segment) => {
    const match = QUOTE_PREFIX.exec(segment.text)
    const stripped = match === null ? segment.text : segment.text.slice(match[0].length)
    if (allQuoted) return stripped
    if (segment.text.trim().length === 0) return `>${segment.text}`
    return `> ${stripped}`
  })
  return replaceLines(text, segments, nextLines, range.from, range.to)
}

/** Remove or wrap the selected lines in a fenced code block. */
function toggleCodeBlock(text: string, from: number, to: number): EditResult {
  const range = clampRange(text, from, to)
  const segments = selectedLineSegments(text, range.from, range.to)
  const first = segments[0]!
  const last = segments[segments.length - 1]!
  const openFence = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(first.text)
  const closeFence = segments.length >= 2 ? /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(last.text) : null
  if (openFence !== null && closeFence !== null) {
    const middle = text.slice(first.end + 1, last.start - 1)
    const nextText = text.slice(0, first.start) + middle + text.slice(last.end)
    return { text: nextText, start: first.start, end: first.start + middle.length }
  }
  const fence = '```'
  const nextText = `${text.slice(0, first.start)}${fence}\n${text.slice(first.start, last.end)}\n${fence}${text.slice(last.end)}`
  return { text: nextText, start: range.from + fence.length + 1, end: range.to + fence.length + 1 }
}

/** Insert a GFM table template with the caret in the first header cell. */
function insertTable(text: string, from: number, to: number, columns = 3): EditResult {
  const range = clampRange(text, from, to)
  const cells = (value: string): string => `| ${Array.from({ length: columns }, () => value).join(' | ')} |`
  const block = [cells(''), cells('---'), cells(''), cells('')].join('\n')
  const before = range.from > 0 && text[range.from - 1] !== '\n' ? '\n' : ''
  const rest = text.slice(range.to)
  const after = rest.length > 0 && !rest.startsWith('\n') ? '\n' : ''
  const nextText = text.slice(0, range.from) + before + block + after + rest
  const caret = range.from + before.length + 2
  return { text: nextText, start: caret, end: caret }
}

/**
 * Apply one toolbar format action to a document selection.
 * @param text - current document text.
 * @param from - selection start.
 * @param to - selection end.
 * @param action - action to apply.
 * @returns the next text and selection.
 */
export function formatDocument(text: string, from: number, to: number, action: FormatAction): EditResult {
  const range = clampRange(text, from, to)
  switch (action) {
    case 'bold':
      return toggleWrap(text, range.from, range.to, '**', '**')
    case 'italic':
      return toggleWrap(text, range.from, range.to, '*', '*')
    case 'strikethrough':
      return toggleWrap(text, range.from, range.to, '~~', '~~')
    case 'inline-code':
      return toggleWrap(text, range.from, range.to, '`', '`')
    case 'link':
      return toggleLink(text, range.from, range.to)
    case 'wikilink':
      return toggleWikilink(text, range.from, range.to)
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return toggleList(text, range.from, range.to, action)
    case 'quote':
      return toggleQuote(text, range.from, range.to)
    case 'code-block':
      return toggleCodeBlock(text, range.from, range.to)
    case 'table':
      return insertTable(text, range.from, range.to)
  }
}

/**
 * Set or toggle the ATX heading level of the selected lines.
 * @param text - current document text.
 * @param from - selection start.
 * @param to - selection end.
 * @param level - requested level; 0 strips headings.
 * @returns the next text and selection.
 */
export function setHeadingLevel(text: string, from: number, to: number, level: HeadingLevel): EditResult {
  const range = clampRange(text, from, to)
  const segments = selectedLineSegments(text, range.from, range.to)
  const nonBlank = segments.filter(segment => segment.text.trim().length > 0)
  const allAtLevel = level > 0 && nonBlank.length > 0
    && nonBlank.every(segment => headingOfLine(segment.text) === level)
  const nextLines = segments.map((segment) => {
    if (segment.text.trim().length === 0) return segment.text
    const { indent, body } = stripMarker(segment.text)
    if (level === 0 || allAtLevel) return `${indent}${body}`
    return `${indent}${'#'.repeat(level)} ${body}`
  })
  return replaceLines(text, segments, nextLines, range.from, range.to)
}
