/**
 * Inspection bridge between a Pur canvas pane and the workspace right rail.
 *
 * The pane lives in the lazy `client.pur.js` chunk while the rail lives in the
 * main bundle, so the two run as separate module instances. Every piece of
 * shared state therefore hangs off `globalThis`, and both bundle copies resolve
 * the same store. Snapshot building is pure; publishing compares structural and
 * selection fingerprints so a caller can poll without rebuilding the outline
 * for pan-only frames, and the rail only re-renders when something it shows
 * changed.
 * @module dsh-obsidian-vault/client/ui/kit/pur-inspection
 */
import type { PurElement, PurImageElement, PurNoteLinkElement, PurViewState } from '../../../pur-kernel/index.ts'

/** Element kinds the inspection rail understands. */
export type PurInspectionKind = 'image' | 'text' | 'note-link' | 'code-node' | 'group' | 'line'

/** Every element kind, in the order the inspector keys its labels. */
export const PUR_INSPECTION_KINDS: readonly PurInspectionKind[] = ['image', 'text', 'note-link', 'code-node', 'group', 'line']

/** Longest display summary kept for one selected element. */
export const PUR_RAIL_SUMMARY_LIMIT = 400

/** Longest single-line label kept for one outline row or selection. */
export const PUR_RAIL_LABEL_LIMIT = 120

/** Longest element text indexed for substring search. */
export const PUR_RAIL_SEARCH_LIMIT = 4000

/** Selected elements the inspector renders before collapsing the rest. */
export const PUR_RAIL_SELECTION_LIMIT = 20

/** One row in the board outline, in document pre-order. */
export interface PurOutlineRow {
  readonly id: string
  readonly parentId: string | null
  readonly depth: number
  readonly kind: PurInspectionKind
  /** Single-line label; empty when the element carries no text or name. */
  readonly label: string
  /** Full text excerpt for the detail tooltip, capped at {@link PUR_RAIL_SUMMARY_LIMIT}. */
  readonly summary: string
  /** Images inside a group, recursively; 0 for non-groups. */
  readonly imageCount: number
  /** Direct children of a group; 0 for non-groups. */
  readonly childCount: number
  /** Lowercased haystack: label, summary, file name, source and link. */
  readonly searchText: string
}

/** One image card in the canvas, groups included, in document pre-order. */
export interface PurInspectionImage {
  readonly id: string
  readonly parentId: string | null
  /** Nearest owning group label when nested; empty string for an unnamed group. */
  readonly groupLabel?: string
  readonly label: string
  /** File name derived from the source; empty for assets and inline pictures. */
  readonly filename: string
  /** Small stored copy, a `pur-asset:` reference or empty. */
  readonly thumb: string
  /** Original vault path, `pur-asset:` reference, URL or empty. */
  readonly original: string
  /** Inline data URL when the picture is embedded; empty otherwise. */
  readonly dataURL: string
  /** Vault note the picture is linked to; empty when unlinked. */
  readonly link: string
  readonly w: number
  readonly h: number
  readonly locked: boolean
  /** Lowercased haystack: label, file name, source, link and owning group. */
  readonly searchText: string
}

/** Inspector facts for one selected element. */
export interface PurInspectionSelection {
  readonly id: string
  readonly kind: PurInspectionKind
  readonly label: string
  readonly summary: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly locked: boolean
  /** Ancestor group ids, outermost first. */
  readonly groupIds: readonly string[]
  /** Ancestor group labels in the same order; unnamed groups are ''. */
  readonly groupLabels: readonly string[]
  /** Image source reference for image cards. */
  readonly imageSource?: string
  /** Inline data URL, exposed only when no external source exists. */
  readonly imageDataURL?: string
  /** True when the image carries an inline data URL. */
  readonly imageInline?: boolean
  /** File name derived from the source. */
  readonly filename?: string
  /** Vault path or URL the element points at. */
  readonly link?: string
  /** Target the canvas "open on right" menu action would open, when any. */
  readonly openRight?: string
  /** Direct children; group elements only. */
  readonly childCount?: number
  /** Recursive image count; group elements only. */
  readonly imageCount?: number
}

/** Canvas totals shown in the inspector overview. */
export interface PurInspectionCounts {
  readonly elements: number
  readonly images: number
  readonly groups: number
  readonly links: number
  readonly texts: number
  readonly codeNodes: number
  readonly lines: number
}

