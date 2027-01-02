/**
 * Create a Pur Studio canvas in the vault and hand back its path. Both the empty
 * canvas flow and the PureRef import flow use the same name cleanup, folder
 * creation and collision suffix.
 * @module dsh-obsidian-vault/client/ui/newCanvas
 */
import { bridgeExists, bridgeWriteText, createFolder } from '../api.ts'
import { serializeStudioDocument, type PurStudioDocument } from '../../pur-kernel/index.ts'

/** Vault folder canvases live in. */
export const CANVAS_DIR = 'Pur画布'

/** Vault folder canvas pictures land in, one sub-folder per canvas. */
export const ATTACHMENT_DIR = '附件'

/**
 * Clean a user-provided canvas name into a file stem: drop a typed `.PurStudio`
 * suffix, replace path/illegal characters, trim and cap the length.
 * @param name - raw name from the dialog or a PureRef file name.
 * @returns a safe non-empty stem without extension.
 */
export function cleanCanvasName(name: string): string {
  const cleaned = name.trim().replace(/\.PurStudio$/i, '').replace(/[\\/:*?"<>|]/g, '-').trim().slice(0, 80).trim()
  return cleaned === '' ? '新画布' : cleaned
}

/**
 * Pick the vault path a new canvas will take: `Pur画布/<clean>.PurStudio`, with
 * a `_N` suffix when that name is taken.
 * @param name - requested canvas name, with or without `.PurStudio`.
 * @returns the free vault-relative canvas path.
 */
export async function nextCanvasPath(name: string): Promise<string> {
  const stem = cleanCanvasName(name)
  let candidate = `${CANVAS_DIR}/${stem}.PurStudio`
  let counter = 1
  while (await bridgeExists(candidate)) {
    candidate = `${CANVAS_DIR}/${stem}_${counter}.PurStudio`
    counter += 1
  }
  return candidate
}

/**
 * Write one canvas document to the next free `Pur画布/<name>_N.PurStudio`,
 * create its `附件/<画布名>/` folder, and open it in the workspace.
 * @param name - requested canvas name, with or without `.PurStudio`.
 * @param document - serialized Studio document to write.
 * @param openPath - opens the written vault path in the workspace.
 * @param targetPath - path already chosen with {@link nextCanvasPath}; omitted picks the next free name.
 * @returns the created path.
 */
export async function writePurCanvasDocument(
  name: string,
  document: PurStudioDocument,
  openPath: (path: string) => void,
  targetPath?: string,
): Promise<string> {
  try {
    await createFolder(CANVAS_DIR)
  } catch {
    // Already present; the folder call is idempotent enough for this flow.
  }
  const candidate = targetPath ?? await nextCanvasPath(name)
  await bridgeWriteText(candidate, serializeStudioDocument(document))
  // Every canvas owns a `附件/<画布名>/` folder; the recursive mkdir leaves an
  // existing folder untouched, and pictures this canvas receives land there.
  const canvasStem = candidate.slice(candidate.lastIndexOf('/') + 1).replace(/\.PurStudio$/i, '')
  await createFolder(`${ATTACHMENT_DIR}/${canvasStem}`).catch(() => undefined)
  openPath(candidate)
  return candidate
}

/**
 * Create the next free `Pur画布/<name>_N.PurStudio` and open it.
 * @param name - base file name without extension.
 * @param openPath - opens the written vault path in the workspace.
 * @returns the created path.
 */
export async function createPurCanvas(name: string, openPath: (path: string) => void): Promise<string> {
  return writePurCanvasDocument(
    name,
    { elements: [], viewState: { offsetX: 0, offsetY: 0, scale: 1 } },
    openPath,
  )
}
