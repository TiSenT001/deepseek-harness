/**
 * Canvas rail tests: snapshot building, outline/image filtering, selection
 * summaries, preview routing, and the shared store's change detection and
 * focus-command registration. Everything here is pure or store-level; the
 * React rail is exercised by the browser E2E once the pane publishes snapshots.
 * @module dsh-obsidian-vault/tests/pur-rail
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type {
  PurCodeNodeElement,
  PurElement,
  PurGroupElement,
  PurImageElement,
  PurLineElement,
  PurNoteLinkElement,
  PurTextElement,
} from '../src/pur-kernel/index.ts'
import {
  PurInspectionStore,
  buildPurInspection,
  buildPurSelection,
  clearPurInspection,
  filterPurImages,
  filterPurOutline,
  focusPurElement,
  formatPurSelectionInfo,
  getPurInspectionSnapshot,
  isExternalPurTarget,
  isPurCanvasPath,
  purPreviewKind,
  purPreviewOpenPath,
  purSelectionGroupLabel,
  publishPurInspection,
  renamePurElement,
  resetPurInspectionStore,
  setPurInspectionHost,
  subscribePurInspection,
  visiblePurOutline,
  type PurOutlineFilterOptions,
  type PurInspectionSelection,
  type PurSelectionInfoCopy,
} from '../src/client/ui/kit/pur-inspection.ts'

interface ImageOptions {
  readonly x?: number
  readonly y?: number
  readonly w?: number
  readonly h?: number
  readonly title?: string
  readonly thumb?: string
  readonly dataURL?: string
  readonly link?: string
  readonly locked?: boolean
}

function imageElement(id: string, original: string, options: ImageOptions = {}): PurImageElement {
  return {
    id,
    type: 'image',
    x: options.x ?? 0,
    y: options.y ?? 0,
    w: options.w ?? 300,
    h: options.h ?? 200,
    original,
    ...(options.title === undefined ? {} : { title: options.title }),
    ...(options.thumb === undefined ? {} : { thumb: options.thumb }),
    ...(options.dataURL === undefined ? {} : { dataURL: options.dataURL }),
    ...(options.link === undefined ? {} : { link: options.link }),
    ...(options.locked === true ? { locked: true } : {}),
  }
}

function textElement(id: string, content: string, options: { readonly title?: string; readonly x?: number; readonly y?: number; readonly w?: number } = {}): PurTextElement {
  return {
    id,
    type: 'text',
    x: options.x ?? 0,
    y: options.y ?? 0,
    w: options.w ?? 200,
    h: 100,
    content,
    ...(options.title === undefined ? {} : { title: options.title }),
  }
}

function noteLinkElement(id: string, link: string, content = ''): PurNoteLinkElement {
  return { id, type: 'note-link', x: 10, y: 20, w: 220, h: 90, link, content }
}

function codeNodeElement(id: string, title: string, content: string): PurCodeNodeElement {
  return { id, type: 'code-node', x: 0, y: 0, w: 240, h: 120, content, title }
}

function groupElement(id: string, content: string, children: readonly PurElement[]): PurGroupElement {
  return {
    id,
    type: 'group',
    x: 0,
    y: 0,
    w: 800,
    h: 600,
    children: [...children],
    ...(content === '' ? {} : { content }),
  }
}

function lineElement(id: string, from: string, to: string): PurLineElement {
  return { id, type: 'line', from, to }
}

/** Depth-first lookup of one element in the tree. */
function findElement(elements: readonly PurElement[], id: string): PurElement | undefined {
  for (const element of elements) {
    if (element.id === id) return element
    if (element.type === 'group') {
      const nested = findElement(element.children, id)
      if (nested !== undefined) return nested
    }
  }
  return undefined
}

/**
 * Sample canvas: a labelled group with an image, a text card and a nested
 * unnamed group (asset image + note link), plus a top-level inline image, a
 * code node and one line. Nine elements, three images, two groups.
 */
