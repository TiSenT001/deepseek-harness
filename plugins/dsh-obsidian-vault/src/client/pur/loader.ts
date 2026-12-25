/**
 * Vault I/O for the React Pur pane: `.PurStudio` load/save, note hydration,
 * the markdown note list the picker searches, decoded-image caching, and the
 * `收件箱/` export writes.
 * @module dsh-obsidian-vault/client/pur/loader
 */
import { assetUrl, bridgeExists, bridgeInfo, bridgeReadText, bridgeReadTextVersion, bridgeWriteBinary, bridgeWriteText, createFolder, fetchNote, fetchTree, purAssetUrl } from '../api.ts'
import { fetchPurRemoteImage } from '../api-vault.ts'
import { elementBounds, elementsToJsonCanvas, jsonCanvasToElements, parseStudioDocument, serializeStudioDocument, splitBucketedKey } from '../../pur-kernel/index.ts'
import type { PurElement, PurGroupElement, PurImageLookup, PurStudioDocument, PurViewState } from '../../pur-kernel/index.ts'
import { DocumentCache } from './doc-cache.ts'
import type { TreeNodeDto } from '../../protocol.ts'

/** Folder every export lands in, mirroring the Obsidian adapter. */

/** Parsed documents, validated by size and modification time. */
const studioDocuments = new DocumentCache<PurStudioDocument>()
export const PUR_EXPORT_DIR = '收件箱'

/** A note as the pane needs it: path, display title and full text. */
export interface PurNoteSummary {
  /** Vault-relative path. */
  readonly path: string
  /** Display title. */
  readonly title: string
  /** Full markdown text. */
  readonly content: string
}

/** Modification time each canvas had when this pane loaded or last saved it. */
const studioVersions = new Map<string, number>()

/** Canvas paths whose last load found no backing file. */
const missingStudioDocuments = new Set<string>()

/**
 * Whether the last load of a canvas found no backing file and no successful
 * save has happened since. Autosave must not recreate such a canvas without
 * an explicit edit.
 * @param path - vault-relative document path.
 * @returns true when the backing file is known to be absent.
 */
export function isStudioDocumentMissing(path: string): boolean {
  return missingStudioDocuments.has(path)
}

/** A native Obsidian canvas, edited through the same Pur engine. */
function isJsonCanvas(path: string): boolean {
  return /\.canvas$/i.test(path)
}

/**
 * Foreign JSON Canvas files carry group membership only through geometry.
 * Cards join the deepest group, then inner groups join the smallest enclosing
 * group, so collapsing an outer group hides the whole subtree.
 * @param elements - top-level imported elements, mutated in place.
 */
function absorbCanvasGroups(elements: PurElement[]): void {
  const groups = elements.filter((element): element is PurGroupElement => element.type === 'group')
  if (groups.length === 0) return
  const area = (group: PurGroupElement): number => Math.abs(group.w * group.h)
  const contains = (group: PurGroupElement, x: number, y: number): boolean =>
    x >= group.x && x <= group.x + group.w && y >= group.y && y <= group.y + group.h
  const byArea = [...groups].sort((left, right) => area(left) - area(right))
  const removed = new Set<PurElement>()
  for (const element of [...elements]) {
    if (element.type === 'group' || element.type === 'line') continue
    const centreX = element.x + (element.w ?? 0) / 2
    const centreY = element.y + (element.h ?? 0) / 2
    const parent = byArea.find(group => contains(group, centreX, centreY))
    if (parent === undefined) continue
    element.x -= parent.x
    element.y -= parent.y
    parent.children.push(element)
    removed.add(element)
  }
  const nested = new Set<PurGroupElement>()
  for (const group of byArea) {
    const centreX = group.x + group.w / 2
    const centreY = group.y + group.h / 2
    const parent = byArea.find(candidate =>
      candidate !== group
      && !nested.has(candidate)
      && !nested.has(group)
      && area(candidate) > area(group)
      && contains(candidate, centreX, centreY))
    if (parent === undefined) continue
    group.x -= parent.x
    group.y -= parent.y
    parent.children.push(group)
    nested.add(group)
  }
  if (removed.size > 0 || nested.size > 0) {
    elements.splice(0, elements.length, ...elements.filter(element => !removed.has(element) && !nested.has(element as PurGroupElement)))
  }
}

