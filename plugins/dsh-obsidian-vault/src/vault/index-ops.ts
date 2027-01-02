/**
 * Entry lifecycle operations: rename, trash, move and folder creation. Each
 * mutates the vault through {@link VaultFiles} and rescans afterwards.
 * @module dsh-obsidian-vault/vault/index-ops
 */
import { readdir } from 'node:fs/promises'
import type { BacklinkDto } from '../protocol.ts'
import type { NoteEntry } from './entry.ts'
import type { VaultFiles } from './files.ts'
import { moveEntry, type MoveOutcome } from './move.ts'
import { relocateCanvasAttachments, trashCanvasAttachments } from './pur-attachment-sync.ts'
import type { LinkResolver } from './resolver.ts'

/** What the entry operations need from the index. */
export interface OpsContext {
  /** The vault file helper bound to the current root. */
  readonly files: VaultFiles
  /** Indexed notes. */
  readonly notes: Map<string, NoteEntry>
  /** Backlink index, rewritten by moves. */
  readonly backlinks: Map<string, BacklinkDto[]>
  /** Link resolver, rewritten by moves. */
  readonly resolver: LinkResolver | undefined
  /** Rescan after the operation. @returns completion. */
  refresh(): Promise<void>
}

/**
 * Rename one entry in place, rewriting links like a same-folder move so
 * existing `[[links]]` keep resolving. Conflicts reject instead of overwriting
 * the target.
 * @param ctx - index state and services.
 * @param path - vault-relative path.
 * @param name - new file name (no separators).
 */
export async function renameEntry(ctx: OpsContext, path: string, name: string): Promise<void> {
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed === '.' || trimmed === '..'
    || trimmed.includes('/') || trimmed.includes('\\')) {
    throw new Error(`invalid name: ${name}`)
  }
  const slash = path.lastIndexOf('/')
  const to = slash === -1 ? trimmed : `${path.slice(0, slash)}/${trimmed}`
  if (to === path) return
  await moveEntryTo(ctx, path, to)
}

/**
 * Move one entry to `.trash`, then rescan.
 * @param ctx - index state and services.
 * @param path - vault-relative path.
 * @returns the trash path.
 */
export async function removeEntry(ctx: OpsContext, path: string): Promise<string> {
  const trashed = await ctx.files.moveToTrash(path)
  // A deleted canvas takes its attachment folder to .trash too; other entries
  // have no attachment folder of their own.
  await trashCanvasAttachments(ctx.files, path)
  await ctx.refresh()
  return trashed
}

/**
 * Move a note or folder, rewriting links that pointed at the old path. A folder
 * move rewrites links to every descendant note as well.
 * @param ctx - index state and services.
 * @param from - current vault-relative path.
 * @param to - destination vault-relative path.
 * @returns the moved path, rewritten notes, and the trash backup.
 */
export async function moveEntryTo(ctx: OpsContext, from: string, to: string): Promise<MoveOutcome> {
  const outcome = await moveEntry({
    files: ctx.files,
    notes: ctx.notes,
    backlinks: ctx.backlinks,
    resolver: ctx.resolver,
  }, from, to)
  // A canvas carries its `附件/<画布名>/` folder along and its document
  // references follow the new name; a folder move that contains canvases
  // handles every canvas file below it.
  for (const canvas of await movedCanvasPaths(ctx.files, from, outcome.moved)) {
    await relocateCanvasAttachments(ctx.files, canvas.from, canvas.to)
  }
  await ctx.refresh()
  return outcome
}

/**
 * Canvas documents a move carried along: the moved file itself when it is a
 * canvas, or every canvas below a moved folder.
 * @param files - vault file access over the new paths.
 * @param from - path before the move.
 * @param moved - path the moved entry actually landed at.
 * @returns old and new pairs for each moved canvas document.
 */
async function movedCanvasPaths(
  files: VaultFiles,
  from: string,
  moved: string,
): Promise<readonly { readonly from: string; readonly to: string }[]> {
  const pairs: Array<{ readonly from: string; readonly to: string }> = []
  const walk = async (oldPath: string, newPath: string): Promise<void> => {
    if (/\.PurStudio$/i.test(newPath)) {
      pairs.push({ from: oldPath, to: newPath })
      return
    }
    const entries = await readdir(files.absolute(newPath), { withFileTypes: true }).catch(() => undefined)
    if (entries === undefined) return
    for (const entry of entries) {
      if (entry.isDirectory()) {
        await walk(`${oldPath}/${entry.name}`, `${newPath}/${entry.name}`)
      } else if (/\.PurStudio$/i.test(entry.name)) {
        pairs.push({ from: `${oldPath}/${entry.name}`, to: `${newPath}/${entry.name}` })
      }
    }
  }
  await walk(from, moved)
  return pairs
}

/**
 * Create a folder, then rescan.
 * @param ctx - index state and services.
 * @param path - vault-relative folder path.
 */
export async function makeFolderIn(ctx: OpsContext, path: string): Promise<void> {
  await ctx.files.mkdir(path)
  await ctx.refresh()
}
