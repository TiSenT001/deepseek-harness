/**
 * Paste, drop and URL-dialog glue for the React Pur pane: kernel classifiers
 * decide what a payload becomes, then the controller inserts it. Note
 * hydration reads the vault; local image files insert as data URLs without
 * touching the vault. Remote pages and image URLs are captured by the host
 * into canvas assets first, and any URL that yields no image becomes a link
 * card instead of an unreachable remote `<img>`.
 * @module dsh-obsidian-vault/client/pur/paste-drop
 */
import {
  NOTE_RAW_OBSIDIAN_URI,
  NOTE_RAW_PATH,
  NOTE_RAW_WIKI,
  classifyDropText,
  classifyPasteText,
  classifyUrlInput,
  droppedFileTextSpec,
  imageUrlFromHtml,
  screenToWorld,
} from '../../pur-kernel/index.ts'
import type { PurController, PurControllerEffect, PurMenuPoint, PurNoteRawOptions } from '../../pur-kernel/index.ts'
import type { PurNoteSummary } from './loader.ts'
import { storeImage } from '../api.ts'
import { fetchPurRemoteImage, purAssetUrl } from '../api-vault.ts'
import type { PurRemoteImageDto } from '../api-vault.ts'
import { imagePixelSize, thumbnailFileName, thumbnailOf } from '../ui/kit/image-utils.ts'
import { imageCardSize } from './image-layout.ts'

/** What the paste/drop flows need from the pane. */
export interface PurInsertDeps {
  /** Content of a dropped web link card. */
  readonly webLinkCard: string
  /** Resolve a link target to a note. */
  readonly resolveNote: (link: string) => Promise<PurNoteSummary | null>
  /** Drain controller effects into the pane's sink. */
  readonly run: (effects: readonly PurControllerEffect[]) => void
  /** Vault-relative path of the canvas that stores the inserted pictures. */
  readonly canvas?: string
}

/** The drop payload fields the flow reads; a DOM `DragEvent` satisfies it. */
export interface PurDropEvent {
  /** Viewport x of the drop point. */
  readonly clientX: number
  /** Viewport y of the drop point. */
  readonly clientY: number
  /** Element the listener is attached to, for its bounding rectangle. */
  readonly currentTarget: EventTarget | null
  /** Dropped string and file payload. */
  readonly dataTransfer: PurDropDataTransfer | null
  /** Cancel the browser's default drop handling. */
  preventDefault(): void
}

/** The `DataTransfer` fields a drop reads. */
export interface PurDropDataTransfer {
  /** Dropped local files. */
  readonly files: ArrayLike<File>
  /** Read one string payload such as `text/uri-list` or `text/html`. */
  getData(format: string): string
}

/** The paste payload fields the flow reads; a DOM `ClipboardEvent` satisfies it. */
export interface PurPasteEvent {
  /** Clipboard string, item and file payload. */
  readonly clipboardData: PurPasteData | null
  /** Cancel the browser's default paste handling. */
  preventDefault(): void
}

/** The `DataTransfer` fields a paste reads. */
export interface PurPasteData {
  /** Read one string payload such as `text/plain` or `text/html`. */
  getData(format: string): string
  /** Clipboard items, checked for an image bitmap. */
  readonly items: ArrayLike<PurClipboardItem>
}

/** One clipboard item, checked for an image bitmap. */
export interface PurClipboardItem {
  /** MIME type of the item. */
  readonly type: string
  /** Read the item as a file. */
  getAsFile(): File | null
}

/** Image and link sources for one remote insert. */
export interface RemoteInsertTarget {
  /** URLs tried in order; a page URL yields its advertised image. */
  readonly imageUrls: readonly string[]
  /** Link card target used when no image can be captured. */
  readonly fallbackLink: string
}

/** Video hosts and extensions, checked before web links like upstream. */
const VIDEO_URL = /(?:youtube\.com|youtu\.be|bilibili\.com|vimeo\.com)\//i

/**
 * Tell whether a URL points at a video page or file.
 * @param url - the URL.
 * @returns true for known video targets.
 */