/**
 * A viewport that centres imported canvas content; the pane can still refit.
 * @param document - imported canvas document.
 * @returns the initial view state.
 */
function canvasViewState(document: PurStudioDocument): PurViewState {
  const bounds = elementBounds(document.elements)
  if (bounds === undefined) return document.viewState
  const width = Math.max(1, bounds.maxX - bounds.minX)
  const height = Math.max(1, bounds.maxY - bounds.minY)
  const scale = Math.min(1, 1000 / width, 680 / height)
  return {
    scale,
    offsetX: 600 - ((bounds.minX + bounds.maxX) / 2) * scale,
    offsetY: 420 - ((bounds.minY + bounds.maxY) / 2) * scale,
  }
}

/**
 * Read a JSON Canvas body into Pur elements.
 * @param text - raw `.canvas` JSON.
 * @returns the document, or undefined when the body is malformed.
 */
export function readJsonCanvasDocument(text: string): PurStudioDocument | undefined {
  try {
    const elements = jsonCanvasToElements(JSON.parse(text))
    absorbCanvasGroups(elements)
    const document: PurStudioDocument = { elements, viewState: { offsetX: 0, offsetY: 0, scale: 1 } }
    return { ...document, viewState: canvasViewState(document) }
  } catch {
    return undefined
  }
}


/**
 * Read a `.PurStudio` or native `.canvas` document; an empty or unparsable file
 * loads as an empty canvas rather than failing the view. A document that has
 * not changed since it was last parsed comes from the cache, so reopening a tab
 * is instant.
 * @param path - vault-relative document path.
 * @returns the parsed document, or an empty one.
 */
export async function loadStudioDocument(path: string): Promise<PurStudioDocument> {
  // A held document is only worth a freshness probe; a new one goes straight to the
  // read, so opening a canvas does not pay for an extra round trip.
  const known = studioDocuments.mtimeOf(path)
  if (known !== undefined) {
    const info = await bridgeInfo(path).catch(() => undefined)
    if (info !== undefined) {
      const cached = studioDocuments.get(path, info)
      if (cached !== undefined) {
        studioVersions.set(path, info.mtime)
        missingStudioDocuments.delete(path)
        return cached
      }
    }
  }
  const empty: PurStudioDocument = { elements: [], viewState: { offsetX: 0, offsetY: 0, scale: 1 } }
  let read: Awaited<ReturnType<typeof bridgeReadTextVersion>>
  try {
    read = await bridgeReadTextVersion(path)
  } catch {
    // A restored tab can point at a canvas that was deleted or not yet saved;
    // show an empty document instead of leaving an unhandled rejection.
    missingStudioDocuments.add(path)
    return empty
  }
  missingStudioDocuments.delete(path)
  const mtime = read.mtime
  if (mtime !== undefined) studioVersions.set(path, mtime)
  const text = read.content
  let document = empty
  if (text.trim() !== '') {
    if (isJsonCanvas(path)) {
      document = readJsonCanvasDocument(text) ?? empty
    } else {
      try {
        document = parseStudioDocument(text)
      } catch {
        document = empty
      }
    }
  }
  // Only a document with a known version can be revalidated later.
  if (mtime !== undefined) studioDocuments.set(path, { size: 0, mtime }, document)
  return document
}

/** Version one successful write left on disk. */
export interface PurStudioSaveStamp {
  /** Modification time the host reported for the written file, when available. */
  readonly mtime?: number
}

/**
 * Persist a `.PurStudio` document, refusing to overwrite a version someone else
 * wrote after this pane loaded it.
 * @param path - vault-relative document path.
 * @param document - elements and viewport.
 * @param force - write even when the file moved since the load.
 * @throws VaultWriteConflict when the file changed and `force` is off.
 * @returns the version the write produced, when the host reports one.
 */
