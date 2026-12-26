/**
 * Pure Live Preview decoration plan: turns the block and inline analysis into
 * line classes, styled marks, hidden marker ranges, and widgets. Nothing in
 * this module touches CodeMirror or the DOM, so the preview rules are unit
 * tested directly and the CodeMirror adapter only translates the plan.
 * @module dsh-obsidian-vault/client/ui/editor/live/preview-plan
 */
import type { CalloutType } from '../../../markdown/callouts.ts'
import {
  analyzeBlocks,
  quotePrefixLength,
  type BlockAnalysis,
  type FrontmatterEntry,
  type SourceLine,
  type TableAlignment,
} from './markdown-blocks.ts'
import { parseInline, type InlineMarkKind, type InlineToken } from './markdown-inline.ts'
import {
  currentOrigin,
  resolveMarkdownImageUrl,
  resolveWikiImageUrl,
  resolveWikiTarget,
  type LinkContext,
} from './link-targets.ts'

/** One line class plus optional attributes applied to the CodeMirror line. */
export interface PreviewLineDecoration {
  readonly line: number
  readonly className: string
  readonly attributes?: Readonly<Record<string, string>>
}

/** One styled range inside a line, mapped to a CodeMirror mark decoration. */
export interface PreviewMarkDecoration {
  readonly from: number
  readonly to: number
  readonly className: string
  readonly attributes?: Readonly<Record<string, string>>
}

/** A widget the CodeMirror adapter renders for a replaced source range. */
export type PreviewWidget =
  | { readonly kind: 'image'; readonly src: string; readonly alt: string; readonly title: string }
  | { readonly kind: 'checkbox'; readonly from: number; readonly to: number; readonly checked: boolean }
  | { readonly kind: 'hr' }
  | { readonly kind: 'bullet' }
  | { readonly kind: 'callout-header'; readonly type: CalloutType; readonly title: string; readonly line: number }
  | { readonly kind: 'frontmatter'; readonly entries: readonly FrontmatterEntry[]; readonly line: number }
  | {
    readonly kind: 'table'
    readonly header: readonly string[]
    readonly alignments: readonly TableAlignment[]
    readonly rows: readonly (readonly string[])[]
    readonly line: number
  }
  | { readonly kind: 'code'; readonly info: string; readonly content: string; readonly line: number }

/** One replaced source range: a widget, or a hidden marker when `widget` is absent. */
export interface PreviewReplaceDecoration {
  readonly from: number
  readonly to: number
  readonly widget?: PreviewWidget
  readonly block?: boolean
}

/** Everything the CodeMirror adapter turns into a `DecorationSet`. */
export interface PreviewPlan {
  readonly lines: readonly PreviewLineDecoration[]
  readonly marks: readonly PreviewMarkDecoration[]
  readonly replaces: readonly PreviewReplaceDecoration[]
}

/** Inputs beyond the source text that decide the preview. */
export interface PreviewOptions extends LinkContext {
  /** Zero-based line indices whose Markdown markers stay visible. */
  readonly activeLines: ReadonlySet<number>
  /** Page origin used for asset URLs; defaults to `location.origin`. */
  readonly origin?: string
  /** Explicit display labels per callout type; falls back to Obsidian's English defaults. */
  readonly calloutTitles?: Readonly<Partial<Record<CalloutType, string>>>
}

/** Default callout titles, matching the reading view's `Callout` component. */
export const CALLOUT_TITLES: Readonly<Record<CalloutType, string>> = {
  note: 'Note',
  abstract: 'Abstract',
  summary: 'Summary',
  tldr: 'TL;DR',
  info: 'Info',
  todo: 'Todo',
  tip: 'Tip',
  hint: 'Hint',
  important: 'Important',
  success: 'Success',
  check: 'Check',
  done: 'Done',
  question: 'Question',
  help: 'Help',
  faq: 'FAQ',
  warning: 'Warning',
  caution: 'Caution',
  attention: 'Attention',
  failure: 'Failure',
  fail: 'Fail',
  missing: 'Missing',
  danger: 'Danger',
  error: 'Error',
  bug: 'Bug',
  example: 'Example',
  quote: 'Quote',
  cite: 'Cite',
}

const MARK_CLASS: Readonly<Record<InlineMarkKind, string>> = {
  strong: 'ov-lp-strong',
  emphasis: 'ov-lp-em',
  strikethrough: 'ov-lp-strike',
  'inline-code': 'ov-lp-inline-code',
  highlight: 'ov-lp-highlight',
}

