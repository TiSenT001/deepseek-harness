/**
 * System-clipboard bridge for canvas images. The canvas keeps an internal
 * element clipboard for in-canvas paste; this module additionally writes the
 * selected images as PNG to the OS clipboard so they can be pasted into chat,
 * notes, or other applications.
 * @module dsh-obsidian-vault/client/ui/kit/pur-clipboard
 */
import type { PurElement } from '../../../pur-kernel/index.ts'
import { purAssetUrl } from '../../api-vault.ts'

/** One image source carried by an image element or selection fact. */
export interface PurClipboardImage {
  /** Vault path, `pur-asset:` reference, remote URL or data URL. */
  readonly original?: string
  /** Inline image data, preferred when the card has no original path. */
  readonly dataURL?: string
}

/** Outcome of one clipboard write attempt. */
export interface PurClipboardResult {
  /** Images written to the system clipboard. */
  readonly copied: number
  /** Images that could not be fetched, decoded, or written. */
  readonly failed: number
  /** Why nothing reached the clipboard, when that happened. */
  readonly reason?: 'unsupported' | 'no-image' | 'write-failed'
}

/**
 * Collect image sources from copied elements, including images inside groups,
 * in document order.
 * @param elements - copied elements from the canvas clipboard.
 * @returns image sources ready for resolution.
 */
export function purClipboardImageSources(elements: readonly PurElement[]): PurClipboardImage[] {
  const sources: PurClipboardImage[] = []
  const visit = (nodes: readonly PurElement[]): void => {
    for (const element of nodes) {
      if (element.type === 'image') {
        sources.push({
          ...(element.original === '' ? {} : { original: element.original }),
          ...(element.dataURL === undefined || element.dataURL === '' ? {} : { dataURL: element.dataURL }),
        })
      }
      if (element.type === 'group') visit(element.children)
    }
  }
  visit(elements)
  return sources
}

/**
 * Resolve one image source to a browser URL the page can fetch.
 * @param source - image element source facts.
 * @returns an absolute/relative URL, or undefined when the image has no bytes.
 */
export function purClipboardImageUrl(source: PurClipboardImage): string | undefined {
  if (source.dataURL !== undefined && /^data:image\//i.test(source.dataURL)) return source.dataURL
  const original = source.original ?? ''
  if (original === '') return undefined
  if (/^(?:data:|https?:)/i.test(original)) return original
  return purAssetUrl(original)
}

/** A resolved image source plus its pending PNG conversion. */
interface ClipboardImageFetch {
  readonly url: string
  readonly png: Promise<Blob | undefined>
}

/**
 * Fetch and normalize one image as PNG. PNG bytes pass through unchanged;
 * other formats are decoded and re-encoded because Chromium's clipboard write
 * accepts PNG reliably.
 * @param url - browser URL for the image.
 * @returns PNG bytes, or undefined when the image cannot be decoded.
 */
async function fetchClipboardPng(url: string): Promise<Blob | undefined> {
  try {
    const response = await fetch(url)
    if (!response.ok) return undefined
    const blob = await response.blob()
    if (blob.type === 'image/png') return blob
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return undefined
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (context === null) {
      bitmap.close()
      return undefined
    }
    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    return await new Promise<Blob | undefined>((resolve) => {
      canvas.toBlob((result) => { resolve(result ?? undefined) }, 'image/png')
    })
  } catch {
    return undefined
  }
}

/** Constructor shape accepted by Chromium's async clipboard item. */
type ClipboardItemFactory = new (items: Record<string, Blob | Promise<Blob>>) => ClipboardItem

/** The async clipboard item constructor, when the browser provides one. */
function clipboardItemFactory(): ClipboardItemFactory | undefined {
  const holder = globalThis as typeof globalThis & { ClipboardItem?: ClipboardItemFactory }
  return typeof holder.ClipboardItem === 'function' ? holder.ClipboardItem : undefined
}

/**
 * Write image sources to the system clipboard as PNG. Pending fetches are
 * handed to `clipboard.write` inside the caller's user-activation turn, so a
 * click or Ctrl+C keeps the permission to write.
 * @param sources - image sources to copy.
 * @returns how many images were copied or failed, and the failure reason.
 */
export function copyPurImagesToClipboard(sources: readonly PurClipboardImage[]): Promise<PurClipboardResult> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
  const Item = clipboardItemFactory()
  if (clipboard === undefined || typeof clipboard.write !== 'function' || Item === undefined) {
    return Promise.resolve({ copied: 0, failed: sources.length, reason: 'unsupported' })
  }
  const fetches: ClipboardImageFetch[] = []
  for (const source of sources) {
    const url = purClipboardImageUrl(source)
    if (url !== undefined) fetches.push({ url, png: fetchClipboardPng(url) })
  }
  if (fetches.length === 0) return Promise.resolve({ copied: 0, failed: sources.length, reason: 'no-image' })
  const blobs = fetches.map(entry => entry.png.then((blob) => {
    if (blob === undefined) throw new Error('image could not be decoded')
    return blob
  }))
  const write = (values: Promise<Blob>[]): Promise<void> => {
    const items = values.map(value => new Item({ 'image/png': value }))
    return clipboard.write(items)
  }
  return write(blobs).then(
    () => ({ copied: fetches.length, failed: sources.length - fetches.length }),
    () => {
      // Chromium may reject a multi-item image write; a single first image is
      // still more useful than failing the whole copy.
      if (blobs.length <= 1) return { copied: 0, failed: sources.length, reason: 'write-failed' as const }
      return write([blobs[0] as Promise<Blob>]).then(
        () => ({ copied: 1, failed: sources.length - 1 }),
        () => ({ copied: 0, failed: sources.length, reason: 'write-failed' as const }),
      )
    },
  )
}
