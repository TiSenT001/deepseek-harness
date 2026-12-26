/**
 * CodeMirror adapter for the Live Preview plan: translates pure plan entries
 * into line/mark/replace decorations, provides the widget DOM, and rebuilds
 * decorations when the document, selection, or link index changes.
 * @module dsh-obsidian-vault/client/ui/editor/live/preview-decorations
 */
import { Facet, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import type { NoteLinkDto } from '../../../../protocol.ts'
import { analyzeBlocks, type BlockAnalysis, type FrontmatterEntry, type TableAlignment } from './markdown-blocks.ts'
import {
  buildPreviewPlanFromAnalysis,
  type PreviewOptions,
  type PreviewPlan,
  type PreviewWidget,
} from './preview-plan.ts'

/** Accessibility strings the document editor passes into widgets. */
export interface PreviewLabels {
  readonly taskToggle?: string
  readonly frontmatterEdit?: string
  readonly tableEdit?: string
  readonly codeEdit?: string
}

/** Runtime configuration for the preview decorations. */
export interface PreviewConfig {
  readonly notePath: string
  readonly links?: readonly NoteLinkDto[]
  readonly labels?: PreviewLabels
}

const defaultConfig: PreviewConfig = { notePath: '' }

/** Facet carrying the initial configuration of the preview extensions. */
const previewConfigFacet = Facet.define<PreviewConfig, PreviewConfig>({
  combine: values => values[values.length - 1] ?? defaultConfig,
})

const configField = StateField.define<PreviewConfig>({
  create: state => state.facet(previewConfigFacet),
  update: (value, tr) => {
    let next = value
    for (const effect of tr.effects) {
      if (effect.is(previewConfigEffect)) next = effect.value
    }
    return next
  },
})

/** Replace the running preview configuration (for example a refreshed link index). */
export const previewConfigEffect = StateEffect.define<PreviewConfig>()

/**
 * Read the widget labels currently attached to an editor.
 * @param view - editor view.
 * @returns labels, or an empty object when none were configured.
 */
function labelsOf(view: EditorView): PreviewLabels {
  return view.state.field(configField).labels ?? {}
}

/** Build a plain element with a class and optional text. */
function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Dispatch a selection at one document line and focus the editor. */
function revealLine(view: EditorView, lineIndex: number): void {
  const doc = view.state.doc
  const line = doc.line(Math.min(Math.max(lineIndex + 1, 1), doc.lines))
  view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true })
  view.focus()
}