function sampleElements(): PurElement[] {
  return [
    groupElement('g1', '参考图', [
      imageElement('i1', '附件/a.png', { x: 20, y: 30, w: 320, h: 240, thumb: 'pur-asset:t1', link: '笔记/foo.md' }),
      textElement('t1', '标题\n正文', { x: 40, y: 300, title: '标题' }),
      groupElement('g2', '', [
        imageElement('i2', 'pur-asset:abc', { x: 5, y: 6, w: 128, h: 96, locked: true }),
        noteLinkElement('l1', '笔记/foo.md', 'Foo\n摘要'),
      ]),
    ]),
    imageElement('i3', '', { x: 900, y: 10, w: 64, h: 64, dataURL: 'data:image/png;base64,AAAA', thumb: 'pur-asset:t3' }),
    codeNodeElement('c1', '脚本', 'body'),
    lineElement('line1', 'i1', 'i3'),
  ]
}

const kindLabels = {
  image: '图片',
  text: '文本',
  'note-link': '链接',
  'code-node': '代码节点',
  group: '分组',
  line: '连线',
} as const

const copyLabels: PurSelectionInfoCopy = {
  type: 'Type',
  title: 'Title',
  summary: 'Content',
  size: 'Size',
  position: 'Position',
  group: 'Group',
  file: 'File',
  source: 'Source',
  link: 'Link',
  inlineImage: 'Inline image',
  topLevel: 'Top level',
  unnamedGroup: 'Untitled group',
}

test('isPurCanvasPath recognizes both canvas extensions case-insensitively', () => {
  assert.equal(isPurCanvasPath('画布/board.purstudio'), true)
  assert.equal(isPurCanvasPath('画布/board.PURSTUDIO'), true)
  assert.equal(isPurCanvasPath('画布/board.canvas'), true)
  assert.equal(isPurCanvasPath('画布/board.md'), false)
  assert.equal(isPurCanvasPath('画布/board.purstudio.bak'), false)
})

test('preview routing separates images, notes, other files and external URLs', () => {
  assert.equal(purPreviewKind('pur-asset:abc'), 'image')
  assert.equal(purPreviewKind('data:image/png;base64,AAAA'), 'image')
  assert.equal(purPreviewKind('附件/a.PNG'), 'image')
  assert.equal(purPreviewKind('笔记/foo.md'), 'note')
  assert.equal(purPreviewKind('笔记/foo'), 'note')
  assert.equal(purPreviewKind('画布/b.canvas'), 'other')
  assert.equal(purPreviewKind('https://example.com/a.png'), 'other')
  assert.equal(purPreviewOpenPath('笔记/foo.md'), '笔记/foo.md')
  assert.equal(purPreviewOpenPath('笔记/foo'), '笔记/foo.md')
  assert.equal(purPreviewOpenPath('pur-asset:abc'), 'pur-asset:abc')
  assert.equal(purPreviewOpenPath('画布/b.canvas'), '画布/b.canvas')
  assert.equal(isExternalPurTarget('https://example.com/a'), true)
  assert.equal(isExternalPurTarget('笔记/foo.md'), false)
})

