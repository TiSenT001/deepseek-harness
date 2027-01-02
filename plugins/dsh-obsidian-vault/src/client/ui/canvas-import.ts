/**
 * Import a PureRef file from the vault workspace (not from an open canvas) as a
 * new Pur Studio canvas. The canvas menu has its own destination rules; this
 * path always lands under `Pur画布/` with the same conversion and thumbnails.
 * @module dsh-obsidian-vault/client/ui/canvas-import
 */
import { importPurFile } from '../api.ts'
import { addImportedThumbnails, frameImportedScene, toBase64, toCanvasElement } from './kit/pur-import-document.ts'
import { nextCanvasPath, writePurCanvasDocument } from './newCanvas.ts'

/**
 * Suggest a new canvas name from the chosen PureRef file name.
 * @param fileName - `.pur` or `.purz` file name.
 * @returns the file stem, or an empty string when the name has no stem.
 */
export function suggestedCanvasName(fileName: string): string {
  return fileName.trim().replace(/\.purz?$/i, '').trim()
}

/**
 * Import one PureRef file and write the resulting board as a new canvas.
 * @param file - the chosen `.pur` or `.purz` file.
 * @param name - requested canvas name (the dialog pre-fills the file stem).
 * @param openPath - opens the written canvas in the workspace.
 * @returns the written path and imported element count.
 */
export async function importPurAsCanvas(
  file: File,
  name: string,
  openPath: (path: string) => void,
): Promise<{ readonly path: string; readonly count: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  // The canvas path is chosen before the Host stores the pictures so they land
  // in this canvas' own `附件/<画布名>/` folder from the first import.
  const target = await nextCanvasPath(name)
  const result = await importPurFile(file.name, toBase64(bytes), target)
  if (result.elements.length === 0) throw new Error('the document contains no importable elements')
  const elements = result.elements.map((element, index) => toCanvasElement(element, `imported-${index}`, 0, 0))
  await addImportedThumbnails(elements, target)
  const document = {
    elements,
    viewState: frameImportedScene(result.elements),
  }
  const path = await writePurCanvasDocument(name, document, openPath, target)
  return { path, count: result.elements.length }
}