/**
 * Build the preview decoration plan for one document.
 * @param text - complete document source, never modified.
 * @param options - active cursor lines, note path, and optional link index.
 * @returns line classes, marks, and replacements in source order.
 */
export function buildPreviewPlan(text: string, options: PreviewOptions): PreviewPlan {
  return buildPreviewPlanFromAnalysis(analyzeBlocks(text), options)
}

/**
 * Build the preview decoration plan from an existing block analysis.
 * @param analysis - block analysis of the current document.
 * @param options - active cursor lines, note path, and optional link index.
 * @returns line classes, marks, and replacements in source order.
 */
export function buildPreviewPlanFromAnalysis(analysis: BlockAnalysis, options: PreviewOptions): PreviewPlan {
  const origin = options.origin ?? currentOrigin()
  const context: LinkContext = {
    notePath: options.notePath,
    ...(options.links === undefined ? {} : { links: options.links }),
  }
  const lineClasses = new Map<number, { classes: string[]; attributes: Record<string, string> }>()
  const marks: PreviewMarkDecoration[] = []
  const replaces: PreviewReplaceDecoration[] = []
  const handled = new Set<number>()
  const lines = analysis.lines

  /** Add one class and optional attributes to a line. */
  const addLine = (line: number, className: string, attributes?: Readonly<Record<string, string>>): void => {
    const entry = lineClasses.get(line) ?? { classes: [], attributes: {} }
    if (!entry.classes.includes(className)) entry.classes.push(className)
    if (attributes !== undefined) Object.assign(entry.attributes, attributes)
    lineClasses.set(line, entry)
  }
  const isActive = (line: number): boolean => options.activeLines.has(line)
  /** True when any cursor line falls inside the inclusive line span. */
  const spanActive = (fromLine: number, toLine: number): boolean => {
    for (let line = fromLine; line <= toLine; line += 1) if (isActive(line)) return true
    return false
  }
  /** Hide one absolute source range with a no-widget replacement. */
  const hide = (from: number, to: number): void => {
    if (to > from) replaces.push({ from, to })
  }

  for (const line of options.activeLines) {
    if (line >= 0 && line < lines.length) addLine(line, 'ov-lp-cursor-line')
  }

  /** Emit inline marks and hidden markers for one slice of a line. */
  const emitInline = (line: SourceLine, sliceFrom: number, sliceTo: number): void => {
    if (sliceTo <= sliceFrom) return
    const base = sliceFrom - line.from
    const tokens = parseInline(line.text.slice(base, sliceTo - line.from))
    for (const token of tokens) emitToken(line, base, token)
  }

  /** Translate one relative inline token to absolute plan entries. */
  const emitToken = (line: SourceLine, base: number, token: InlineToken): void => {
    const at = (offset: number): number => line.from + base + offset
    const from = at(token.from)
    const to = at(token.to)
    if (to > line.to) return
    if (token.kind === 'image') {
      const src = resolveMarkdownImageUrl(token.url ?? '', options.notePath, origin)
      if (src.length > 0) {
        replaces.push({
          from,
          to,
          widget: { kind: 'image', src, alt: token.text ?? '', title: token.text ?? '' },
        })
      }
      return
    }
    if (token.kind === 'embed' && token.image === true) {
      const src = resolveWikiImageUrl(token.target ?? '', context, origin)
      const alt = token.text ?? token.target ?? ''
      replaces.push({ from, to, widget: { kind: 'image', src, alt, title: alt } })
      return
    }
    if (token.kind === 'wikilink' || token.kind === 'embed') {
      const action = resolveWikiTarget(token.target ?? '', token.anchor, token.block, context)
      const attributes: Record<string, string> = { 'data-ov-link': 'wiki', 'data-ov-kind': action.kind }
      let className = 'ov-lp-link'
      if (action.kind === 'open') {
        attributes['data-ov-path'] = action.path
        if (action.anchor !== undefined) attributes['data-ov-anchor'] = action.anchor
        if (action.ambiguous === true) {
          attributes['data-ov-ambiguous'] = '1'
          className = `${className} ov-ambiguous`
        }
      } else {
        attributes['data-ov-target'] = action.target
        className = `${className} ov-unresolved`
      }
      if (token.markFrom !== undefined && token.markTo !== undefined && token.markTo > token.markFrom) {
        marks.push({ from: at(token.markFrom), to: at(token.markTo), className, attributes })
      }
      for (const range of token.hide ?? []) hide(at(range.from), at(range.to))
      return
    }
    if (token.kind === 'link') {
      if (token.markFrom !== undefined && token.markTo !== undefined && token.markTo > token.markFrom) {
        marks.push({
          from: at(token.markFrom),
          to: at(token.markTo),
          className: 'ov-lp-link',
          attributes: { 'data-ov-link': 'markdown', 'data-ov-href': token.url ?? '' },
        })
      }
      for (const range of token.hide ?? []) hide(at(range.from), at(range.to))
      return
    }
    if (token.kind === 'tag') {
      if (token.markFrom !== undefined && token.markTo !== undefined && token.markTo > token.markFrom) {
        marks.push({
          from: at(token.markFrom),
          to: at(token.markTo),
          className: 'ov-lp-tag',
          attributes: { 'data-ov-link': 'tag', 'data-ov-tag': token.tag ?? '' },
        })
      }
      return
    }
    if (token.kind === 'comment') {
      if (token.markFrom !== undefined && token.markTo !== undefined && token.markTo > token.markFrom) {
        marks.push({
          from: at(token.markFrom),
          to: at(token.markTo),
          className: 'ov-lp-comment',
        })
      }
      return
    }
    const markKinds: readonly InlineMarkKind[] = token.marks ?? [token.kind as InlineMarkKind]
    if (token.markFrom !== undefined && token.markTo !== undefined && token.markTo > token.markFrom) {
      for (const kind of markKinds) {
        marks.push({ from: at(token.markFrom), to: at(token.markTo), className: MARK_CLASS[kind] })
      }
    }
    for (const range of token.hide ?? []) hide(at(range.from), at(range.to))
  }

  // Frontmatter: collapse to properties unless the cursor is inside it.
  if (analysis.frontmatter !== undefined) {
    const block = analysis.frontmatter
    if (spanActive(block.fromLine, block.toLine)) {
      for (let line = block.fromLine; line <= block.toLine; line += 1) {
        addLine(line, 'ov-lp-frontmatter')
        handled.add(line)
      }
    } else {
      replaces.push({
        from: block.from,
        to: block.to,
        block: true,
        widget: { kind: 'frontmatter', entries: block.entries, line: block.fromLine },
      })
      for (let line = block.fromLine; line <= block.toLine; line += 1) handled.add(line)
    }
  }

  // Fenced code blocks: rendered as a code widget, or raw styled lines when active.
  for (const fence of analysis.fences) {
    if (spanActive(fence.fromLine, fence.toLine)) {
      for (let line = fence.fromLine; line <= fence.toLine; line += 1) {
        addLine(line, 'ov-lp-code-line')
        if (line === fence.fromLine || line === fence.toLine) addLine(line, 'ov-lp-code-fence')
        handled.add(line)
      }
    } else {
      replaces.push({
        from: fence.from,
        to: fence.to,
        block: true,
        widget: { kind: 'code', info: fence.info, content: fence.content, line: fence.fromLine },
      })
      for (let line = fence.fromLine; line <= fence.toLine; line += 1) handled.add(line)
    }
  }

  // GFM tables: rendered as a table widget, or raw aligned source when active.
  for (const table of analysis.tables) {
    if (spanActive(table.fromLine, table.toLine)) {
      for (let line = table.fromLine; line <= table.toLine; line += 1) {
        addLine(line, 'ov-lp-table-line')
        if (line === table.fromLine) addLine(line, 'ov-lp-table-head')
        else if (line === table.fromLine + 1) addLine(line, 'ov-lp-table-delim')
        else addLine(line, 'ov-lp-table-row')
        handled.add(line)
      }
    } else {
      replaces.push({
        from: table.from,
        to: table.to,
        block: true,
        widget: {
          kind: 'table',
          header: table.header,
          alignments: table.alignments,
          rows: table.rows,
          line: table.fromLine,
        },
      })
      for (let line = table.fromLine; line <= table.toLine; line += 1) handled.add(line)
    }
  }

  // Standalone multi-line comments stay visible but dimmed.
  for (const comment of analysis.comments) {
    for (let line = comment.fromLine; line <= comment.toLine; line += 1) {
      addLine(line, 'ov-lp-comment')
      handled.add(line)
    }
  }

  // Callouts: header widget and hidden quote markers, unless the line is active.
  for (const callout of analysis.callouts) {
    const title = callout.title.length > 0
      ? callout.title
      : options.calloutTitles?.[callout.type] ?? CALLOUT_TITLES[callout.type]
    for (let lineIndex = callout.fromLine; lineIndex <= callout.toLine; lineIndex += 1) {
      const line = lines[lineIndex]!
      handled.add(lineIndex)
      addLine(lineIndex, 'ov-lp-callout', { 'data-callout': callout.type })
      if (lineIndex === callout.fromLine) addLine(lineIndex, 'ov-lp-callout-header')
      if (lineIndex === callout.toLine && callout.toLine > callout.fromLine) addLine(lineIndex, 'ov-lp-callout-end')
      if (isActive(lineIndex)) continue
      if (lineIndex === callout.fromLine) {
        if (line.to > line.from) {
          replaces.push({
            from: line.from,
            to: line.to,
            widget: { kind: 'callout-header', type: callout.type, title, line: lineIndex },
          })
        }
        continue
      }
      const prefix = quotePrefixLength(line.text)
      hide(line.from, line.from + prefix)
      emitInline(line, line.from + prefix, line.to)
    }
  }

  // Headings: hide the ATX marker when inactive.
  for (const heading of analysis.headings) {
    handled.add(heading.line)
    addLine(heading.line, `ov-lp-h${heading.level}`)
    if (isActive(heading.line)) continue
    const line = lines[heading.line]!
    hide(heading.markerFrom, heading.markerTo)
    emitInline(line, heading.contentFrom, heading.contentTo)
  }

  // Horizontal rules: replace with a rule widget when inactive.
  for (const hr of analysis.hrs) {
    handled.add(hr.line)
    addLine(hr.line, 'ov-lp-hr')
    if (isActive(hr.line)) continue
    const line = lines[hr.line]!
    if (line.to > line.from) replaces.push({ from: line.from, to: line.to, widget: { kind: 'hr' } })
  }

  // Lists and tasks.
  for (const list of analysis.lists) {
    handled.add(list.line)
    const line = lines[list.line]!
    addLine(list.line, 'ov-lp-list')
    addLine(list.line, list.ordered ? 'ov-lp-ordered' : 'ov-lp-unordered')
    if (list.task !== undefined) {
      addLine(list.line, 'ov-lp-task')
      replaces.push({
        from: list.task.from,
        to: list.task.to,
        widget: {
          kind: 'checkbox',
          from: list.task.from,
          to: list.task.to,
          checked: list.task.checked,
        },
      })
    }
    if (isActive(list.line)) continue
    if (list.task !== undefined) {
      hide(list.markerFrom, list.markerTo)
      emitInline(line, list.contentFrom, line.to)
      continue
    }
    if (list.ordered) {
      if (list.markerTo > list.markerFrom) {
        marks.push({ from: list.markerFrom, to: list.markerTo, className: 'ov-lp-list-num' })
      }
      emitInline(line, list.contentFrom, line.to)
      continue
    }
    if (list.markerTo > list.markerFrom) {
      replaces.push({ from: list.markerFrom, to: list.markerTo, widget: { kind: 'bullet' } })
    }
    emitInline(line, list.contentFrom, line.to)
  }

  // Non-callout blockquotes.
  for (const quote of analysis.quotes) {
    handled.add(quote.line)
    addLine(quote.line, 'ov-lp-quote')
    if (isActive(quote.line)) continue
    const line = lines[quote.line]!
    hide(quote.prefixFrom, quote.prefixTo)
    emitInline(line, quote.prefixTo, line.to)
  }

  // Remaining paragraph lines.
  for (const line of lines) {
    if (handled.has(line.index)) continue
    if (isActive(line.index)) continue
    if (line.text.trim().length === 0) continue
    emitInline(line, line.from, line.to)
  }

  const linePlan: PreviewLineDecoration[] = [...lineClasses.entries()]
    .map(([line, entry]) => ({
      line,
      className: entry.classes.join(' '),
      ...(Object.keys(entry.attributes).length === 0 ? {} : { attributes: entry.attributes }),
    }))
    .sort((left, right) => left.line - right.line)
  marks.sort((left, right) => left.from - right.from || left.to - right.to)
  replaces.sort((left, right) => left.from - right.from || left.to - right.to)
  return { lines: linePlan, marks, replaces }
}