test('analysis derives outline order, group counts, image entries and totals', () => {
  const snapshot = buildPurInspection({
    path: '画布/board.purstudio',
    elements: sampleElements(),
    view: { offsetX: 12, offsetY: -4, scale: 1.25 },
    selectedIds: [],
  })
  assert.equal(snapshot.path, '画布/board.purstudio')
  assert.equal(snapshot.zoom, 125)
  assert.equal(snapshot.revision, 0)
  assert.equal(snapshot.updatedAt, 0)
  assert.deepEqual(snapshot.selectedIds, [])
  assert.deepEqual(snapshot.selection, [])
  assert.deepEqual(snapshot.outline.map(row => [row.id, row.depth, row.parentId, row.kind]), [
    ['g1', 0, null, 'group'],
    ['i1', 1, 'g1', 'image'],
    ['t1', 1, 'g1', 'text'],
    ['g2', 1, 'g1', 'group'],
    ['i2', 2, 'g2', 'image'],
    ['l1', 2, 'g2', 'note-link'],
    ['i3', 0, null, 'image'],
    ['c1', 0, null, 'code-node'],
  ])
  assert.deepEqual(snapshot.counts, { elements: 9, images: 3, groups: 2, links: 1, texts: 1, codeNodes: 1, lines: 1 })
  // Lines stay out of the outline but remain in the totals.
  assert.deepEqual(snapshot.outline.map(row => row.id), ['g1', 'i1', 't1', 'g2', 'i2', 'l1', 'i3', 'c1'])
  const g1 = snapshot.outline.find(row => row.id === 'g1')
  const g2 = snapshot.outline.find(row => row.id === 'g2')
  assert.equal(g1?.imageCount, 2)
  assert.equal(g1?.childCount, 3)
  assert.equal(g2?.imageCount, 1)
  assert.equal(g2?.childCount, 2)
  assert.equal(g2?.label, '')
  const byId = new Map(snapshot.outline.map(row => [row.id, row]))
  assert.equal(byId.get('i1')?.label, 'a.png')
  assert.equal(byId.get('i2')?.label, 'abc')
  assert.equal(byId.get('i3')?.label, '')
  assert.equal(byId.get('t1')?.label, '标题')
  assert.equal(byId.get('t1')?.summary, '标题\n正文')
  assert.equal(byId.get('l1')?.label, 'foo')
  assert.equal(byId.get('c1')?.label, '脚本')

  assert.deepEqual(snapshot.images.map(image => image.id), ['i1', 'i2', 'i3'])
  const [i1, i2, i3] = snapshot.images
  assert.equal(i1?.groupLabel, '参考图')
  assert.equal(i1?.filename, 'a.png')
  assert.equal(i1?.thumb, 'pur-asset:t1')
  assert.equal(i1?.link, '笔记/foo.md')
  assert.equal(i1?.parentId, 'g1')
  assert.equal(i2?.groupLabel, '')
  assert.equal(i2?.filename, '')
  assert.equal(i2?.locked, true)
  assert.equal(i3?.groupLabel, undefined)
  assert.equal(i3?.parentId, null)
  assert.equal(i3?.dataURL, 'data:image/png;base64,AAAA')
  assert.ok(i2?.searchText.includes('pur-asset:abc'))
})

test('outline collapse hides descendants at every depth', () => {
  const snapshot = buildPurInspection({ path: 'p', elements: sampleElements(), view: { offsetX: 0, offsetY: 0, scale: 1 }, selectedIds: [] })
  const ids = (rows: readonly { readonly id: string }[]): string[] => rows.map(row => row.id)
  assert.deepEqual(ids(visiblePurOutline(snapshot.outline, new Set())), ['g1', 'i1', 't1', 'g2', 'i2', 'l1', 'i3', 'c1'])
  assert.deepEqual(ids(visiblePurOutline(snapshot.outline, new Set(['g1']))), ['g1', 'i3', 'c1'])
  assert.deepEqual(ids(visiblePurOutline(snapshot.outline, new Set(['g2']))), ['g1', 'i1', 't1', 'g2', 'i3', 'c1'])
  assert.deepEqual(ids(visiblePurOutline(snapshot.outline, new Set(['g1', 'g2']))), ['g1', 'i3', 'c1'])
})

test('an image title overrides its file label in the image list, outline and inspector', () => {
  const view = { offsetX: 0, offsetY: 0, scale: 1 }
  const titled = buildPurInspection({
    path: 'p',
    elements: [imageElement('ti', 'pur-asset:abc.png', { title: '悬崖参考' })],
    view,
    selectedIds: ['ti'],
  })
  assert.equal(titled.images[0]?.label, '悬崖参考')
  assert.equal(titled.images[0]?.filename, '')
  assert.ok(titled.images[0]?.searchText.includes('悬崖参考'))
  assert.equal(titled.selection[0]?.label, '悬崖参考')
  assert.deepEqual(filterPurOutline(titled.outline, '悬崖').map(row => row.id), ['ti'])
  const untitled = buildPurInspection({
    path: 'p',
    elements: [imageElement('ti', 'pur-asset:abc.png')],
    view,
    selectedIds: [],
  })
  assert.equal(untitled.images[0]?.label, 'abc.png')
})