export async function saveStudioDocument(path: string, document: PurStudioDocument, force = false): Promise<PurStudioSaveStamp> {
  const expected = force ? undefined : studioVersions.get(path)
  const content = isJsonCanvas(path)
    ? JSON.stringify(elementsToJsonCanvas(document.elements), null, 2)
    : serializeStudioDocument(document)
  const written = await bridgeWriteText(path, content, expected)
  missingStudioDocuments.delete(path)
  // The pane now knows exactly what the file holds, so the cache is refreshed with
  // the version this write produced instead of being dropped: switching tabs would
  // otherwise re-read and re-parse the whole document on every return. The stamp is
  // read back rather than taken from the write response, because two saves can
  // resolve out of order and the later answer is not always the later version; the
  // write response's own stamp is the fallback when the follow-up probe fails.
  const stamp = await bridgeInfo(path).catch(() => undefined)
  const mtime = stamp?.mtime ?? written.mtime
  if (mtime === undefined) studioDocuments.delete(path)
  else studioDocuments.set(path, stamp ?? { size: 0, mtime }, document)
  if (mtime !== undefined) studioVersions.set(path, mtime)
  return mtime === undefined ? {} : { mtime }
}

/**
 * Remember a remote window's unsaved element tree in the parsed-document cache,
 * so switching tabs or remounting this pane starts from the synced state. The
 * file on disk did not change, so the version this client writes against stays
 * the one it loaded or wrote; a missing document has no version to key a cache
 * entry by and keeps its missing marker until a write actually creates it.
 * @param path - vault-relative document path.
 * @param elements - the remote element tree.
 * @param viewState - viewport to pair with the cached elements.
 */
export function cacheRemoteStudioDocument(path: string, elements: PurElement[], viewState: PurViewState): void {
  const mtime = studioVersions.get(path)
  if (mtime === undefined) return
  studioDocuments.set(path, { size: 0, mtime }, { elements, viewState })
}

/**
 * Record that another window wrote this document: adopt the version its write
 * produced, refresh the parsed cache with the written elements, and clear the
 * missing-file marker so this window may save normally. A late report from an
 * older write never moves the known version backwards. A write whose version
 * the host could not report drops the cached parse, because its stamp can no
 * longer be proven to match the file.
 * @param path - vault-relative document path.
 * @param elements - the elements the other window persisted.
 * @param mtime - modification time the writer reported, absent when unavailable.
 * @param viewState - viewport to pair with the cached elements.
 */
export function applyRemoteStudioSave(path: string, elements: PurElement[], mtime: number | undefined, viewState: PurViewState): void {
  missingStudioDocuments.delete(path)
  if (mtime === undefined) {
    studioDocuments.delete(path)
    return
  }
  const known = studioVersions.get(path)
  if (known !== undefined && mtime < known) return
  studioVersions.set(path, mtime)
  studioDocuments.set(path, { size: 0, mtime }, { elements, viewState })
}

/** Fetched note texts, so pipeline code generation can resolve linked code. */
const noteTexts = new Map<string, string>()

/**
 * Read one note, caching its text for the pipeline's linked-code lookup.
 * @param path - vault-relative note path.
 * @returns the note, or null when it cannot be read.
 */
export async function fetchNoteSummary(path: string): Promise<PurNoteSummary | null> {
  try {
    const note = await fetchNote(path)
    noteTexts.set(note.path, note.content)
    return { path: note.path, title: note.title, content: note.content }
  } catch {
    return null
  }
}

/**
 * The cached raw text of a hydrated note.
 * @param path - vault-relative note path.
 * @returns the text, or undefined when the note was never fetched.
 */
export function cachedNoteText(path: string): string | undefined {
  return noteTexts.get(path)
}

/**
 * Resolve a link target (a basename, a `[[wikilink]]` body, or a path without
 * extension) to a note.
 * @param link - the raw link text.
 * @returns the note, or null when no markdown file matches.
 */
export async function resolveNoteLink(link: string): Promise<PurNoteSummary | null> {
  const wanted = link.replace(/\.md$/i, '')
  const direct = await fetchNoteSummary(`${wanted}.md`)
  if (direct !== null) return direct
  const notes = await listMarkdownNotes()
  const match = notes.find((path) => path.replace(/\.md$/i, '').split('/').pop() === wanted.split('/').pop())
  return match === undefined ? null : fetchNoteSummary(match)
}