/** Immutable view of one canvas, derived from the pane's controller state. */
export interface PurInspectionSnapshot {
  readonly path: string
  /** Monotonic revision of the shared store; bumps on every published change. */
  readonly revision: number
  /** Epoch milliseconds of the last change. */
  readonly updatedAt: number
  /** Canvas zoom in percent; pan-only changes do not republish. */
  readonly zoom: number
  readonly selectedIds: readonly string[]
  readonly selection: readonly PurInspectionSelection[]
  readonly outline: readonly PurOutlineRow[]
  readonly images: readonly PurInspectionImage[]
  readonly counts: PurInspectionCounts
}

/** Live controller facts one publish call reads. */
export interface PurInspectionSource {
  readonly elements: readonly PurElement[]
  readonly view: PurViewState
  readonly selectedIds: Iterable<string>
}

/** Raw input for {@link buildPurInspection}. */
export interface PurInspectionInput {
  readonly path: string
  readonly elements: readonly PurElement[]
  readonly view: PurViewState
  readonly selectedIds: Iterable<string>
}

/** Store-assigned metadata for a built snapshot. */
export interface PurInspectionMeta {
  readonly revision?: number
  readonly updatedAt?: number
}

/** Precomputed outline, images and counts for one element tree. */
export interface PurElementAnalysis {
  readonly outline: readonly PurOutlineRow[]
  readonly images: readonly PurInspectionImage[]
  readonly counts: PurInspectionCounts
}

/** How the rail preview renders a target opened on the right. */
export type PurPreviewKind = 'image' | 'note' | 'other'

/** One "open on right" target shown in the rail preview area. */
export interface PurRailPreview {
  readonly target: string
  readonly kind: PurPreviewKind
}

/** Workspace-state binding the page hands to the rail for one canvas. */
export interface PurRailPreviewBinding {
  readonly path: string
  readonly preview: PurRailPreview | undefined
  readonly onClosePreview: () => void
  readonly onOpenRight: (target: string) => void
}

/** Commands the canvas pane registers for the rail. */
export interface PurInspectionHost {
  /** Select and center one element; the pane republishes after it runs. */
  readonly focusElement: (elementId: string) => void
  /** Rename one image card; an empty title restores its default name. */
  readonly renameElement: (elementId: string, title: string) => void
}

/**
 * Whether a vault path names a Pur canvas document.
 * @param path - vault-relative path.
 * @returns true for `.PurStudio` and `.canvas` files.
 */
export function isPurCanvasPath(path: string): boolean {
  return /\.(?:purstudio|canvas)$/i.test(path)
}

/**
 * Whether a target leaves the app instead of opening inside the workspace.
 * @param target - vault path, `pur-asset:` reference or URL.
 * @returns true for `http(s)` URLs.
 */
export function isExternalPurTarget(target: string): boolean {
  return /^https?:/i.test(target)
}

/**
 * Decide which rail preview renders one "open on right" target.
 * @param target - `pur-asset:` reference, inline image data URL, vault path or URL.
 * @returns image, note, or the generic unsupported-file card.
 */
export function purPreviewKind(target: string): PurPreviewKind {
  if (isExternalPurTarget(target)) return 'other'
  if (target.startsWith('pur-asset:') || /^data:image\//i.test(target)) return 'image'
  const base = target.slice(Math.max(target.lastIndexOf('/'), target.lastIndexOf('\\')) + 1)
  const dot = base.lastIndexOf('.')
  const extension = dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
  if (extension === '') return 'note'
  if (extension === 'md' || extension === 'markdown' || extension === 'mdown') return 'note'
  if (/^(?:png|jpe?g|gif|webp|svg|bmp|avif|ico)$/.test(extension)) return 'image'
  return 'other'
}

/**
 * Vault path to open in the main area for one preview target. Note links may
 * omit `.md`, so the resolved note path adds it; everything else opens as-is.
 * @param target - the preview target.
 * @returns the path the workspace should open.
 */
export function purPreviewOpenPath(target: string): string {
  if (purPreviewKind(target) === 'note' && !/\.(?:md|markdown|mdown)$/i.test(target)) return `${target}.md`
  return target
}

/** Max characters kept from one field when building a search haystack. */
function fieldText(value: string | undefined): string {
  return (value ?? '').slice(0, PUR_RAIL_SEARCH_LIMIT)
}

/** Lowercased, capped haystack from the element's searchable fields. */
function searchable(parts: readonly (string | undefined)[]): string {
  return parts
    .map(part => fieldText(part))
    .filter(part => part !== '')
    .join('\n')
    .toLowerCase()
}

/** Collapse whitespace into one line. */
function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** Cap one display string. */
function cap(value: string, limit: number): string {
  return value.length > limit ? value.slice(0, limit) : value
}

/** First non-empty line of a text body, trimmed. */
function firstLine(value: string): string {
  for (const line of value.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed !== '') return trimmed
  }
  return ''
}