test('outline search matches labels, text, file names and links case-insensitively', () => {
  const snapshot = buildPurInspection({ path: 'p', elements: sampleElements(), view: { offsetX: 0, offsetY: 0, scale: 1 }, selectedIds: [] })
  const ids = (query: string): string[] => filterPurOutline(snapshot.outline, query).map(row => row.id)
  assert.deepEqual(ids('正文'), ['g1', 't1'])
  assert.deepEqual(ids('A.PNG'), ['g1', 'i1'])
  assert.deepEqual(ids('笔记'), ['g1', 'i1', 'g2', 'l1'])
  assert.deepEqual(ids('foo'), ['g1', 'i1', 'g2', 'l1'])
  assert.deepEqual(ids('abc'), ['g1', 'g2', 'i2'])
  assert.deepEqual(ids('参考图'), ['g1'])
  assert.deepEqual(ids('  不存在的文字  '), [])
  assert.deepEqual(ids('   '), ['g1', 'i1', 't1', 'g2', 'i2', 'l1', 'i3', 'c1'])
})

test('outline search matches localized kind names and expands collapsed groups', () => {
  const snapshot = buildPurInspection({ path: 'p', elements: sampleElements(), view: { offsetX: 0, offsetY: 0, scale: 1 }, selectedIds: [] })
  const ids = (query: string, collapsed = new Set<string>()): string[] =>
    visiblePurOutline(snapshot.outline, collapsed, query, { kindLabels }).map(row => row.id)
  assert.deepEqual(ids('分组'), ['g1', 'g2'])
  assert.deepEqual(ids('图片'), ['g1', 'i1', 'g2', 'i2', 'i3'])
  // Filtering ignores the collapsed set so matches inside a folded group stay reachable.
  assert.deepEqual(ids('正文', new Set(['g1', 'g2'])), ['g1', 't1'])
  assert.deepEqual(ids('文字', new Set(['g1'])), [])
})

test('image search matches file name, asset id, group label and localized kind', () => {
  const snapshot = buildPurInspection({ path: 'p', elements: sampleElements(), view: { offsetX: 0, offsetY: 0, scale: 1 }, selectedIds: [] })
  const ids = (query: string, labels: PurOutlineFilterOptions['kindLabels'] = kindLabels): string[] =>
    filterPurImages(snapshot.images, query, { kindLabels: labels }).map(image => image.id)
  assert.deepEqual(ids(''), ['i1', 'i2', 'i3'])
  assert.deepEqual(ids('a.png'), ['i1'])
  assert.deepEqual(ids('A.PNG'), ['i1'])
  assert.deepEqual(ids('abc'), ['i2'])
  assert.deepEqual(ids('参考图'), ['i1'])
  assert.deepEqual(ids('图片'), ['i1', 'i2', 'i3'])
  assert.deepEqual(ids('图片', {}), [])
  assert.deepEqual(ids('missing'), [])
})

test('selection carries kind, dimensions, group chain, image facts and open-right targets', () => {
  const elements = sampleElements()
  const selection = buildPurSelection(elements, ['i2', 't1', 'missing', 'g1', 'i1', 'i3', 'l1', 'c1', 'line1'])
  assert.deepEqual(selection.map(entry => entry.id), ['i2', 't1', 'g1', 'i1', 'i3', 'l1', 'c1', 'line1'])
  const byId = new Map(selection.map(entry => [entry.id, entry]))

  const i2 = byId.get('i2') as PurInspectionSelection
  assert.equal(i2.kind, 'image')
  assert.equal(i2.label, 'abc')
  assert.equal(i2.imageSource, 'pur-asset:abc')
  assert.equal(i2.openRight, 'pur-asset:abc')
  assert.equal(i2.imageInline, undefined)
  assert.equal(i2.filename, undefined)
  assert.equal(i2.locked, true)
  assert.deepEqual(i2.groupIds, ['g1', 'g2'])
  assert.deepEqual(i2.groupLabels, ['参考图', ''])
  assert.deepEqual([i2.x, i2.y, i2.w, i2.h], [5, 6, 128, 96])

  const i1 = byId.get('i1') as PurInspectionSelection
  assert.equal(i1.filename, 'a.png')
  assert.equal(i1.imageSource, '附件/a.png')
  assert.equal(i1.link, '笔记/foo.md')
  // A linked image opens its note, matching the canvas element menu target.
  assert.equal(i1.openRight, '笔记/foo.md')
  assert.deepEqual(i1.groupIds, ['g1'])
  assert.deepEqual(i1.groupLabels, ['参考图'])

  const i3 = byId.get('i3') as PurInspectionSelection
  assert.equal(i3.openRight, undefined)
  assert.equal(i3.imageSource, undefined)
  assert.equal(i3.imageInline, true)
  assert.equal(i3.imageDataURL, 'data:image/png;base64,AAAA')
  assert.equal(i3.filename, undefined)
  assert.equal(i3.label, '')
  assert.deepEqual(i3.groupIds, [])

  const t1 = byId.get('t1') as PurInspectionSelection
  assert.equal(t1.kind, 'text')
  assert.equal(t1.label, '标题')
  assert.equal(t1.summary, '标题\n正文')
  assert.equal(t1.openRight, undefined)

  const g1 = byId.get('g1') as PurInspectionSelection
  assert.equal(g1.kind, 'group')
  assert.equal(g1.label, '参考图')
  assert.equal(g1.childCount, 3)
  assert.equal(g1.imageCount, 2)
  assert.deepEqual(g1.groupIds, [])
  assert.equal(g1.openRight, undefined)

  const l1 = byId.get('l1') as PurInspectionSelection
  assert.equal(l1.kind, 'note-link')
  assert.equal(l1.label, 'foo')
  assert.equal(l1.link, '笔记/foo.md')
  assert.equal(l1.openRight, '笔记/foo.md')
  assert.deepEqual(l1.groupIds, ['g1', 'g2'])

  const line = byId.get('line1') as PurInspectionSelection
  assert.equal(line.kind, 'line')
  assert.equal(line.openRight, undefined)
  assert.deepEqual([line.x, line.y, line.w, line.h], [0, 0, 0, 0])
})

