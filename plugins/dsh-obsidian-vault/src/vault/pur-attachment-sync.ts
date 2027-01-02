/**
 * Keep a canvas document's attachment folder in step with the canvas file.
 *
 * Canvases store their pictures under `附件/<画布名>/`. Renaming or moving the
 * canvas carries that folder along and rewrites the `original` / `thumb`
 * references inside the document; deleting the canvas moves the folder into
 * `.trash` beside the document. A destination folder that already exists is
 * never overwritten: every colliding file gets a numbered suffix and the
 * document reference follows the rename.
 * @module dsh-obsidian-vault/vault/pur-attachment-sync
 */
import { readdir, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { parseStudioDocument, serializeStudioDocument } from '../pur-kernel/index.ts'
import type { PurElement } from '../pur-kernel/index.ts'
import { attachmentFolderFor, rewriteAttachmentRef } from './pur-attachments.ts'
import type { VaultFiles } from './files.ts'

/** Whether a vault path names a canvas document. */
export function isPurCanvasPath(path: string): boolean {
  return /\.PurStudio$/i.test(path)
}

/** Outcome of following a canvas' attachment folder to a new canvas path. */
export interface CanvasAttachmentSync {
  /** Whether any attachment folder or document reference changed. */
  readonly changed: boolean
  /** Path of the attachment folder after the change, when one exists. */
  readonly folder: string | undefined
  /** Whether the document references were rewritten. */
  readonly rewritten: boolean
}

/**
 * Move or rename the attachment folder of one canvas and rewrite its document
 * references. Call after the canvas document moved to `to`; the document at
 * `to` is the one whose references are rewritten.
 * @param files - root-confined vault file access.
 * @param from - canvas document path before the change.
 * @param to - canvas document path after the change.
 * @returns which folder and document references changed.
 */
export async function relocateCanvasAttachments(
  files: VaultFiles,
  from: string,
  to: string,
): Promise<CanvasAttachmentSync> {
  if (!isPurCanvasPath(from) || !isPurCanvasPath(to)) return { changed: false, folder: undefined, rewritten: false }
  const oldFolder = attachmentFolderFor(from)
  const newFolder = attachmentFolderFor(to)
  if (oldFolder === newFolder) return { changed: false, folder: await existingFolder(files, newFolder), rewritten: false }

  const nameRewrites = new Map<string, string>()
  let movedFolder: string | undefined
  if (await files.exists(oldFolder)) {
    movedFolder = newFolder
    if (await files.exists(newFolder)) {
      // Destination already holds another canvas' pictures (or leftovers):
      // merge without overwriting, giving every colliding file a fresh name.
      await mergeFolder(files, oldFolder, newFolder, nameRewrites)
    } else {
      await files.mkdir(parentDir(newFolder))
      await files.move(oldFolder, newFolder)
    }
  }
  if (!(await files.exists(newFolder))) {
    // A canvas with pictures still at the `附件/` root gets its own folder on
    // rename, so the next picture lands under the new name even when no old
    // folder existed to carry over.
    await files.mkdir(newFolder)
  }
  const rewritten = await rewriteDocumentRefs(files, to, oldFolder, newFolder, nameRewrites)
  return { changed: movedFolder !== undefined || rewritten, folder: newFolder, rewritten }
}

/**
 * Rewrite every `original` and `thumb` path that points into the old attachment
 * folder, in place inside one canvas document.
 * @param files - root-confined vault file access.
 * @param documentPath - canvas document path holding the references.
 * @param oldFolder - old attachment folder relative to the vault root.
 * @param newFolder - new attachment folder relative to the vault root.
 * @param nameRewrites - local-name rewrites from a colliding merge.
 * @returns whether the document changed.
 */
export async function rewriteDocumentRefs(
  files: VaultFiles,
  documentPath: string,
  oldFolder: string,
  newFolder: string,
  nameRewrites: ReadonlyMap<string, string> = new Map(),
): Promise<boolean> {
  let document: ReturnType<typeof parseStudioDocument>
  try {
    document = parseStudioDocument(await files.readText(documentPath))
  } catch {
    // A missing or malformed canvas keeps its bytes; the folder move still happened.
    return false
  }
  let changed = false
  const visit = (elements: readonly PurElement[]): void => {
    for (const element of elements) {
      if (element.type === 'group') {
        visit(element.children)
        continue
      }
      if (element.type !== 'image') continue
      const original = rewriteAttachmentRef(element.original, oldFolder, newFolder, nameRewrites)
      if (original.changed) {
        element.original = original.value
        changed = true
      }
      if (typeof element.thumb === 'string' && element.thumb !== '') {
        const thumb = rewriteAttachmentRef(element.thumb, oldFolder, newFolder, nameRewrites)
        if (thumb.changed) {
          element.thumb = thumb.value
          changed = true
        }
      }
    }
  }
  visit(document.elements)
  if (!changed) return false
  await files.writeText(documentPath, serializeStudioDocument(document))
  return true
}

/**
 * Move the contents of one folder into another without overwriting anything.
 * @param files - root-confined vault file access.
 * @param from - source folder.
 * @param to - destination folder (already exists).
 * @param renames - filled with source-local to destination-local names for colliding files.
 */
async function mergeFolder(
  files: VaultFiles,
  from: string,
  to: string,
  renames: Map<string, string>,
): Promise<void> {
  for (const entry of await listFolder(files, from)) {
    await mergeEntry(files, from, to, entry, renames)
  }
  // A directory left non-empty by a concurrent writer stays.
  await rmdir(files.absolute(from)).catch(() => undefined)
}

/** One file or sub-folder below the attachment folder. */
interface FolderEntry {
  /** Path relative to the folder root, with `/` separators. */
  readonly relative: string
  /** Whether it is a directory. */
  readonly directory: boolean
}

/**
 * List every file and directory below one folder, recursively.
 * @param files - root-confined vault file access.
 * @param folder - vault-relative folder path.
 * @returns entries relative to `folder`, directories included.
 */
async function listFolder(files: VaultFiles, folder: string): Promise<readonly FolderEntry[]> {
  const out: FolderEntry[] = []
  const walk = async (directory: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
      if (entry.isDirectory()) {
        await walk(join(directory, entry.name), relative)
        out.push({ relative, directory: true })
      } else {
        out.push({ relative, directory: false })
      }
    }
  }
  await walk(files.absolute(folder), '')
  return out
}