/**
 * List every markdown path in the vault, flattening the explorer tree.
 * @returns vault-relative `.md` paths.
 */
export async function listMarkdownNotes(): Promise<readonly string[]> {
  const out: string[] = []
  const walk = (nodes: readonly TreeNodeDto[]): void => {
    for (const node of nodes) {
      if (node.kind === 'file' && node.path.toLowerCase().endsWith('.md')) out.push(node.path)
      if (node.children !== undefined) walk(node.children)
    }
  }
  walk(await fetchTree())
  return out
}

/** Estimated decoded size of one bitmap: four bytes per pixel, a megabyte when unknown. */
function decodedBytes(value: CanvasImageSource): number {
  const width = (value as { naturalWidth?: number }).naturalWidth ?? (value as { width?: number }).width ?? 0
  const height = (value as { naturalHeight?: number }).naturalHeight ?? (value as { height?: number }).height ?? 0
  return width > 0 && height > 0 ? width * height * 4 : 1024 * 1024
}

/**
 * Decoded images keyed by `dataURL || original`, bounded by a byte budget and
 * evicted least-recently-used: a canvas may reference thousands of pictures, and
 * every decoded bitmap holds its pixels for as long as it stays cached.
 */
class PurImageMap extends Map<string, CanvasImageSource> implements PurImageLookup {
  /** Keys the browser could not decode; the renderer draws a placeholder for them. */
  readonly failedKeys = new Set<string>()
  private readonly touched = new Map<string, number>()
  /** Wall clock of the last frame that drew each picture. */
  private readonly drawn = new Map<string, number>()
  private readonly sizes = new Map<string, number>()
  private held = 0
  private stamp = 0

  override get(key: string): CanvasImageSource | undefined {
    const value = super.get(key)
    if (value !== undefined) {
      // The renderer asks for every visible picture on every frame; writing both
      // maps each time churned a thousand entries per frame and showed up as a
      // frame spike, so recency is refreshed at most four times a second.
      const last = this.drawn.get(key) ?? 0
      const stamp = now()
      if (stamp - last > RECENCY_REFRESH_MS) {
        this.touched.set(key, ++this.stamp)
        this.drawn.set(key, stamp)
      }
    }
    return value
  }

  override set(key: string, value: CanvasImageSource): this {
    const previous = this.sizes.get(key)
    if (previous !== undefined) this.held -= previous
    const size = decodedBytes(value)
    this.sizes.set(key, size)
    this.touched.set(key, ++this.stamp)
    this.drawn.set(key, now())
    this.held += size
    super.set(key, value)
    this.evict()
    return this
  }

  override delete(key: string): boolean {
    const size = this.sizes.get(key)
    if (size !== undefined) this.held -= size
    this.sizes.delete(key)
    this.touched.delete(key)
    this.drawn.delete(key)
    return super.delete(key)
  }

  /**
   * Drop the images that have not been drawn for a while once the cache grows past
   * a high-water mark, down to a low-water mark. Evicting on every insert made a
   * large board flicker: the picture inserted a moment after a visible one pushed
   * that visible picture out of the cache, so it fell back to a placeholder for a
   * frame and was then decoded again.
   */
  private evict(): void {
    if (this.held <= IMAGE_BUDGET_BYTES * HIGH_WATER_RATIO) return
    const cutoff = now() - VISIBLE_GRACE_MS
    while (this.held > IMAGE_BUDGET_BYTES * LOW_WATER_RATIO && this.size > 1) {
      let oldestKey: string | undefined
      let oldest = Infinity
      for (const [key, stamp] of this.touched) {
        // A picture drawn within the grace window is on screen; keep it.
        if ((this.drawn.get(key) ?? 0) > cutoff) continue
        if (stamp < oldest) {
          oldest = stamp
          oldestKey = key
        }
      }
      if (oldestKey === undefined) return
      this.delete(oldestKey)
    }
  }
}

/** How often a drawn picture refreshes its recency, in milliseconds. */
const RECENCY_REFRESH_MS = 250

