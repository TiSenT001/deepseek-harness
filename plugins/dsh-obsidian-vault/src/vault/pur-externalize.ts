/**
 * Move the pictures a canvas keeps inline or in the plugin's legacy asset
 * folder into the vault's `附件/` folder (the canvas' own sub-folder when the
 * migrator stores there). Old documents store every picture as a base64
 * `dataURL`, and intermediate ones reference `.data/images/` through
 * `pur-asset:<id>`; both kinds become real vault paths so the document keeps
 * only layout and Obsidian can open every image.
 * @module dsh-obsidian-vault/vault/pur-externalize
 */
import { parseStudioDocument, serializeStudioDocument } from '../pur-kernel/index.ts'
import type { PurElement } from '../pur-kernel/index.ts'
import { decodeImageDataUrl, imageStemOf } from './pur-attachments.ts'
import { PUR_ASSET_SCHEME, purAssetId } from './pur-store.ts'

/** What one externalization pass changed. */
export interface ExternalizeResult {
  /** Elements rewritten to vault attachment paths. */
  readonly replaced: number
  /** Document characters before and after. */
  readonly before: number
  readonly after: number
  /** Backup written beside the document; empty when nothing changed. */
  readonly backup: string
  /** Inline image fields (`dataURL` and `thumb`) moved into `附件/`. */
  readonly inline: number
  /** Legacy `pur-asset:` fields moved into `附件/`. */
  readonly assets: number
  /** References whose bytes could not be read or stored; they were left untouched. */
  readonly unresolved: number
}

/** Document access, root-confined by `VaultFiles`. */
export interface PurDocumentStore {
  /** @param path - vault-relative path. @returns the text, or undefined when absent. */
  readText(path: string): Promise<string | undefined>
  /** @param path - vault-relative path. @param text - content to write. */
  writeText(path: string, text: string): Promise<void>
  /** @param path - vault-relative path. @returns whether a file exists, for picking a free backup name. */
  exists?(path: string): Promise<boolean>
}

/** Where an externalization pass stores bytes and reads legacy plugin assets. */
export interface PurImageMigrator {
  /**
   * Store one picture's bytes.
   * @param name - source name or title used for the readable file name.
   * @param bytes - picture bytes.
   * @returns the vault-relative path, or undefined when the picture cannot be stored.
   */
  store(name: string, bytes: Uint8Array): Promise<string | undefined>
  /**
   * Read one legacy plugin asset referenced by `pur-asset:<id>`.
   * @param id - asset id without the scheme.
   * @returns the bytes, or undefined when the asset is gone.
   */
  readLegacyAsset(id: string): Promise<Uint8Array | undefined>
}

/** Counters one pass carries through the recursive walk. */
interface MigrationCounts {
  inline: number
  assets: number
  unresolved: number
}

/**
 * Externalize every inline picture and legacy asset of one canvas document.
 * @param migrator - attachment writer and legacy asset reader.
 * @param store - document access.
 * @param path - vault-relative `.PurStudio` path.
 * @returns the change report, or undefined when the document cannot be read.
 */
export async function externalizeCanvas(
  migrator: PurImageMigrator,
  store: PurDocumentStore,
  path: string,
): Promise<ExternalizeResult | undefined> {
  const text = await store.readText(path)
  if (text === undefined) return undefined
  const document = parseStudioDocument(text)
  const counts: MigrationCounts = { inline: 0, assets: 0, unresolved: 0 }
  const replaced = await externalizeElements(migrator, document.elements, counts)
  if (replaced === 0) {
    return { replaced: 0, before: text.length, after: text.length, backup: '', ...counts }
  }
  const backup = await backupPathOf(store, path)
  await store.writeText(backup, text)
  const next = serializeStudioDocument({ elements: document.elements, viewState: document.viewState })
  await store.writeText(path, next)
  return { replaced, before: text.length, after: next.length, backup, ...counts }
}

/**
 * Rewrite the pictures of one element list, recursing into groups.
 * @param migrator - attachment writer and legacy asset reader.
 * @param elements - the element tree, mutated in place.
 * @param counts - shared counters, updated in place.
 * @returns how many elements changed.
 */