/**
 * Move one entry from a source folder into a destination folder, picking a
 * numbered suffix when the destination already holds a file of that name.
 * @param files - root-confined vault file access.
 * @param from - source folder root.
 * @param to - destination folder root.
 * @param entry - entry relative to `from`.
 * @param renames - records source-local to destination-local names for colliding files.
 */
async function mergeEntry(
  files: VaultFiles,
  from: string,
  to: string,
  entry: FolderEntry,
  renames: Map<string, string>,
): Promise<void> {
  if (entry.directory) {
    await files.mkdir(`${to}/${entry.relative}`)
    return
  }
  const slash = entry.relative.lastIndexOf('/')
  const dir = slash < 0 ? '' : entry.relative.slice(0, slash)
  const base = slash < 0 ? entry.relative : entry.relative.slice(slash + 1)
  const destinationDir = dir === '' ? to : `${to}/${dir}`
  await files.mkdir(destinationDir)
  const targetName = await freeFileName(files, destinationDir, base)
  await files.move(`${from}/${entry.relative}`, `${destinationDir}/${targetName}`)
  renames.set(entry.relative, dir === '' ? targetName : `${dir}/${targetName}`)
}

/**
 * Pick a destination file name that does not collide with an existing file,
 * trying `-2`, `-3`, and so on before the extension.
 * @param files - root-confined vault file access.
 * @param folder - destination folder.
 * @param base - original file name.
 * @returns a free file name.
 */
async function freeFileName(files: VaultFiles, folder: string, base: string): Promise<string> {
  if (!(await files.exists(`${folder}/${base}`))) return base
  const dot = base.lastIndexOf('.')
  const stem = dot <= 0 ? base : base.slice(0, dot)
  const extension = dot <= 0 ? '' : base.slice(dot)
  for (let index = 2; index <= 10_000; index += 1) {
    const candidate = `${stem}-${index}${extension}`
    if (!(await files.exists(`${folder}/${candidate}`))) return candidate
  }
  return `${stem}-${Date.now()}${extension}`
}

/**
 * Parent folder of a vault-relative path, or an empty string at the root.
 * @param path - vault-relative path.
 * @returns the folder part.
 */
function parentDir(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash <= 0 ? '' : path.slice(0, slash)
}

/**
 * The folder itself when it exists, else undefined.
 * @param files - root-confined vault file access.
 * @param folder - vault-relative folder path.
 * @returns the folder path, or undefined.
 */
async function existingFolder(files: VaultFiles, folder: string): Promise<string | undefined> {
  return (await files.exists(folder)) ? folder : undefined
}

/**
 * Move a deleted canvas' attachment folder into `.trash`. Reuses the vault
 * trash conventions so the pictures stay recoverable.
 * @param files - root-confined vault file access.
 * @param canvasPath - vault-relative `.PurStudio` path that was deleted.
 * @returns the trash path, or undefined when the canvas had no attachment folder.
 */
export async function trashCanvasAttachments(files: VaultFiles, canvasPath: string): Promise<string | undefined> {
  if (!isPurCanvasPath(canvasPath)) return undefined
  const folder = attachmentFolderFor(canvasPath)
  if (!(await files.exists(folder))) return undefined
  return files.moveToTrash(folder)
}