/** Decoded pixels the cache keeps before evicting the least recently drawn. */
const IMAGE_BUDGET_BYTES = 256 * 1024 * 1024

/** Eviction starts only above this multiple of the budget, so small saves do not thrash. */
const HIGH_WATER_RATIO = 1.5

/** Eviction stops at this multiple, leaving headroom for the next frames. */
const LOW_WATER_RATIO = 0.75

/** A picture drawn this recently is on screen and is never evicted. */
const VISIBLE_GRACE_MS = 1500

/**
 * Monotonic time source; a browser without `performance` falls back to the clock.
 * @returns milliseconds.
 */
function now(): number {
  return typeof performance === 'object' ? performance.now() : Date.now()
}

/** Decoded canvas images keyed by `dataURL || original`, with load dedupe. */
/** Decodes allowed to run at once; more than a couple only queue for the same frame. */
const MAX_PARALLEL_DECODES = 4

export class PurImageCache {
  private readonly images = new PurImageMap()
  private readonly pending = new Set<string>()
  private readonly queue: { key: string; onSettled: () => void }[] = []
  private active = 0

  /** The lookup the scene builder reads. @returns decoded images by key, with failed keys. */
  get map(): PurImageLookup {
    return this.images
  }

  /**
   * Decode an image when missing; the callback fires once the request settles,
   * whether the image decoded or the cache recorded a failure. A failed key is
   * never requested again, so a broken reference costs one request per cache.
   *
   * Decodes run at most `MAX_PARALLEL_DECODES` at a time: a pan that brings a
   * screenful of new pictures into view would otherwise start every decode at
   * once and blow the frame budget.
   * @param key - the scene's image key (`dataURL || original`).
   * @param onSettled - repaint callback.
   */
  request(key: string, onSettled: () => void): void {
    if (key === '' || this.images.has(key) || this.images.failedKeys.has(key) || this.pending.has(key)) return
    this.pending.add(key)
    this.queue.push({ key, onSettled })
    this.pump()
  }

  /** Start queued decodes up to the concurrency limit. */
  /** Start queued decodes up to the concurrency limit. */
  private pump(): void {
    while (this.active < MAX_PARALLEL_DECODES && this.queue.length > 0) {
      const next = this.queue.shift()
      if (next === undefined) return
      this.active += 1
      const { base, width } = splitBucketedKey(next.key)
      const url = base.startsWith('data:') || /^https?:/i.test(base) ? base : purAssetUrl(base)
      const settle = (decoded: CanvasImageSource | undefined): void => {
        this.active -= 1
        this.pending.delete(next.key)
        if (decoded === undefined) {
          this.images.failedKeys.add(next.key)
          this.images.failedKeys.add(base)
        } else {
          this.images.set(next.key, decoded)
        }
        next.onSettled()
        this.pump()
      }
      // createImageBitmap decodes off the main thread, so a pan does not rasterise
      // each newly visible picture while the frame is being drawn.
      if (typeof createImageBitmap === 'function' && !next.key.startsWith('data:')) {
        // A remote URL may be blocked by hotlink/CORS in the renderer; the Host
        // can fetch it (and a page's Open Graph image) and return a local asset.
        const decode = /^https?:/i.test(base)
          ? decodeBitmap(url, width).then((bitmap) => bitmap ?? fetchPurRemoteImage(base)
            .then((remote) => decodeBitmap(purAssetUrl(remote.ref), width))
            .catch(() => undefined))
          : decodeBitmap(url, width)
        void decode.then(settle)
        continue
      }
      const image = new Image()
      image.onload = () => settle(image)
      image.onerror = () => settle(undefined)
      image.src = url
    }
  }
}

/** Ceiling for one picture fetch and decode before the key counts as failed. */
export const IMAGE_DECODE_TIMEOUT_MS = 15_000

/**
 * Decode a picture into an off-thread bitmap. A fetch or decode that has not
 * settled within `timeoutMs` is abandoned and reported as a failure, so a
 * stalled request turns into the broken-image placeholder instead of a card
 * that loads forever; the cache then records the key as failed.
 * @param url - the asset URL.
 * @param width - decode width, when the card is drawn smaller than the original.
 * @param timeoutMs - ceiling for the fetch and decode; defaults to {@link IMAGE_DECODE_TIMEOUT_MS}.
 * @returns the bitmap, or undefined when the fetch or decode fails or times out.
 */