export function isVideoUrl(url: string): boolean {
  return VIDEO_URL.test(url) || /\.(mp4|webm|mov)(\?.*)?$/i.test(url)
}

/**
 * Read a local file as a `data:` URL.
 * @param file - the dropped or picked file.
 * @returns the data URL.
 */
export function fileToDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(new Error(`cannot read ${file.name}`))
    reader.readAsDataURL(file)
  })
}

/**
 * Insert a note card hydrated from a vault note, falling back to a plain card
 * when the note cannot be read.
 * @param controller - the canvas controller.
 * @param at - insertion point in world coordinates.
 * @param link - the raw link the card opens when unresolved.
 * @param fallback - card text when no note resolves.
 * @param options - the hydration variant.
 * @param deps - vault access and effect drain.
 */
async function insertNote(controller: PurController, at: PurMenuPoint, link: string, fallback: string, options: PurNoteRawOptions, deps: PurInsertDeps): Promise<void> {
  const note = await deps.resolveNote(link)
  if (note === null) {
    deps.run(controller.insertNoteLink(at.x, at.y, link, fallback))
    return
  }
  deps.run(controller.insertNoteLink(at.x, at.y, note.path, note.title === '' ? fallback : note.title, note.content, options))
}

/**
 * Handle a clipboard paste: kernel classification, then insertion at the
 * canvas centre. Clipboard images decode into data-URL image cards.
 * @param controller - the canvas controller.
 * @param event - the paste event.
 * @param deps - vault access and effect drain.
 */
export function pasteIntoCanvas(controller: PurController, event: PurPasteEvent, deps: PurInsertDeps): void {
  const data = event.clipboardData
  if (data === null) return
  const text = data.getData('text/plain').trim()
  const html = data.getData('text/html')
  const imageItem = Array.from(data.items).find((item) => item.type.startsWith('image/'))
  if (text === '' && html === '' && imageItem === undefined) return
  event.preventDefault()
  const at = controller.canvasCentreWorld()
  // Browsers often attach both the bitmap and a page URL/HTML to a copied
  // image. The bitmap is what the user copied, so it wins over text.
  if (imageItem !== undefined) {
    const file = imageItem.getAsFile()
    if (file !== null) {
      void insertStoredImage(controller, file, at.x, at.y, deps)
      return
    }
  }
  const pageUrl = pageUrlFromText(text)
  const htmlImage = html === '' ? null : imageUrlFromHtml(html)
  if (htmlImage !== null) {
    const target = remoteTargetForHtmlImage(htmlImage, pageUrl)
    if (target !== null) {
      void insertRemoteImageOrLink(controller, at, target, deps)
      return
    }
  }
  if (text === '') return
  const spec = classifyPasteText(text, false)
  switch (spec.kind) {
    case 'image-url':
      void insertRemoteImageOrLink(controller, at, {
        imageUrls: [spec.url],
        fallbackLink: spec.url,
      }, deps)
      return
    case 'fetch-url':
      // A pasted page link is captured like a URL-dialog import: its image when
      // the host can extract one, otherwise a link card.
      void insertRemoteImageOrLink(controller, at, { imageUrls: [spec.url], fallbackLink: spec.url }, deps)
      return
    case 'note-link':
      void insertNote(controller, at, spec.link, spec.content, NOTE_RAW_WIKI, deps)
      return
    case 'text':
      deps.run(controller.insertText(at.x, at.y, spec.content, { w: spec.w, h: spec.h, bgColor: spec.bgColor }))
      return
    case 'clipboard-image': {
      const file = imageItem?.getAsFile()
      if (file == null) return
      void insertStoredImage(controller, file, at.x, at.y, deps)
      return
    }
    case 'none':
      return
  }
}

/**
 * Handle a drop: local files first (images as data-URL cards, text files as
 * text cards), otherwise the kernel-classified string payload.
 * @param controller - the canvas controller.
 * @param event - the drop event.
 * @param deps - vault access and effect drain.
 */