async function externalizeElements(
  migrator: PurImageMigrator,
  elements: PurElement[],
  counts: MigrationCounts,
): Promise<number> {
  let replaced = 0
  for (const element of elements) {
    if (element.type === 'group') {
      replaced += await externalizeElements(migrator, element.children, counts)
      continue
    }
    if (element.type !== 'image') continue
    if (await externalizeImage(migrator, element, counts)) replaced += 1
  }
  return replaced
}

/**
 * Move one image element's original and thumbnail into the vault.
 * @param migrator - attachment writer and legacy asset reader.
 * @param element - the image element, mutated in place.
 * @param counts - shared counters, updated in place.
 * @returns whether any reference changed.
 */
async function externalizeImage(
  migrator: PurImageMigrator,
  element: Extract<PurElement, { type: 'image' }>,
  counts: MigrationCounts,
): Promise<boolean> {
  let changed = false
  const preferred = preferredName(element)
  const original = element.original
  const inline = element.dataURL !== undefined && element.dataURL.startsWith('data:') ? element.dataURL : undefined
  const legacyOriginalId = original.startsWith(PUR_ASSET_SCHEME) ? purAssetId(original) : undefined
  let originalResolved = false

  if (inline !== undefined) {
    const decoded = decodeImageDataUrl(inline)
    if (decoded !== undefined) {
      const stored = await migrator.store(`${imageStemOf(preferred)}.${decoded.extension}`, decoded.bytes)
      if (stored !== undefined) {
        element.original = stored
        delete element.dataURL
        counts.inline += 1
        changed = true
        originalResolved = true
      }
    }
  }
  if (!originalResolved && legacyOriginalId !== undefined) {
    const bytes = await migrator.readLegacyAsset(legacyOriginalId)
    if (bytes !== undefined && bytes.byteLength > 0) {
      // Keep the legacy asset id in the file name so note references written
      // before migration (`pur-asset:<id>`) still name the same picture.
      const stored = await migrator.store(legacyOriginalId, bytes)
      if (stored !== undefined) {
        element.original = stored
        if (inline !== undefined) delete element.dataURL
        counts.assets += 1
        changed = true
        originalResolved = true
      }
    }
  }
  if (!originalResolved && (inline !== undefined || legacyOriginalId !== undefined)) counts.unresolved += 1

  const thumb = element.thumb
  if (thumb !== undefined && thumb !== '') {
    const thumbStem = `${imageStemOf(legacyOriginalId ?? preferred)}-thumb`
    if (thumb.startsWith('data:')) {
      const decoded = decodeImageDataUrl(thumb)
      const stored = decoded === undefined
        ? undefined
        : await migrator.store(`${thumbStem}.${decoded.extension}`, decoded.bytes)
      if (stored === undefined) counts.unresolved += 1
      else {
        element.thumb = stored
        counts.inline += 1
        changed = true
      }
    } else if (thumb.startsWith(PUR_ASSET_SCHEME)) {
      const id = purAssetId(thumb)
      const bytes = await migrator.readLegacyAsset(id)
      const stored = bytes === undefined || bytes.byteLength === 0
        ? undefined
        : await migrator.store(id, bytes)
      if (stored === undefined) counts.unresolved += 1
      else {
        element.thumb = stored
        counts.assets += 1
        changed = true
      }
    }
  }
  return changed
}

/**
 * Pick the readable name stored beside the content hash.
 * @param element - image element whose references are being migrated.
 * @returns a vault path or title when one is usable, otherwise `image.png`.
 */
function preferredName(element: Extract<PurElement, { type: 'image' }>): string {
  const original = element.original
  if (
    original !== ''
    && !original.startsWith(PUR_ASSET_SCHEME)
    && !original.startsWith('data:')
    && !/^https?:\/\//i.test(original)
  ) return original
  const title = element.title?.trim() ?? ''
  return title !== '' ? title : 'image.png'
}

/**
 * Pick a backup path that does not overwrite an earlier migration backup.
 * @param store - document access; reports existing files when it can.
 * @param path - vault-relative document path.
 * @returns `.bak`, `.bak2`, and so on.
 */
async function backupPathOf(store: PurDocumentStore, path: string): Promise<string> {
  const first = `${path}.bak`
  if (store.exists === undefined) return first
  if (!(await store.exists(first))) return first
  for (let index = 2; index <= 100; index += 1) {
    const candidate = `${path}.bak${index}`
    if (!(await store.exists(candidate))) return candidate
  }
  return `${path}.bak-${Date.now()}`
}