test('selection preserves set order and drops ids that are no longer in the tree', () => {
  const selection = buildPurSelection(sampleElements(), ['c1', 'i1'])
  assert.deepEqual(selection.map(entry => entry.id), ['c1', 'i1'])
  assert.deepEqual(buildPurSelection(sampleElements(), []), [])
})

test('selection handles external note links, unlabelled images and group links', () => {
  const elements: PurElement[] = [
    noteLinkElement('ext', 'https://example.com/a', 'External'),
    imageElement('inline', '', { dataURL: 'data:image/png;base64,BBBB' }),
    { ...groupElement('g', '组', []), link: '笔记/foo.md' },
    textElement('t', 'just body'),
  ]
  const selection = buildPurSelection(elements, ['ext', 'inline', 'g', 't'])
  const byId = new Map(selection.map(entry => [entry.id, entry]))
  assert.equal(byId.get('ext')?.openRight, 'https://example.com/a')
  assert.equal(byId.get('ext')?.label, 'https://example.com/a')
  assert.equal(isExternalPurTarget(byId.get('ext')?.openRight ?? ''), true)
  assert.equal(byId.get('inline')?.openRight, undefined)
  assert.equal(byId.get('inline')?.imageInline, true)
  assert.equal(byId.get('inline')?.label, '')
  assert.equal(byId.get('g')?.openRight, '笔记/foo.md')
  assert.equal(byId.get('g')?.imageCount, 0)
  assert.equal(byId.get('t')?.label, 'just body')
  assert.equal(byId.get('t')?.summary, 'just body')
})

test('copy info formats localized fields and group chain', () => {
  const selection = buildPurSelection(sampleElements(), ['i1', 'g1', 'line1'])
  const byId = new Map(selection.map(entry => [entry.id, entry]))
  const i1 = byId.get('i1') as PurInspectionSelection
  assert.equal(formatPurSelectionInfo(i1, '图片', copyLabels), [
    'Type: 图片',
    'Title: a.png',
    'Size: 320 × 240',
    'Position: 20, 30',
    'Group: 参考图',
    'File: a.png',
    'Source: 附件/a.png',
    'Link: 笔记/foo.md',
  ].join('\n'))
  assert.equal(
    formatPurSelectionInfo(byId.get('g1') as PurInspectionSelection, '分组', copyLabels),
    ['Type: 分组', 'Title: 参考图', 'Size: 800 × 600', 'Position: 0, 0', 'Group: Top level'].join('\n'),
  )
  const line = formatPurSelectionInfo(byId.get('line1') as PurInspectionSelection, '连线', copyLabels)
  assert.equal(line.includes('Size:'), false)
  assert.equal(line.includes('Position: 0, 0'), true)
  assert.equal(purSelectionGroupLabel(i1, { topLevel: 'Top level', unnamedGroup: 'Untitled group' }), '参考图')
  const unnamed = buildPurSelection(sampleElements(), ['i2'])[0] as PurInspectionSelection
  assert.equal(purSelectionGroupLabel(unnamed, { topLevel: 'Top level', unnamedGroup: 'Untitled group' }), '参考图 / Untitled group')
})