export function dropIntoCanvas(controller: PurController, event: PurDropEvent, deps: PurInsertDeps): void {
  event.preventDefault()
  const data = event.dataTransfer
  if (data === null) return
  const rect = typeof HTMLElement !== 'undefined' && event.currentTarget instanceof HTMLElement
    ? event.currentTarget.getBoundingClientRect()
    : { left: 0, top: 0 }
  const at = screenToWorld(controller.state.view, event.clientX - rect.left, event.clientY - rect.top)
  const files = Array.from(data.files)
  if (files.length > 0) {
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        void insertStoredImage(controller, file, at.x, at.y, deps)
      } else {
        void file.text().then((text) => deps.run(controller.insertText(at.x, at.y, text, droppedFileTextSpec(text))))
      }
    }
    return
  }
  const spec = classifyDropText({ uriList: data.getData('text/uri-list'), html: data.getData('text/html'), plainText: data.getData('text/plain') }, isVideoUrl)
  switch (spec.kind) {
    case 'obsidian-note':
      void insertNote(controller, at, spec.fileParam, spec.fileParam, NOTE_RAW_OBSIDIAN_URI, deps)
      return
    case 'path-note':
      void insertNote(controller, at, spec.fileName, spec.fileName, NOTE_RAW_PATH, deps)
      return
    case 'wiki-note':
      void insertNote(controller, at, spec.linkText, spec.linkText, NOTE_RAW_WIKI, deps)
      return
    case 'image-url':
      // An HTML `<img>` URL is tried first; the page URL it came from follows as
      // the fallback image source and as the link card target.
      void insertRemoteImageOrLink(controller, at, {
        imageUrls: spec.url.startsWith('data:image/')
          ? [spec.url]
          : [spec.url, ...(spec.pageUrl === undefined || spec.pageUrl === spec.url ? [] : [spec.pageUrl])],
        fallbackLink: spec.pageUrl ?? spec.url,
      }, deps)
      return
    case 'video-url':
      deps.run(controller.insertNoteLink(at.x, at.y, spec.url, deps.webLinkCard))
      return
    case 'web-url':
      void insertRemoteImageOrLink(controller, at, { imageUrls: [spec.url], fallbackLink: spec.url }, deps)
      return
    case 'text':
      deps.run(controller.insertText(at.x, at.y, spec.text, { w: spec.w, h: spec.h, bgColor: spec.bgColor }))
      return
    case 'none':
      return
  }
}

/**
 * Insert the URL dialog's committed text at a point. A page or image URL is
 * captured by the host first; a URL that yields no stored image becomes a link
 * card, and plain text becomes a text card.
 * @param controller - the canvas controller.
 * @param at - insertion point in world coordinates.
 * @param value - the committed text.
 * @param deps - vault access and effect drain.
 */
export function insertUrlInput(controller: PurController, at: PurMenuPoint, value: string, deps: PurInsertDeps): void {
  const spec = classifyUrlInput(value)
  switch (spec.kind) {
    case 'image-url':
    case 'web-url':
      void insertRemoteImageOrLink(controller, at, { imageUrls: [spec.url], fallbackLink: spec.url }, deps)
      return
    case 'text':
      deps.run(controller.insertText(at.x, at.y, spec.text, { w: spec.w, h: spec.h, bgColor: spec.bgColor }))
      return
    default:
      return
  }
}

/**
 * Insert a remote picture as a stored canvas asset, falling back to a web-link
 * card. Candidates are tried in order: an HTML `<img>` URL first, then the
 * page URL whose Open Graph image the host resolves. A raw remote URL is never
 * inserted as an image card, because the renderer cannot load or report it.
 * @param controller - the canvas controller.
 * @param at - insertion point in world coordinates.
 * @param target - image candidates and the fallback link.
 * @param deps - effect drain and link card text.
 */