export async function decodeBitmap(url: string, width?: number, timeoutMs: number = IMAGE_DECODE_TIMEOUT_MS): Promise<CanvasImageSource | undefined> {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      abort.abort()
      resolve(undefined)
    }, timeoutMs)
  })
  const decoded = (async (): Promise<CanvasImageSource | undefined> => {
    try {
      const response = await fetch(url, { signal: abort.signal })
      if (!response.ok) return undefined
      const blob = await response.blob()
      // A card drawn small only needs a scaled-down bitmap; resizeWidth keeps the
      // aspect ratio, so the card's rectangle still fits it exactly.
      return width === undefined
        ? await createImageBitmap(blob)
        : await createImageBitmap(blob, { resizeWidth: width, resizeQuality: 'high' })
    } catch {
      return undefined
    }
  })()
  try {
    return await Promise.race([decoded, timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Create the export folder when absent. @returns completion. */
export async function ensureExportDir(): Promise<void> {
  if (!(await bridgeExists(PUR_EXPORT_DIR))) await createFolder(PUR_EXPORT_DIR)
}

/** Strip characters vault file names cannot carry, mirroring upstream. */
function safeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.+$/, '').trim()
}

/**
 * Pick a non-colliding export path, appending `_N` like upstream.
 * @param name - requested base name.
 * @param extension - file extension without the dot.
 * @returns the free vault-relative path.
 */
export async function uniqueExportPath(name: string, extension: string): Promise<string> {
  const base = safeFileName(name) || 'export'
  let candidate = `${PUR_EXPORT_DIR}/${base}.${extension}`
  let counter = 1
  while (await bridgeExists(candidate)) {
    candidate = `${PUR_EXPORT_DIR}/${base}_${counter}.${extension}`
    counter++
  }
  return candidate
}

/**
 * Write a text export under `收件箱/`.
 * @param path - vault-relative target from {@link uniqueExportPath}.
 * @param content - file text.
 * @returns completion.
 */
export async function writeExportText(path: string, content: string): Promise<void> {
  await bridgeWriteText(path, content)
}

/**
 * Write a `data:` URL export under `收件箱/` as bytes.
 * @param path - vault-relative target from {@link uniqueExportPath}.
 * @param dataURL - the canvas `toDataURL` output.
 * @returns completion.
 */
export async function writeExportDataURL(path: string, dataURL: string): Promise<void> {
  await bridgeWriteBinary(path, dataURL.slice(dataURL.indexOf(',') + 1))
}


/** Longest edge of the copy drawn for a zoomed-out canvas. */
const THUMB_MAX_EDGE = 256

/**
 * Read a picture's natural pixel size.
 * @param source - data URL, object URL, or image URL.
 * @returns the size, or null when the browser cannot decode the picture.
 */
export async function imagePixelSize(source: string): Promise<{ readonly w: number; readonly h: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      resolve(image.naturalWidth > 0 && image.naturalHeight > 0
        ? { w: image.naturalWidth, h: image.naturalHeight }
        : null)
    }
    image.onerror = () => resolve(null)
    image.src = source
  })
}

/**
 * Downscale one picture for the zoomed-out view.
 * @param dataUrl - source image as a data URL.
 * @returns a PNG data URL, or null when the browser cannot decode the source.
 */
export async function thumbnailOf(dataUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      const sourceW = image.naturalWidth
      const sourceH = image.naturalHeight
      if (sourceW === 0 || sourceH === 0) {
        resolve(null)
        return
      }
      const ratio = Math.min(1, THUMB_MAX_EDGE / Math.max(sourceW, sourceH))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(sourceW * ratio))
      canvas.height = Math.max(1, Math.round(sourceH * ratio))
      const context = canvas.getContext('2d')
      if (context === null) {
        resolve(null)
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/png'))
    }
    image.onerror = () => resolve(null)
    image.src = dataUrl
  })
}