test('store skips unchanged publishes, separates selection/zoom updates and reuses derived arrays', () => {
  const store = new PurInspectionStore()
  const elements = sampleElements()
  const view = { offsetX: 0, offsetY: 0, scale: 1 }
  const selected = new Set<string>()
  let notifications = 0
  const unsubscribe = store.subscribe(() => { notifications += 1 })
  const first = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(first.revision, 1)
  assert.equal(notifications, 1)
  assert.equal(store.getSnapshot('画布/a.purstudio'), first)
  assert.equal(store.getSnapshot('画布/b.purstudio'), undefined)

  // No change at all: same snapshot object, no notification.
  const second = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(second, first)
  assert.equal(notifications, 1)

  // Pan-only frames do not change anything the rail renders.
  view.offsetX = 120
  view.offsetY = -60
  const panned = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(panned, first)
  assert.equal(notifications, 1)

  // Moving an unselected element does not republish either.
  const i3 = elements.find(element => element.id === 'i3') as PurImageElement
  i3.x = 950
  const moved = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(moved, first)
  assert.equal(notifications, 1)

  // Zoom change: new snapshot, same derived arrays.
  view.scale = 2
  const zoomed = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(zoomed.revision, 2)
  assert.equal(zoomed.zoom, 200)
  assert.equal(zoomed.outline, first.outline)
  assert.equal(zoomed.images, first.images)
  assert.equal(zoomed.selection, first.selection)
  assert.equal(notifications, 2)

  // Selection change rebuilds only the selection.
  selected.add('i1')
  const selectedSnapshot = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(selectedSnapshot.revision, 3)
  assert.deepEqual(selectedSnapshot.selectedIds, ['i1'])
  assert.equal(selectedSnapshot.selection.length, 1)
  assert.equal(selectedSnapshot.selection[0]?.id, 'i1')
  assert.equal(selectedSnapshot.outline, first.outline)
  assert.equal(selectedSnapshot.images, first.images)
  assert.equal(notifications, 3)

  // Moving the selected element updates its inspector geometry and keeps the
  // outline/image arrays.
  const i1 = findElement(elements, 'i1') as PurImageElement
  i1.x = 77
  const movedSelection = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(movedSelection.revision, 4)
  assert.equal(movedSelection.selection[0]?.x, 77)
  assert.equal(movedSelection.outline, first.outline)
  assert.equal(movedSelection.images, first.images)

  // Content change is structural: a full rebuild replaces the derived arrays.
  const t1 = findElement(elements, 't1') as PurTextElement
  t1.title = '新标题'
  t1.content = '新的标题\n新的正文'
  const edited = store.publish('画布/a.purstudio', { elements, view, selectedIds: selected })
  assert.equal(edited.revision, 5)
  assert.notEqual(edited.outline, first.outline)
  assert.equal(edited.outline.find(row => row.id === 't1')?.label, '新标题')
  assert.equal(edited.outline.find(row => row.id === 't1')?.summary, '新的标题\n新的正文')
  assert.equal(edited.selection[0]?.id, 'i1')
  assert.equal(notifications, 5)

  unsubscribe()
  store.publish('画布/a.purstudio', { elements, view, selectedIds: new Set(['i2']) })
  assert.equal(notifications, 5)
})

