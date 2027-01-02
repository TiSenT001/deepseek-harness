/**
 * Link a pasted image through a Pur Studio canvas. The bytes land in the
 * vault's root `附件/` folder, the canvas document gains an image element whose
 * `original` is that vault path, and the note embeds the `pur.studio` reference
 * the reading view already resolves.
 * @module dsh-obsidian-vault/client/ui/canvas-link
 */
import { bridgeExists, bridgeListFiles, bridgeReadText, bridgeWriteText, storeImage } from '../api.ts'
import { createElementId, parseStudioDocument, serializeStudioDocument } from '../../pur-kernel/index.ts'
import type { PurElement, PurStudioDocument } from '../../pur-kernel/index.ts'

/** Vault folder canvases live in. */
export const CANVAS_DIR = 'Pur画布'

/** Default card size for an image dropped into a canvas. */
const IMAGE_CARD = { w: 320, h: 200 } as const

/** One canvas the user can link into. */
export interface CanvasOption {
  readonly path: string
  readonly name: string
}

/**
 * Read one canvas file name without its extension.
 * @param path - vault-relative canvas path.
 * @returns the display name.
 */
export function canvasNameOf(path: string): string {
  const base = path.split('/').pop() ?? path
  return base.replace(/\.PurStudio$/i, '')
}

/**
 * Build the `pur.studio` reference a note embeds. Kept unencoded like the
 * references the canvas export writes, because the reading view matches the
 * canvas and file names literally.
 * @param canvasPath - path of the canvas holding the image.
 * @param fileName - image file name inside the canvas.
 * @returns the reference URL.
 */
export function purStudioLink(canvasPath: string, fileName: string): string {
  return `https://pur.studio/${canvasNameOf(canvasPath)}/${fileName}`
}

/**
 * List the canvases in the vault, newest name order.
 * @returns every `.PurStudio` file.
 */
export async function listCanvases(): Promise<readonly CanvasOption[]> {
  const files = await bridgeListFiles()
  return files
    .filter(file => file.extension.toLowerCase() === 'purstudio')
    .map(file => ({ path: file.path, name: canvasNameOf(file.path) }))
    .sort((left, right) => left.name.localeCompare(right.name, 'zh'))
}

/**
 * Filter canvas choices by name or vault path, ignoring case.
 * @param canvases - choices in display order.
 * @param query - search text; empty returns every choice.
 * @returns the matching choices, in input order.
 */
export function filterCanvases(canvases: readonly CanvasOption[], query: string): readonly CanvasOption[] {
  const needle = query.trim().toLocaleLowerCase()
  if (needle === '') return canvases
  return canvases.filter(canvas =>
    canvas.name.toLocaleLowerCase().includes(needle)
    || canvas.path.toLocaleLowerCase().includes(needle))
}

/**
 * Folder part of a canvas path, without the file name.
 * @param path - vault-relative canvas path.
 * @returns the folder path, or an empty string for a root-level canvas.
 */
export function canvasFolderOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash <= 0 ? '' : path.slice(0, slash)
}

/**
 * Build one image element pointing at a stored attachment.
 * @param assetPath - vault-relative path of the stored picture, usually in `附件/`.
 * @param index - position used to stagger new cards.
 * @returns the element.
 */
function imageElement(assetPath: string, index: number): PurElement {
  return {
    id: createElementId(),
    type: 'image',
    x: 40 + index * 28,
    y: 40 + index * 28,
    w: IMAGE_CARD.w,
    h: IMAGE_CARD.h,
    original: assetPath,
  }
}

/**
 * Add one image to an existing canvas.
 * @param canvasPath - vault-relative canvas path.
 * @param name - original image file name.
 * @param dataUrl - the image as a data URL.
 * @returns the embed link plus the stored vault path.
 */
export async function appendImageToCanvas(
  canvasPath: string,
  name: string,
  dataUrl: string,
): Promise<{ link: string; assetPath: string }> {
  const assetPath = await storeImage(name, dataUrl, canvasPath)
  const fileName = assetPath.split('/').pop() ?? name
  const document = parseStudioDocument(await bridgeReadText(canvasPath))
  const next: PurStudioDocument = {
    elements: [...document.elements, imageElement(assetPath, document.elements.length)],
    viewState: document.viewState,
  }
  await bridgeWriteText(canvasPath, serializeStudioDocument(next))
  return { link: purStudioLink(canvasPath, fileName), assetPath }
}

/**
 * Create a canvas holding one image and return its path and embed link.
 * @param baseName - canvas file name without extension.
 * @param name - original image file name.
 * @param dataUrl - the image as a data URL.
 * @returns the created canvas path and the embed link.
 */
export async function createCanvasWithImage(
  baseName: string,
  name: string,
  dataUrl: string,
): Promise<{ path: string; link: string; assetPath: string }> {
  const clean = baseName.trim().replace(/[\\/:*?"<>|]/g, '-').slice(0, 80).length > 0
    ? baseName.trim().replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)
    : '粘贴图片'
  let path = `${CANVAS_DIR}/${clean}.PurStudio`
  let counter = 1
  while (await bridgeExists(path)) {
    path = `${CANVAS_DIR}/${clean}_${counter}.PurStudio`
    counter += 1
  }
  // The picture lands in the new canvas' own attachment folder, named after
  // the file that was actually written (including any collision suffix).
  const assetPath = await storeImage(name, dataUrl, path)
  const fileName = assetPath.split('/').pop() ?? name
  const document: PurStudioDocument = {
    elements: [imageElement(assetPath, 0)],
    viewState: { offsetX: 0, offsetY: 0, scale: 1 },
  }
  await bridgeWriteText(path, serializeStudioDocument(document))
  return { path, link: purStudioLink(path, fileName), assetPath }
}