/** Widget rendering an `![alt](url)` or `![[img]]` image inline. */
class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly title: string,
  ) {
    super()
  }

  override eq(other: WidgetType): boolean {
    return other instanceof ImageWidget && other.src === this.src && other.alt === this.alt && other.title === this.title
  }

  override toDOM(): HTMLElement {
    const wrap = element('span', 'ov-lp-image')
    const image = document.createElement('img')
    image.src = this.src
    image.alt = this.alt
    if (this.title.length > 0) image.title = this.title
    image.loading = 'lazy'
    image.draggable = false
    wrap.appendChild(image)
    return wrap
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** Widget rendering a clickable task checkbox over `[ ]` / `[x]`. */
class CheckboxWidget extends WidgetType {
  constructor(
    readonly from: number,
    readonly to: number,
    readonly checked: boolean,
  ) {
    super()
  }

  override eq(other: WidgetType): boolean {
    return other instanceof CheckboxWidget && other.from === this.from && other.to === this.to && other.checked === this.checked
  }

  override toDOM(view: EditorView): HTMLElement {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.className = 'ov-lp-checkbox'
    input.checked = this.checked
    const labels = labelsOf(view)
    if (labels.taskToggle !== undefined) {
      input.setAttribute('aria-label', labels.taskToggle)
      input.title = labels.taskToggle
    }
    const stop = (event: Event): void => {
      if (event instanceof MouseEvent && event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
    }
    input.addEventListener('mousedown', stop)
    input.addEventListener('click', (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      toggleTask(view, this.from, this.to)
    })
    return input
  }
}

/** Toggle one task marker in the source through a CodeMirror change. */
function toggleTask(view: EditorView, from: number, to: number): void {
  const doc = view.state.doc
  if (from < 0 || to > doc.length || to - from !== 3) return
  const current = doc.sliceString(from, to)
  const match = /^\[([ xX])\]$/.exec(current)
  if (match === null) return
  view.dispatch({
    changes: { from, to, insert: match[1] === ' ' ? '[x]' : '[ ]' },
    userEvent: 'input.toggle',
  })
}

/** Widget rendering a horizontal rule line. */
class HrWidget extends WidgetType {
  override eq(other: WidgetType): boolean {
    return other instanceof HrWidget
  }

  override toDOM(): HTMLElement {
    return element('span', 'ov-lp-hr-widget')
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** Widget rendering one unordered-list bullet. */
class BulletWidget extends WidgetType {
  override eq(other: WidgetType): boolean {
    return other instanceof BulletWidget
  }

  override toDOM(): HTMLElement {
    const mark = element('span', 'ov-lp-bullet', '•')
    mark.setAttribute('aria-hidden', 'true')
    return mark
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** Widget rendering a callout header in place of `> [!type] Title`. */
class CalloutHeaderWidget extends WidgetType {
  constructor(
    readonly type: string,
    readonly title: string,
  ) {
    super()
  }

  override eq(other: WidgetType): boolean {
    return other instanceof CalloutHeaderWidget && other.type === this.type && other.title === this.title
  }

  override toDOM(): HTMLElement {
    const head = element('span', 'ov-lp-callout-title')
    const mark = element('span', 'ov-callout-mark')
    mark.setAttribute('aria-hidden', 'true')
    head.appendChild(mark)
    head.appendChild(document.createTextNode(this.title))
    return head
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** Widget rendering a collapsed frontmatter property list. */
class FrontmatterWidget extends WidgetType {
  constructor(
    readonly line: number,
    readonly entries: readonly FrontmatterEntry[],
    readonly editLabel: string,
  ) {
    super()
  }

  override eq(other: WidgetType): boolean {
    return other instanceof FrontmatterWidget
      && other.line === this.line
      && other.editLabel === this.editLabel
      && other.entries.length === this.entries.length
      && other.entries.every((entry, index) => {
        const mine = this.entries[index]
        return mine !== undefined && entry.key === mine.key && entry.value === mine.value && entry.line === mine.line
      })
  }

  override toDOM(view: EditorView): HTMLElement {
    const root = element('div', 'ov-properties ov-lp-frontmatter-widget')
    if (this.editLabel.length > 0) {
      root.title = this.editLabel
      root.setAttribute('aria-label', this.editLabel)
    }
    for (const entry of this.entries) {
      const row = element('div', 'ov-property-row')
      row.appendChild(element('span', 'ov-property-key', entry.key))
      row.appendChild(element('span', 'ov-property-value', entry.value.length === 0 ? '—' : entry.value))
      root.appendChild(row)
    }
    if (this.entries.length === 0) {
      root.appendChild(element('span', 'ov-property-key', '—'))
    }
    root.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      revealLine(view, this.line)
    })
    return root
  }
}

/** Widget rendering a GFM table block. */
class TableWidget extends WidgetType {
  constructor(
    readonly line: number,
    readonly header: readonly string[],
    readonly alignments: readonly TableAlignment[],
    readonly rows: readonly (readonly string[])[],
    readonly editLabel: string,
  ) {
    super()
  }

  override eq(other: WidgetType): boolean {
    return other instanceof TableWidget
      && other.line === this.line
      && other.editLabel === this.editLabel
      && sameStrings(other.header, this.header)
      && sameStrings(other.alignments, this.alignments)
      && other.rows.length === this.rows.length
      && other.rows.every((row, index) => sameStrings(row, this.rows[index] ?? []))
  }

  override toDOM(view: EditorView): HTMLElement {
    const root = element('div', 'ov-lp-table-widget')
    if (this.editLabel.length > 0) {
      root.title = this.editLabel
      root.setAttribute('aria-label', this.editLabel)
    }
    const table = document.createElement('table')
    const thead = document.createElement('thead')
    const headRow = document.createElement('tr')
    this.header.forEach((cell, index) => {
      const th = element('th', '', cell)
      const align = alignOf(this.alignments[index])
      if (align !== '') th.style.textAlign = align
      headRow.appendChild(th)
    })
    thead.appendChild(headRow)
    table.appendChild(thead)
    const tbody = document.createElement('tbody')
    for (const row of this.rows) {
      const tr = document.createElement('tr')
      row.forEach((cell, index) => {
        const td = element('td', '', cell)
        const align = alignOf(this.alignments[index])
        if (align !== '') td.style.textAlign = align
        tr.appendChild(td)
      })
      tbody.appendChild(tr)
    }
    table.appendChild(tbody)
    root.appendChild(table)
    root.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      revealLine(view, this.line)
    })
    return root
  }
}

/** Map a table alignment to a CSS text-align value (empty for default). */
function alignOf(alignment: TableAlignment | undefined): string {
  if (alignment === 'center' || alignment === 'right' || alignment === 'left') return alignment
  return ''
}

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

/** Widget rendering a fenced code block. */
class CodeBlockWidget extends WidgetType {
  constructor(
    readonly line: number,
    readonly info: string,
    readonly content: string,
    readonly editLabel: string,
  ) {
    super()
  }

  override eq(other: WidgetType): boolean {
    return other instanceof CodeBlockWidget
      && other.line === this.line
      && other.info === this.info
      && other.content === this.content
      && other.editLabel === this.editLabel
  }

  override toDOM(view: EditorView): HTMLElement {
    const root = element('div', 'ov-lp-code-widget')
    if (this.editLabel.length > 0) {
      root.title = this.editLabel
      root.setAttribute('aria-label', this.editLabel)
    }
    const language = this.info.split(/\s+/)[0] ?? ''
    if (language.length > 0) root.appendChild(element('div', 'ov-lp-code-lang', language))
    const pre = document.createElement('pre')
    const code = document.createElement('code')
    code.textContent = this.content
    pre.appendChild(code)
    root.appendChild(pre)
    root.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      revealLine(view, this.line)
    })
    return root
  }
}

/** Instantiate the widget for one plan replacement. */
function widgetFor(widget: PreviewWidget, editLabels: PreviewLabels): WidgetType {
  switch (widget.kind) {
    case 'image':
      return new ImageWidget(widget.src, widget.alt, widget.title)
    case 'checkbox':
      return new CheckboxWidget(widget.from, widget.to, widget.checked)
    case 'hr':
      return new HrWidget()
    case 'bullet':
      return new BulletWidget()
    case 'callout-header':
      return new CalloutHeaderWidget(widget.type, widget.title)
    case 'frontmatter':
      return new FrontmatterWidget(widget.line, widget.entries, editLabels.frontmatterEdit ?? '')
    case 'table':
      return new TableWidget(widget.line, widget.header, widget.alignments, widget.rows, editLabels.tableEdit ?? '')
    case 'code':
      return new CodeBlockWidget(widget.line, widget.info, widget.content, editLabels.codeEdit ?? '')
  }
}

/** Translate one pure plan into a CodeMirror decoration set. */
function decorationsFor(plan: PreviewPlan, state: EditorState, labels: PreviewLabels): DecorationSet {
  const ranges: ReturnType<Decoration['range']>[] = []
  const doc = state.doc
  for (const entry of plan.lines) {
    if (entry.line >= doc.lines) continue
    const from = doc.line(entry.line + 1).from
    ranges.push(Decoration.line({
      class: entry.className,
      ...(entry.attributes === undefined ? {} : { attributes: { ...entry.attributes } }),
    }).range(from))
  }
  for (const entry of plan.marks) {
    if (entry.from >= entry.to || entry.to > doc.length) continue
    ranges.push(Decoration.mark({
      class: entry.className,
      ...(entry.attributes === undefined ? {} : { attributes: { ...entry.attributes } }),
    }).range(entry.from, entry.to))
  }
  for (const entry of plan.replaces) {
    if (entry.from >= entry.to || entry.to > doc.length) continue
    if (entry.widget === undefined) {
      ranges.push(Decoration.replace({}).range(entry.from, entry.to))
      continue
    }
    const widget = widgetFor(entry.widget, labels)
    ranges.push(Decoration.replace({
      widget,
      block: entry.block === true,
    }).range(entry.from, entry.to))
  }
  return Decoration.set(ranges, true)
}

/** Zero-based line indices touched by any cursor range. */
function activeLinesOf(state: EditorState): Set<number> {
  const lines = new Set<number>()
  for (const range of state.selection.ranges) {
    const from = state.doc.lineAt(range.from).number - 1
    const to = state.doc.lineAt(range.to).number - 1
    for (let line = from; line <= to; line += 1) lines.add(line)
  }
  return lines
}

/** Current preview state kept in the editor state field. */
interface PreviewState {
  readonly config: PreviewConfig
  readonly analysis: BlockAnalysis
  readonly decorations: DecorationSet
}

/** Recompute the decoration set for one state and configuration. */
function computePreviewState(state: EditorState, config: PreviewConfig, analysis?: BlockAnalysis): PreviewState {
  const blocks = analysis ?? analyzeBlocks(state.doc.toString())
  const options: PreviewOptions = {
    notePath: config.notePath,
    activeLines: activeLinesOf(state),
    ...(config.links === undefined ? {} : { links: config.links }),
  }
  const plan = buildPreviewPlanFromAnalysis(blocks, options)
  return { config, analysis: blocks, decorations: decorationsFor(plan, state, config.labels ?? {}) }
}

const previewField = StateField.define<PreviewState>({
  create: state => computePreviewState(state, state.facet(previewConfigFacet)),
  update: (value, tr) => {
    let config = value.config
    for (const effect of tr.effects) {
      if (effect.is(previewConfigEffect)) config = effect.value
    }
    const docChanged = tr.docChanged || tr.startState.doc !== tr.state.doc
    const configChanged = config !== value.config
    const selectionChanged = !tr.startState.selection.eq(tr.state.selection)
    if (!docChanged && !configChanged && !selectionChanged) return value
    const analysis = docChanged ? analyzeBlocks(tr.state.doc.toString()) : value.analysis
    return computePreviewState(tr.state, config, analysis)
  },
  provide: field => EditorView.decorations.from(field, value => value.decorations),
})

/**
 * Build the CodeMirror preview extension set for one document.
 * @param config - note path, optional link index, and widget labels.
 * @returns extensions to add to the editor state.
 */
export function previewExtensions(config: PreviewConfig): Extension[] {
  return [
    previewConfigFacet.of(config),
    configField,
    previewField,
  ]
}

/**
 * Reconfigure the preview after the link index or labels changed.
 * @param view - editor view.
 * @param config - replacement configuration.
 */
export function updatePreviewConfig(view: EditorView, config: PreviewConfig): void {
  view.dispatch({ effects: previewConfigEffect.of(config) })
}
