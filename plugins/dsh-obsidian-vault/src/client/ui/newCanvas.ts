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
 * Write one canvas document to the next free `Pur画布/<name>_N.PurStudio` and
 * open it in the workspace.
 * @param name - requested canvas name, with or without `.PurStudio`.
 * @param document - serialized Studio document to write.
 * @param openPath - opens the written vault path in the workspace.
 * @returns the created path.
 */
export async function writePurCanvasDocument(
  name: string,
  document: PurStudioDocument,
  openPath: (path: string) => void,
): Promise<string> {
  try {
    await createFolder(CANVAS_DIR)
  } catch {
    // Already present; the folder call is idempotent enough for this flow.
  }
  const stem = cleanCanvasName(name)
  let candidate = `${CANVAS_DIR}/${stem}.PurStudio`
  let counter = 1
  while (await bridgeExists(candidate)) {
    candidate = `${CANVAS_DIR}/${stem}_${counter}.PurStudio`
    counter += 1
  }
  await bridgeWriteText(candidate, serializeStudioDocument(document))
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