export async function insertRemoteImageOrLink(
  controller: PurController,
  at: PurMenuPoint,
  target: RemoteInsertTarget,
  deps: PurInsertDeps,
): Promise<void> {
  for (const candidate of target.imageUrls) {
    const url = candidate.trim()
    if (url === '') continue
    if (url.startsWith('data:image/')) {
      await insertInlineImage(controller, url, at.x, at.y, deps)
      return
    }
    if (!/^https?:\/\//i.test(url)) continue
    let remote: PurRemoteImageDto
    try {
      remote = await fetchPurRemoteImage(url, deps.canvas)
    } catch {
      // This candidate yielded no stored image; try the next one, then the link card.
      continue
    }
    const pixels = remote.width !== undefined && remote.height !== undefined
      ? { w: remote.width, h: remote.height }
      : await imagePixelSize(purAssetUrl(remote.ref)).catch(() => null)
    deps.run(controller.insertImage(at.x, at.y, remote.ref, undefined, undefined, imageCardSize(pixels ?? { w: 0, h: 0 })))
    return
  }
  const link = target.fallbackLink.trim()
  if (/^https?:\/\//i.test(link)) {
    deps.run(controller.insertNoteLink(at.x, at.y, link, deps.webLinkCard))
  }
}

/**
 * Insert an image from an inline data URL at its natural aspect ratio.
 * @param controller - the canvas controller.
 * @param url - `data:image/...` URL.
 * @param x - world x. @param y - world y.
 * @param deps - effect drain.
 */
async function insertInlineImage(controller: PurController, url: string, x: number, y: number, deps: PurInsertDeps): Promise<void> {
  const pixels = await imagePixelSize(url).catch(() => null)
  deps.run(controller.insertImage(x, y, url, undefined, undefined, imageCardSize(pixels ?? { w: 0, h: 0 })))
}

/**
 * Build the remote insert target for an HTML `<img src>` clipboard payload.
 * An inline snapshot is replaced by the page URL when the clipboard also
 * carried one.
 * @param htmlImage - extracted image URL.
 * @param pageUrl - distinct page URL from the clipboard text, when present.
 * @returns the target, or null when the image URL is neither absolute nor inline.
 */
function remoteTargetForHtmlImage(htmlImage: string, pageUrl: string | undefined): RemoteInsertTarget | null {
  const image = htmlImage.trim()
  if (image === '') return null
  if (/^https?:\/\//i.test(image)) {
    return {
      imageUrls: pageUrl !== undefined && pageUrl !== image ? [image, pageUrl] : [image],
      fallbackLink: pageUrl ?? image,
    }
  }
  if (/^data:image\//i.test(image)) {
    return pageUrl !== undefined
      ? { imageUrls: [pageUrl], fallbackLink: pageUrl }
      : { imageUrls: [image], fallbackLink: '' }
  }
  return null
}

/**
 * Read a page URL from clipboard plain text.
 * @param text - trimmed clipboard text.
 * @returns the URL when the text is one HTTP(S) URL.
 */
function pageUrlFromText(text: string): string | undefined {
  return /^https?:\/\/\S+$/i.test(text) ? text : undefined
}

/**
 * Insert one local image: store the bytes in the vault and reference the path,
 * falling back to an inline data URL when the host has no store endpoint.
 * @param controller - the canvas controller.
 * @param file - the pasted or dropped image file.
 * @param x - world x. @param y - world y.
 * @param deps - effect drain.
 */
async function insertStoredImage(
  controller: PurController,
  file: File,
  x: number,
  y: number,
  deps: PurInsertDeps,
): Promise<void> {
  const dataURL = await fileToDataURL(file)
  const path = await storeImage(file.name, dataURL, deps.canvas).catch(() => '')
  // A small copy keeps a zoomed-out board readable without decoding every
  // original at full resolution.
  const thumbData = await thumbnailOf(dataURL).catch(() => null)
  const thumb = thumbData === null ? '' : await storeImage(thumbnailFileName(file.name), thumbData, deps.canvas).catch(() => '')
  const thumbRef = thumb.length === 0 ? undefined : thumb
  const size = imageCardSize(await imagePixelSize(dataURL) ?? { w: 0, h: 0 })
  deps.run(path.length === 0
    ? controller.insertImage(x, y, '', dataURL, thumbRef, size)
    : controller.insertImage(x, y, path, undefined, thumbRef, size))
}