/** File name of a vault path or URL; empty for data URLs and bare names. */
function fileNameOf(source: string): string {
  if (source === '' || /^data:/i.test(source)) return ''
  const clean = source.split(/[?#]/)[0] ?? ''
  const base = clean.slice(Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\')) + 1)
  if (base === '') return ''
  try {
    return decodeURIComponent(base)
  } catch {
    // A malformed percent escape keeps the raw file name instead of failing.
    return base
  }
}

/** File name of an image card's own source; asset refs and inline pictures have none. */
function imageFilename(element: PurImageElement): string {
  const original = element.original
  if (original === '' || original.startsWith('pur-asset:') || /^data:/i.test(original)) return ''
  const name = fileNameOf(original) || original
  // Content-addressed canvas attachments carry an 8-hex-digit prefix; show the
  // source name while the raw path stays in `imageSource`.
  return original.startsWith('附件/') ? name.replace(/^[0-9a-f]{8}-/, '') : name
}

/** Display label for an image card: file name, asset id, or empty for inline-only cards. */
function imageLabel(element: PurImageElement): string {
  const title = collapse(element.title ?? '')
  if (title !== '') return cap(title, PUR_RAIL_LABEL_LIMIT)
  if (element.original.startsWith('pur-asset:')) return element.original.slice('pur-asset:'.length)
  return cap(imageFilename(element), PUR_RAIL_LABEL_LIMIT)
}

/** Display label for a text or code card: explicit title, else its first line. */
function titleOrFirstLine(title: string | undefined, content: string): string {
  return cap(collapse(title ?? '') || collapse(firstLine(content)), PUR_RAIL_LABEL_LIMIT)
}

/** Display label for a note-link card: note name or URL, else its cached text. */
function noteLinkLabel(element: PurNoteLinkElement): string {
  if (/^https?:/i.test(element.link)) return element.link
  const name = fileNameOf(element.link).replace(/\.(?:md|markdown|mdown)$/i, '')
  return cap(collapse(name) || collapse(firstLine(element.content)), PUR_RAIL_LABEL_LIMIT)
}

/** Label and body excerpt shared by the outline and the inspector. */
function describeElement(element: PurElement): { readonly label: string; readonly summary: string } {
  switch (element.type) {
    case 'image':
      return { label: imageLabel(element), summary: '' }
    case 'text':
      return { label: titleOrFirstLine(element.title, element.content), summary: cap(element.content.trim(), PUR_RAIL_SUMMARY_LIMIT) }
    case 'note-link':
      return { label: noteLinkLabel(element), summary: cap(element.content.trim(), PUR_RAIL_SUMMARY_LIMIT) }
    case 'code-node':
      return { label: titleOrFirstLine(element.title, element.content), summary: cap(element.content.trim(), PUR_RAIL_SUMMARY_LIMIT) }
    case 'group':
      return { label: cap(collapse(element.content ?? ''), PUR_RAIL_LABEL_LIMIT), summary: '' }
    case 'line':
      return { label: cap(collapse(element.content ?? ''), PUR_RAIL_LABEL_LIMIT), summary: '' }
  }
}

/** Search haystack for one element; lines are not indexed because they stay out of the outline. */
function elementSearchText(element: PurElement): string {
  switch (element.type) {
    case 'image':
      return searchable([imageLabel(element), imageFilename(element), element.original, element.link, element.thumb])
    case 'text':
      return searchable([element.title, element.content])
    case 'note-link':
      return searchable([element.link, element.content])
    case 'code-node':
      return searchable([element.title, element.content])
    case 'group':
      return searchable([element.content])
    case 'line':
      return searchable([element.content])
  }
}

/** Count image cards inside one group subtree. */
function countImages(nodes: readonly PurElement[]): number {
  let total = 0
  for (const element of nodes) {
    if (element.type === 'image') total += 1
    else if (element.type === 'group') total += countImages(element.children)
  }
  return total
}

/** Mutable row used while accumulating group image counts. */
interface MutableOutlineRow {
  readonly id: string
  readonly parentId: string | null
  readonly depth: number
  readonly kind: PurInspectionKind
  readonly label: string
  readonly summary: string
  imageCount: number
  readonly childCount: number
  readonly searchText: string
}

/**
 * Derive the outline, image list and totals for one element tree.
 * @param elements - top-level canvas elements.
 * @returns the analysis the rail renders.
 */
export function analyzePurElements(elements: readonly PurElement[]): PurElementAnalysis {
  const outline: MutableOutlineRow[] = []
  const images: PurInspectionImage[] = []
  const counts = { elements: 0, images: 0, groups: 0, links: 0, texts: 0, codeNodes: 0, lines: 0 }

  const visit = (
    nodes: readonly PurElement[],
    depth: number,
    parentId: string | null,
    groupLabels: readonly string[],
    groupRows: readonly number[],
  ): void => {
    for (const element of nodes) {
      counts.elements += 1
      if (element.type === 'line') {
        counts.lines += 1
        continue
      }
      if (element.type === 'group') {
        counts.groups += 1
        outline.push({
          id: element.id,
          parentId,
          depth,
          kind: 'group',
          label: cap(collapse(element.content ?? ''), PUR_RAIL_LABEL_LIMIT),
          summary: '',
          imageCount: 0,
          childCount: element.children.length,
          searchText: elementSearchText(element),
        })
        const rowIndex = outline.length - 1
        visit(
          element.children,
          depth + 1,
          element.id,
          [...groupLabels, collapse(element.content ?? '')],
          [...groupRows, rowIndex],
        )
        continue
      }
      if (element.type === 'image') counts.images += 1
      else if (element.type === 'note-link') counts.links += 1
      else if (element.type === 'text') counts.texts += 1
      else if (element.type === 'code-node') counts.codeNodes += 1

      const described = describeElement(element)
      outline.push({
        id: element.id,
        parentId,
        depth,
        kind: element.type,
        label: described.label,
        summary: described.summary,
        imageCount: 0,
        childCount: 0,
        searchText: elementSearchText(element),
      })

      if (element.type !== 'image') continue
      for (const rowIndex of groupRows) {
        const row = outline[rowIndex]
        if (row !== undefined) row.imageCount += 1
      }
      const nearestGroup = groupLabels[groupLabels.length - 1]
      const filename = imageFilename(element)
      const label = imageLabel(element)
      images.push({
        id: element.id,
        parentId,
        ...(nearestGroup === undefined ? {} : { groupLabel: nearestGroup }),
        label,
        filename,
        thumb: element.thumb ?? '',
        original: element.original,
        dataURL: element.dataURL ?? '',
        link: element.link ?? '',
        w: element.w,
        h: element.h,
        locked: element.locked === true,
        searchText: searchable([label, filename, element.original, element.link, element.thumb, nearestGroup]),
      })
    }
  }

  visit(elements, 0, null, [], [])
  return { outline, images, counts }
}

/** Inspector facts for one element. */
function selectionOf(element: PurElement, groupIds: readonly string[], groupLabels: readonly string[]): PurInspectionSelection {
  const described = describeElement(element)
  const base = {
    id: element.id,
    kind: element.type,
    label: described.label,
    summary: described.summary,
    x: element.x ?? 0,
    y: element.y ?? 0,
    w: element.w ?? 0,
    h: element.h ?? 0,
    locked: element.locked === true,
    groupIds,
    groupLabels,
  }
  switch (element.type) {
    case 'image': {
      const filename = imageFilename(element)
      const link = element.link ?? ''
      const original = element.original
      const inline = element.dataURL !== undefined && element.dataURL !== ''
      const openRight = link !== '' ? link : original
      return {
        ...base,
        ...(filename === '' ? {} : { filename }),
        ...(original === '' ? {} : { imageSource: original }),
        ...(inline ? { imageInline: true } : {}),
        ...(original === '' && inline && element.dataURL !== undefined ? { imageDataURL: element.dataURL } : {}),
        ...(link === '' ? {} : { link }),
        ...(openRight === '' ? {} : { openRight }),
      }
    }
    case 'note-link': {
      const link = element.link
      return { ...base, ...(link === '' ? {} : { link, openRight: link }) }
    }
    case 'group': {
      const link = element.link ?? ''
      return {
        ...base,
        childCount: element.children.length,
        imageCount: countImages(element.children),
        ...(link === '' ? {} : { link, openRight: link }),
      }
    }
    default:
      return base
  }
}

/**
 * Build inspector facts for the selected ids, preserving the set's order.
 * @param elements - top-level canvas elements.
 * @param selectedIds - selected element ids in display order.
 * @returns one entry per selected element still present in the tree.
 */
export function buildPurSelection(elements: readonly PurElement[], selectedIds: readonly string[]): readonly PurInspectionSelection[] {
  if (selectedIds.length === 0) return []
  const wanted = new Set(selectedIds)
  const found = new Map<string, PurInspectionSelection>()
  const visit = (nodes: readonly PurElement[], groupIds: readonly string[], groupLabels: readonly string[]): void => {
    for (const element of nodes) {
      if (wanted.has(element.id)) found.set(element.id, selectionOf(element, groupIds, groupLabels))
      if (element.type === 'group') {
        visit(element.children, [...groupIds, element.id], [...groupLabels, collapse(element.content ?? '')])
      }
    }
  }
  visit(elements, [], [])
  const selection: PurInspectionSelection[] = []
  for (const id of selectedIds) {
    const entry = found.get(id)
    if (entry !== undefined) selection.push(entry)
  }
  return selection
}

/** Canvas zoom as a rounded percentage. */
function zoomPercent(view: PurViewState): number {
  return Math.round(view.scale * 100)
}

/**
 * Build a complete snapshot without touching the shared store.
 * @param input - canvas path, elements, viewport and selection.
 * @param meta - revision and timestamp to carry; both default to 0.
 * @returns the derived snapshot.
 */
export function buildPurInspection(input: PurInspectionInput, meta: PurInspectionMeta = {}): PurInspectionSnapshot {
  const selectedIds = [...input.selectedIds]
  const analysis = analyzePurElements(input.elements)
  return {
    path: input.path,
    revision: meta.revision ?? 0,
    updatedAt: meta.updatedAt ?? 0,
    zoom: zoomPercent(input.view),
    selectedIds,
    selection: buildPurSelection(input.elements, selectedIds),
    outline: analysis.outline,
    images: analysis.images,
    counts: analysis.counts,
  }
}

/** Cheap change-detection fingerprints for one controller state. */
interface PurFingerprint {
  readonly structure: string
  readonly selection: string
}

/** Append one length-prefixed field so adjacent values can never collide. */
function pushField(parts: string[], value: string | number | undefined): void {
  const text = value === undefined ? '' : String(value)
  parts.push(`${text.length}:${text}`)
}

/**
 * Fingerprint the structure (what the outline and image list render) and the
 * selected geometry (what the inspector renders) in one tree walk. Viewport pan
 * and unselected geometry are deliberately absent so they never republish.
 */
function fingerprintPurState(elements: readonly PurElement[], selectedIds: readonly string[]): PurFingerprint {
  const selected = new Set(selectedIds)
  const structure: string[] = []
  const geometry = new Map<string, string>()
  const visit = (nodes: readonly PurElement[]): void => {
    for (const element of nodes) {
      pushField(structure, element.id)
      pushField(structure, element.type)
      switch (element.type) {
        case 'image':
          pushField(structure, element.title)
          pushField(structure, element.original)
          pushField(structure, element.thumb)
          pushField(structure, element.link)
          pushField(structure, element.dataURL?.length ?? 0)
          break
        case 'text':
          pushField(structure, element.title)
          pushField(structure, element.content)
          break
        case 'note-link':
          pushField(structure, element.link)
          pushField(structure, element.content)
          break
        case 'code-node':
          pushField(structure, element.title)
          pushField(structure, element.content)
          break
        case 'group':
          pushField(structure, element.content)
          pushField(structure, element.link)
          break
        case 'line':
          pushField(structure, element.content)
          pushField(structure, element.from)
          pushField(structure, element.to)
          break
      }
      if (selected.has(element.id)) {
        geometry.set(element.id, [
          element.x ?? 0,
          element.y ?? 0,
          element.w ?? 0,
          element.h ?? 0,
          element.locked === true ? 1 : 0,
        ].join(','))
      }
      if (element.type === 'group') visit(element.children)
    }
  }
  visit(elements)
  const selectedPart = selectedIds.map(id => `${id}=${geometry.get(id) ?? ''}`)
  return {
    structure: structure.join('|'),
    selection: `${selectedIds.join('\u0000')}\u0001${selectedPart.join('\u0001')}`,
  }
}

/** Entry kept per document path in the store. */
interface InspectionEntry {
  readonly snapshot: PurInspectionSnapshot
  readonly structure: string
  readonly selectionKey: string
}

/**
 * Shared snapshot and command store. One instance lives on `globalThis` so the
 * main bundle and the lazy canvas chunk observe the same state; tests construct
 * isolated instances.
 */
export class PurInspectionStore {
  private readonly entries = new Map<string, InspectionEntry>()
  private readonly hosts = new Map<string, PurInspectionHost>()
  private readonly listeners = new Set<() => void>()
  private revision = 0

  /**
   * Publish the controller's current state for one document.
   * @param path - vault path of the canvas document.
   * @param source - live elements, viewport and selection.
   * @returns the current snapshot; the previous object when nothing changed.
   */
  publish(path: string, source: PurInspectionSource): PurInspectionSnapshot {
    const selectedIds = [...source.selectedIds]
    const fingerprint = fingerprintPurState(source.elements, selectedIds)
    const zoom = zoomPercent(source.view)
    const previous = this.entries.get(path)
    if (previous !== undefined && previous.snapshot.path === path && previous.structure === fingerprint.structure) {
      const selectionChanged = previous.selectionKey !== fingerprint.selection
      const zoomChanged = previous.snapshot.zoom !== zoom
      if (!selectionChanged && !zoomChanged) return previous.snapshot
      const snapshot: PurInspectionSnapshot = {
        ...previous.snapshot,
        revision: ++this.revision,
        updatedAt: Date.now(),
        zoom,
        ...(selectionChanged
          ? { selectedIds, selection: buildPurSelection(source.elements, selectedIds) }
          : {}),
      }
      this.entries.set(path, { snapshot, structure: fingerprint.structure, selectionKey: fingerprint.selection })
      this.notify()
      return snapshot
    }
    const snapshot = buildPurInspection(
      { path, elements: source.elements, view: source.view, selectedIds },
      { revision: ++this.revision, updatedAt: Date.now() },
    )
    this.entries.set(path, { snapshot, structure: fingerprint.structure, selectionKey: fingerprint.selection })
    this.notify()
    return snapshot
  }

  /**
   * Drop one document's snapshot and notify subscribers.
   * @param path - vault path of the canvas document.
   */
  clear(path: string): void {
    if (this.entries.delete(path)) this.notify()
  }

  /**
   * Subscribe to snapshot changes across every document.
   * @param listener - called after a snapshot is published or cleared.
   * @returns the unsubscribe function.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * The latest snapshot for one document; stable until the next change.
   * @param path - vault path of the canvas document.
   * @returns the snapshot, or undefined before the first publish.
   */
  getSnapshot(path: string): PurInspectionSnapshot | undefined {
    return this.entries.get(path)?.snapshot
  }

  /**
   * Register the pane's focus command for one document.
   * @param path - vault path of the canvas document.
   * @param host - commands the rail sends to the pane.
   * @returns the disposer removing this registration; true when it removed the
   *   registered host, false when a newer pane had already replaced it.
   */
  setHost(path: string, host: PurInspectionHost): () => boolean {
    this.hosts.set(path, host)
    return () => {
      if (this.hosts.get(path) !== host) return false
      this.hosts.delete(path)
      return true
    }
  }

  /**
   * Ask the owning pane to select and center one element.
   * @param path - vault path of the canvas document.
   * @param elementId - element to focus.
   * @returns false when no pane currently registered a host for the path.
   */
  focus(path: string, elementId: string): boolean {
    const host = this.hosts.get(path)
    if (host === undefined) return false
    host.focusElement(elementId)
    return true
  }

  /**
   * Ask the owning pane to rename one image card.
   * @param path - vault path of the canvas document.
   * @param elementId - image element to rename.
   * @param title - new display name; empty restores the default name.
   * @returns false when no pane currently registered a host for the path.
   */
  rename(path: string, elementId: string, title: string): boolean {
    const host = this.hosts.get(path)
    if (host === undefined) return false
    host.renameElement(elementId, title)
    return true
  }

  /** Drop every snapshot, host registration and listener. */
  reset(): void {
    this.entries.clear()
    this.hosts.clear()
    this.listeners.clear()
    this.revision = 0
  }

  /** Notify a copy of the listener set so a listener may unsubscribe safely. */
  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

/** Global property holding the one store both bundles resolve, namespaced to this plugin. */
const STORE_KEY = '__dshObsidianPurInspection__'

interface PurInspectionGlobal {
  __dshObsidianPurInspection__?: PurInspectionStore
}

/**
 * The store shared by the main bundle and the lazy canvas chunk.
 * @returns the singleton store for this window.
 */
export function getPurInspectionStore(): PurInspectionStore {
  const holder = globalThis as typeof globalThis & PurInspectionGlobal
  const existing = holder[STORE_KEY]
  if (existing !== undefined) return existing
  const created = new PurInspectionStore()
  holder[STORE_KEY] = created
  return created
}

/**
 * Publish the controller's current state for one document.
 * @param path - vault path of the canvas document.
 * @param source - live elements, viewport and selection.
 * @returns the current snapshot; the previous object when nothing changed.
 */
export function publishPurInspection(path: string, source: PurInspectionSource): PurInspectionSnapshot {
  return getPurInspectionStore().publish(path, source)
}

/**
 * Drop one document's snapshot and notify subscribers.
 * @param path - vault path of the canvas document.
 */
export function clearPurInspection(path: string): void {
  getPurInspectionStore().clear(path)
}

/**
 * Subscribe to snapshot changes across every document.
 * @param listener - called after a snapshot is published or cleared.
 * @returns the unsubscribe function.
 */
export function subscribePurInspection(listener: () => void): () => void {
  return getPurInspectionStore().subscribe(listener)
}

/**
 * The latest snapshot for one document; stable until the next change.
 * @param path - vault path of the canvas document.
 * @returns the snapshot, or undefined before the first publish.
 */
export function getPurInspectionSnapshot(path: string): PurInspectionSnapshot | undefined {
  return getPurInspectionStore().getSnapshot(path)
}

/**
 * Register the pane's focus command for one document.
 * @param path - vault path of the canvas document.
 * @param host - commands the rail sends to the pane.
 * @returns the disposer removing this registration; true when it removed the
 *   registered host, false when a newer pane had already replaced it.
 */
export function setPurInspectionHost(path: string, host: PurInspectionHost): () => boolean {
  return getPurInspectionStore().setHost(path, host)
}

/**
 * Ask the owning pane to select and center one element.
 * @param path - vault path of the canvas document.
 * @param elementId - element to focus.
 * @returns false when no pane currently registered a host for the path.
 */
export function focusPurElement(path: string, elementId: string): boolean {
  return getPurInspectionStore().focus(path, elementId)
}

/**
 * Ask the owning pane to rename one image card.
 * @param path - vault path of the canvas document.
 * @param elementId - image element to rename.
 * @param title - new display name; empty restores the default name.
 * @returns false when no pane currently registered a host for the path.
 */
export function renamePurElement(path: string, elementId: string, title: string): boolean {
  return getPurInspectionStore().rename(path, elementId, title)
}

/** Drop every snapshot, host registration and listener. */
export function resetPurInspectionStore(): void {
  getPurInspectionStore().reset()
}

/** Options for outline and image filtering. */
export interface PurOutlineFilterOptions {
  /** Localized kind names matched alongside labels, text and file names. */
  readonly kindLabels?: Partial<Record<PurInspectionKind, string>>
}

/**
 * Keep rows matching a case-insensitive substring query plus their ancestors,
 * so a matching card inside a group never hides the group it lives in.
 * @param outline - full outline in document pre-order.
 * @param query - raw user query; trimmed and lowercased here.
 * @param options - localized kind names to match as well.
 * @returns matching rows in document order.
 */
export function filterPurOutline(
  outline: readonly PurOutlineRow[],
  query: string,
  options: PurOutlineFilterOptions = {},
): readonly PurOutlineRow[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return outline
  const byId = new Map(outline.map(row => [row.id, row] as const))
  const keep = new Set<string>()
  const keepWithAncestors = (row: PurOutlineRow): void => {
    let current: PurOutlineRow | undefined = row
    while (current !== undefined && !keep.has(current.id)) {
      keep.add(current.id)
      current = current.parentId === null ? undefined : byId.get(current.parentId)
    }
  }
  for (const row of outline) {
    const kindLabel = (options.kindLabels?.[row.kind] ?? '').toLowerCase()
    if (row.searchText.includes(needle) || (kindLabel !== '' && kindLabel.includes(needle))) keepWithAncestors(row)
  }
  return outline.filter(row => keep.has(row.id))
}

/**
 * Rows the outline renders: filtered matches while searching (collapsed groups
 * expand so matches stay visible), otherwise document order with collapsed
 * groups' descendants removed.
 * @param outline - full outline in document pre-order.
 * @param collapsed - ids of groups the user folded.
 * @param query - raw search query.
 * @param options - localized kind names to match as well.
 * @returns the rows to render, in order.
 */
export function visiblePurOutline(
  outline: readonly PurOutlineRow[],
  collapsed: ReadonlySet<string>,
  query = '',
  options: PurOutlineFilterOptions = {},
): readonly PurOutlineRow[] {
  const filtered = filterPurOutline(outline, query, options)
  if (query.trim() !== '') return filtered
  const hidden = new Set<string>()
  const rows: PurOutlineRow[] = []
  for (const row of filtered) {
    if (row.parentId !== null && hidden.has(row.parentId)) {
      hidden.add(row.id)
      continue
    }
    rows.push(row)
    if (row.kind === 'group' && collapsed.has(row.id)) hidden.add(row.id)
  }
  return rows
}

/**
 * Keep images matching a case-insensitive substring query.
 * @param images - every image card on the canvas.
 * @param query - raw user query; trimmed and lowercased here.
 * @param options - localized kind names to match as well.
 * @returns matching images in document order.
 */
export function filterPurImages(
  images: readonly PurInspectionImage[],
  query: string,
  options: PurOutlineFilterOptions = {},
): readonly PurInspectionImage[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return images
  const kindLabel = (options.kindLabels?.image ?? '').toLowerCase()
  return images.filter((image) => {
    if (image.searchText.includes(needle)) return true
    return kindLabel !== '' && kindLabel.includes(needle)
  })
}

/** Localized field names for the inspector's copy-info action. */
export interface PurSelectionInfoCopy {
  readonly type: string
  readonly title: string
  readonly summary: string
  readonly size: string
  readonly position: string
  readonly group: string
  readonly file: string
  readonly source: string
  readonly link: string
  readonly inlineImage: string
  readonly topLevel: string
  readonly unnamedGroup: string
}

/**
 * Display text for the group chain of one selected element.
 * @param selection - inspector facts for one element.
 * @param labels - localized top-level and unnamed-group words.
 * @returns the chain joined with ` / `, or the top-level word.
 */
export function purSelectionGroupLabel(
  selection: PurInspectionSelection,
  labels: Pick<PurSelectionInfoCopy, 'topLevel' | 'unnamedGroup'>,
): string {
  if (selection.groupIds.length === 0) return labels.topLevel
  return selection.groupLabels.map(label => (label === '' ? labels.unnamedGroup : label)).join(' / ')
}

/**
 * Build the clipboard text for one selected element.
 * @param selection - inspector facts for one element.
 * @param kindLabel - localized element kind.
 * @param labels - localized field names.
 * @returns one field per line, in a stable order.
 */
export function formatPurSelectionInfo(
  selection: PurInspectionSelection,
  kindLabel: string,
  labels: PurSelectionInfoCopy,
): string {
  const lines: string[] = [`${labels.type}: ${kindLabel}`]
  const title = selection.label !== '' ? selection.label : collapse(firstLine(selection.summary))
  if (title !== '') lines.push(`${labels.title}: ${title}`)
  if (selection.summary !== '' && selection.summary !== title) lines.push(`${labels.summary}: ${selection.summary}`)
  if (selection.kind !== 'line') lines.push(`${labels.size}: ${selection.w} × ${selection.h}`)
  lines.push(`${labels.position}: ${selection.x}, ${selection.y}`)
  lines.push(`${labels.group}: ${purSelectionGroupLabel(selection, labels)}`)
  if (selection.filename !== undefined && selection.filename !== '') lines.push(`${labels.file}: ${selection.filename}`)
  if (selection.imageSource !== undefined && selection.imageSource !== '') lines.push(`${labels.source}: ${selection.imageSource}`)
  else if (selection.imageInline === true) lines.push(`${labels.source}: ${labels.inlineImage}`)
  if (selection.link !== undefined && selection.link !== '') lines.push(`${labels.link}: ${selection.link}`)
  return lines.join('\n')
}