test('store isolates documents, clears snapshots and notifies only on change', () => {
  const store = new PurInspectionStore()
  const elements = sampleElements()
  const view = { offsetX: 0, offsetY: 0, scale: 1 }
  let notifications = 0
  store.subscribe(() => { notifications += 1 })
  const a = store.publish('画布/a.purstudio', { elements, view, selectedIds: [] })
  const b = store.publish('画布/b.purstudio', { elements, view, selectedIds: new Set(['i1']) })
  assert.equal(a.path, '画布/a.purstudio')
  assert.equal(b.path, '画布/b.purstudio')
  assert.equal(b.revision, 2)
  assert.equal(b.selection.length, 1)
  assert.equal(store.getSnapshot('画布/a.purstudio'), a)
  assert.equal(store.getSnapshot('画布/b.purstudio'), b)
  assert.equal(notifications, 2)

  store.clear('画布/a.purstudio')
  assert.equal(store.getSnapshot('画布/a.purstudio'), undefined)
  assert.equal(store.getSnapshot('画布/b.purstudio'), b)
  assert.equal(notifications, 3)
  store.clear('画布/a.purstudio')
  assert.equal(notifications, 3)

  store.reset()
  assert.equal(store.getSnapshot('画布/b.purstudio'), undefined)
})

test('store routes focus commands per document and disposes the right host', () => {
  const store = new PurInspectionStore()
  const calls: string[] = []
  assert.equal(store.focus('画布/a.purstudio', 'i1'), false)
  const disposeA = store.setHost('画布/a.purstudio', { focusElement: (id) => { calls.push(`a:${id}`) }, renameElement: (id, title) => { calls.push(`rename-a:${id}:${title}`) } })
  const disposeB = store.setHost('画布/b.purstudio', { focusElement: (id) => { calls.push(`b:${id}`) }, renameElement: () => {} })
  assert.equal(store.focus('画布/a.purstudio', 'i1'), true)
  assert.equal(store.focus('画布/b.purstudio', 'i2'), true)
  assert.equal(store.focus('画布/missing.purstudio', 'i1'), false)
  assert.deepEqual(calls, ['a:i1', 'b:i2'])
  assert.equal(store.rename('画布/a.purstudio', 'i1', '悬崖参考'), true)
  assert.equal(store.rename('画布/missing.purstudio', 'i1', 'x'), false)
  assert.deepEqual(calls, ['a:i1', 'b:i2', 'rename-a:i1:悬崖参考'])

  // A stale disposer must not remove a replaced host.
  const disposeA2 = store.setHost('画布/a.purstudio', { focusElement: (id) => { calls.push(`a2:${id}`) }, renameElement: () => {} })
  assert.equal(disposeA(), false)
  assert.equal(store.focus('画布/a.purstudio', 'i3'), true)
  assert.deepEqual(calls, ['a:i1', 'b:i2', 'rename-a:i1:悬崖参考', 'a2:i3'])
  assert.equal(disposeA2(), true)
  assert.equal(store.focus('画布/a.purstudio', 'i3'), false)
  assert.equal(disposeB(), true)
  assert.equal(store.focus('画布/b.purstudio', 'i2'), false)
})

test('module-level bridge functions share one store and clean up', () => {
  resetPurInspectionStore()
  const path = '测试/global-bridge.purstudio'
  const elements = [textElement('t1', 'hello')]
  let notifications = 0
  const unsubscribe = subscribePurInspection(() => { notifications += 1 })
  const snapshot = publishPurInspection(path, {
    elements,
    view: { offsetX: 0, offsetY: 0, scale: 1 },
    selectedIds: new Set(['t1']),
  })
  assert.equal(getPurInspectionSnapshot(path), snapshot)
  assert.equal(snapshot.selection[0]?.label, 'hello')
  assert.equal(notifications, 1)

  const focused: string[] = []
  const renamed: string[] = []
  const disposeHost = setPurInspectionHost(path, {
    focusElement: (id) => { focused.push(id) },
    renameElement: (id, title) => { renamed.push(`${id}:${title}`) },
  })
  assert.equal(focusPurElement(path, 't1'), true)
  assert.deepEqual(focused, ['t1'])
  assert.equal(renamePurElement(path, 't1', '新名称'), true)
  assert.deepEqual(renamed, ['t1:新名称'])
  disposeHost()
  assert.equal(focusPurElement(path, 't1'), false)
  assert.equal(renamePurElement(path, 't1', 'x'), false)

  clearPurInspection(path)
  assert.equal(getPurInspectionSnapshot(path), undefined)
  assert.equal(notifications, 2)
  unsubscribe()
  resetPurInspectionStore()
  clearPurInspection(path)
  assert.equal(notifications, 2)
})
