/**
 * PureRef import conversion shared by the canvas menu and the vault-level Pur
 * canvas dialog: element conversion, zoomed-out thumbnails, board framing and
 * base64 encoding.
 * @module dsh-obsidian-vault/client/ui/kit/pur-import-document
 */
import type { ImportedPurElement } from '../../api.ts'
import { purAssetUrl, storeImage } from '../../api.ts'
import type { PurElement } from '../../../pur-kernel/index.ts'
import { thumbnailFileName, thumbnailOf } from './image-utils.ts'

/** Background of an imported note card, matching the canvas default. */
const NOTE_BG = 'rgba(28,28,30,0.92)'

/**
 * Convert one imported element into a canvas element. Groups recurse, and their
 * members already carry coordinates relative to the group, so the offset is only
 * applied at the top level.
 * @param element - the imported element.
 * @param id - id to assign.
 * @param offsetX - world offset added at the top level.
 * @param offsetY - world offset added at the top level.
 * @returns the canvas element.
 */
export function toCanvasElement(
  element: ImportedPurElement,
  id: string,
  offsetX: number,
  offsetY: number,
): PurElement {
  const placement = {
    id,
    x: element.x + offsetX,
    y: element.y + offsetY,
    w: element.w,
    h: element.h,
    rotation: element.rotation ?? 0,
    opacity: element.opacity ?? 1,
    ...(element.flipH === true ? { flipH: true } : {}),
    ...(element.flipV === true ? { flipV: true } : {}),
    ...(element.locked === true ? { locked: true } : {}),
  }
  if (element.type === 'group') {
    return {
      ...placement,
      type: 'group',
      content: element.name,
      children: element.children.map((child, index) => toCanvasElement(child, `${id}-${index}`, 0, 0)),
    }
  }
  if (element.type === 'text') {
    return {
      ...placement,
      type: 'text',
      content: element.text,
      // A note that carried its own colours keeps them; the canvas defaults only fill
      // the gaps.
      bgColor: element.bgColor ?? NOTE_BG,
      color: element.textColor ?? '#e0e0e0',
      fontSize: element.fontSize ?? 14,
      ...(element.bold === true ? { bold: true } : {}),
    }
  }
  return { ...placement, type: 'image', original: element.ref }
}

/**
 * Give imported pictures a small copy, so a zoomed-out board draws them instead
 * of decoding every original. Failures are skipped: the picture still works.
 * @param elements - imported elements, groups included.
 * @param canvas - canvas name or `.PurStudio` path owning the thumbnails; omitted uses the `附件/` root.
 */
export async function addImportedThumbnails(elements: readonly PurElement[], canvas?: string): Promise<void> {
  for (const element of elements) {
    if (element.type === 'group') {
      await addImportedThumbnails(element.children, canvas)
      continue
    }
    if (element.type !== 'image' || element.thumb !== undefined) continue
    const source = element.original.startsWith('data:') || /^https?:/i.test(element.original)
      ? element.original
      : purAssetUrl(element.original)
    if (source === '') continue
    const data = await thumbnailOf(source).catch(() => null)
    if (data === null) continue
    const ref = await storeImage(thumbnailFileName(`${element.id}.png`), data, canvas).catch(() => '')
    if (ref === '') continue
    element.thumb = ref
  }
}

/** Room left around an imported board, in screen pixels. */
const IMPORT_MARGIN = 40

/** Viewport the framing assumes before the canvas is on screen. */
const IMPORT_VIEWPORT = { w: 1200, h: 800 }

/**
 * Compute the view that shows a whole imported board. Opening at unit scale would
 * park the camera at one corner of a board that can be tens of thousands of units
 * wide, which is what made an imported canvas look empty.
 * @param elements - the imported elements.
 * @returns a view state that fits them on screen.
 */
export function frameImportedScene(elements: readonly { x: number; y: number; w: number; h: number }[]): { offsetX: number; offsetY: number; scale: number } {
  if (elements.length === 0) return { offsetX: 0, offsetY: 0, scale: 1 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const element of elements) {
    minX = Math.min(minX, element.x)
    minY = Math.min(minY, element.y)
    maxX = Math.max(maxX, element.x + element.w)
    maxY = Math.max(maxY, element.y + element.h)
  }
  const width = Math.max(maxX - minX, 1)
  const height = Math.max(maxY - minY, 1)
  const fit = Math.min(
    (IMPORT_VIEWPORT.w - IMPORT_MARGIN * 2) / width,
    (IMPORT_VIEWPORT.h - IMPORT_MARGIN * 2) / height,
  )
  // Never magnify a small board; a single imported card keeps its own size.
  const scale = Math.min(1, Math.max(fit, 0.001))
  return {
    offsetX: IMPORT_MARGIN - minX * scale,
    offsetY: IMPORT_MARGIN - minY * scale,
    scale,
  }
}

/**
 * Encode bytes as base64 without spreading them into one call: a .pur file easily
 * exceeds the argument limit, and the spread overflowed the stack for a 1.6MB one.
 * @param bytes - the file contents.
 * @returns base64 text.
 */
export function toBase64(bytes: Uint8Array): string {
  const chunk = 0x8000
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return btoa(binary)
}
