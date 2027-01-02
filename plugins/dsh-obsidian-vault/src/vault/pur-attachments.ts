/**
 * Canvas pictures stored inside the vault's root `附件/` folder, grouped by the
 * canvas that owns them.
 *
 * A canvas element carries a vault-relative path such as
 * `附件/方案/1a2b3c4d-pinterest_297.jpg`: the folder names the owning canvas
 * (its file stem), the leading hash makes the file name content addressed, and
 * the path is a normal Obsidian attachment that the vault can open, back up,
 * and sync. The same bytes and source name in one folder reuse one file;
 * different bytes that sanitize to the same name get a `-2`, `-3` suffix.
 * Canvases created before this layout keep their files directly under `附件/`;
 * those references stay readable and no automatic migration runs.
 * @module dsh-obsidian-vault/vault/pur-attachments
 */
import { createHash } from 'node:crypto'
import { attachmentName } from '../pur-kernel/index.ts'
import type { VaultFiles } from './files.ts'

/** Vault folder every canvas picture lands under, one sub-folder per canvas. */
export const PUR_ATTACHMENT_DIR = '附件'

/** How many colliding names one store call tries before giving up. */
const MAX_NAME_ATTEMPTS = 100

/** Image formats accepted for canvas storage, keyed by their MIME type. */
const IMAGE_EXTENSIONS_BY_MIME: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/avif': 'avif',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/tiff': 'tiff',
}

/** Known image extensions, normalized to the spelling the store writes. */
const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  png: 'png',
  jpg: 'jpg',
  jpeg: 'jpg',
  gif: 'gif',
  webp: 'webp',
  svg: 'svg',
  bmp: 'bmp',
  avif: 'avif',
  ico: 'ico',
  tif: 'tiff',
  tiff: 'tiff',
}

/** One decoded base64 image data URL. */
export interface DecodedImage {
  /** Raw image bytes. */
  readonly bytes: Uint8Array
  /** Canonical extension for the MIME type, without the dot. */
  readonly extension: string
}

/**
 * Decode one base64 image data URL.
 * @param dataUrl - `data:image/...;base64,...` text.
 * @returns the bytes and extension, or undefined for a non-image, non-base64, or empty payload.
 */
export function decodeImageDataUrl(dataUrl: string): DecodedImage | undefined {
  if (!dataUrl.startsWith('data:')) return undefined
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return undefined
  const parameters = dataUrl.slice(5, comma).split(';')
  if ((parameters.pop() ?? '').trim().toLowerCase() !== 'base64') return undefined
  const mime = (parameters[0] ?? '').trim().toLowerCase()
  const extension = IMAGE_EXTENSIONS_BY_MIME[mime]
  if (extension === undefined) return undefined
  const payload = dataUrl.slice(comma + 1).replace(/\s+/g, '')
  if (payload.length === 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) return undefined
  const bytes = Buffer.from(payload, 'base64')
  if (bytes.byteLength === 0) return undefined
  return { bytes, extension }
}

/**
 * Known image extension of a file name or reference, normalized.
 * @param name - file name, path, or legacy asset id.
 * @returns the canonical extension without a dot, or undefined when the name has none.
 */
export function imageExtensionOfName(name: string): string | undefined {
  return IMAGE_EXTENSIONS[rawExtensionOf(name) ?? ''] ?? undefined
}

/**
 * Readable stem of a source file name, without folders or a known image
 * extension. Trailing dots and spaces are dropped so a Windows path stays valid.
 * @param name - source file name, path, or title.
 * @returns the stem, or `image` when nothing addressable remains.
 */
export function imageStemOf(name: string): string {
  const normalized = name.replace(/\\/g, '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1).trim()
  if (base === '') return 'image'
  const extension = rawExtensionOf(base)
  const withoutExtension = extension !== undefined && IMAGE_EXTENSIONS[extension] !== undefined
    ? base.slice(0, base.length - extension.length - 1)
    : base
  const stem = withoutExtension.replace(/[.\s]+$/g, '')
  return stem === '' ? 'image' : stem
}

/**
 * Attachment folder for one canvas: `附件/<画布名>`, or the `附件/` root when no
 * canvas name is known.
 * @param canvas - canvas name or `.PurStudio` path; empty or whitespace falls back to the root.
 * @returns the vault-relative folder, without a trailing slash.
 */
export function attachmentFolderFor(canvas: string | undefined): string {
  const folder = canvasFolderName(canvas ?? '')
  return folder === '' ? PUR_ATTACHMENT_DIR : `${PUR_ATTACHMENT_DIR}/${folder}`
}

/**
 * Folder-safe name of one canvas: the file stem of a canvas name or path, kept
 * verbatim (case preserved) with characters a vault folder cannot hold replaced
 * by `_`. A value that carries no addressable characters degrades to the
 * `附件/` root rather than inventing a folder name.
 * @param canvas - canvas name or `.PurStudio` path, or a bare attachment folder name.
 * @returns the folder name, or an empty string when nothing usable remains.
 */
export function canvasFolderName(canvas: string): string {
  const normalized = canvas.replace(/\\/g, '/').trim()
  if (normalized === '') return ''
  // A name already addressed as a folder under 附件/ names that folder.
  const prefix = `${PUR_ATTACHMENT_DIR}/`
  const withoutPrefix = normalized.startsWith(prefix) ? normalized.slice(prefix.length).replace(/\/+$/, '') : normalized
  const base = withoutPrefix.slice(withoutPrefix.lastIndexOf('/') + 1).replace(/\.PurStudio$/i, '').trim()
  const sanitized = base.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_').trim()
  if (sanitized === '' || /^\.+$/.test(sanitized)) return ''
  return sanitized
}

/** A reference to one stored attachment whose prefix and local name are known. */
export interface AttachmentRefRewrite {
  /** The rewritten vault-relative path. */
  readonly value: string
  /** Whether the input pointed into the old canvas folder. */
  readonly changed: boolean
}

/**
 * Move one reference from a canvas' old attachment folder to its new one.
 * @param value - element `original` or `thumb`, a vault-relative path or any other reference.
 * @param oldFolder - old attachment folder relative to the vault root, such as `附件/旧名`.
 * @param newFolder - replacement attachment folder relative to the vault root.
 * @param nameRewrites - local-name rewrites for files that had to be renamed to avoid a collision.
 * @returns the new value, or the input unchanged when it did not point at `oldFolder`.
 */
export function rewriteAttachmentRef(
  value: string,
  oldFolder: string,
  newFolder: string,
  nameRewrites: ReadonlyMap<string, string>,
): AttachmentRefRewrite {
  const prefix = `${oldFolder}/`
  if (!value.startsWith(prefix)) return { value, changed: false }
  const local = value.slice(prefix.length)
  const mapped = nameRewrites.get(local) ?? local
  return { value: `${newFolder}/${mapped}`, changed: true }
}

/**
 * Store one picture's bytes under the vault's `附件/` folder or one canvas'
 * sub-folder.
 * @param files - root-confined vault file access.
 * @param name - source file name or title; its readable stem names the attachment.
 * @param bytes - picture bytes.
 * @param folder - attachment folder relative to the vault root, such as `附件/方案`; defaults to `附件/`.
 * @returns the vault-relative path, or undefined when the bytes and name carry no known image type.
 */
export async function storeVaultBytes(
  files: VaultFiles,
  name: string,
  bytes: Uint8Array,
  folder: string = PUR_ATTACHMENT_DIR,
): Promise<string | undefined> {
  if (bytes.byteLength === 0) return undefined
  const extension = extensionFromBytes(bytes) ?? imageExtensionOfName(name)
  if (extension === undefined) return undefined
  const stem = imageStemOf(name)
  const digest = createHash('sha256').update(bytes).digest('hex')
  const directory = normalizeAttachmentFolder(folder)
  for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt += 1) {
    const base = attempt === 1 ? `${stem}.${extension}` : `${stem}-${attempt}.${extension}`
    const relativePath = `${directory}/${attachmentName(base, digest)}`
    const existing = await files.readBytes(relativePath).catch(() => undefined)
    if (existing === undefined) {
      await files.writeBytes(relativePath, bytes)
      return relativePath
    }
    if (sameBytes(existing, bytes)) return relativePath
  }
  return undefined
}

/**
 * Store one base64 image data URL under the vault's `附件/` folder or one
 * canvas' sub-folder.
 * @param files - root-confined vault file access.
 * @param name - source file name or title; its readable stem names the attachment.
 * @param dataUrl - image as a base64 data URL.
 * @param folder - attachment folder relative to the vault root; defaults to `附件/`.
 * @returns the vault-relative path, or undefined when the payload is not a supported image data URL.
 */
export async function storeVaultDataUrl(
  files: VaultFiles,
  name: string,
  dataUrl: string,
  folder: string = PUR_ATTACHMENT_DIR,
): Promise<string | undefined> {
  const decoded = decodeImageDataUrl(dataUrl)
  if (decoded === undefined) return undefined
  return storeVaultBytes(files, `${imageStemOf(name)}.${decoded.extension}`, decoded.bytes, folder)
}

/**
 * Normalize an attachment folder argument: keep a valid `附件/...` folder, drop
 * path escapes and outer slashes, and fall back to the `附件/` root when empty.
 * @param folder - caller-supplied folder relative to the vault root.
 * @returns a folder path without a trailing slash.
 */
function normalizeAttachmentFolder(folder: string): string {
  const normalized = folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
  const segments = normalized.split('/').filter(segment => segment.length > 0)
  if (segments.length === 0 || segments.some(segment => segment === '..' || segment === '.' || segment === '')) {
    return PUR_ATTACHMENT_DIR
  }
  return segments.join('/')
}

/** Lowercase extension the raw name ends with, without validating it. */
function rawExtensionOf(name: string): string | undefined {
  const normalized = name.replace(/\\/g, '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1)
  const match = /\.([A-Za-z0-9]{1,8})$/.exec(base)
  return match?.[1]?.toLowerCase()
}

/** Whether two byte views carry identical content. */
function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false
  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) return false
  }
  return true
}

/** Image extension sniffed from magic bytes, or undefined when the payload is not a known bitmap. */
function extensionFromBytes(bytes: Uint8Array): string | undefined {
  const at = (offset: number): number => bytes[offset] ?? -1
  const startsWith = (...signature: readonly number[]): boolean =>
    signature.every((value, index) => at(index) === value)
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png'
  if (startsWith(0xff, 0xd8, 0xff)) return 'jpg'
  if (startsWith(0x47, 0x49, 0x46, 0x38)) return 'gif'
  if (startsWith(0x42, 0x4d)) return 'bmp'
  if (startsWith(0x00, 0x00, 0x01, 0x00)) return 'ico'
  if (startsWith(0x49, 0x49, 0x2a, 0x00) || startsWith(0x4d, 0x4d, 0x00, 0x2a)) return 'tiff'
  if (
    startsWith(0x52, 0x49, 0x46, 0x46)
    && at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50
  ) return 'webp'
  if (
    at(4) === 0x66 && at(5) === 0x74 && at(6) === 0x79 && at(7) === 0x70
    && ((at(8) === 0x61 && at(9) === 0x76 && at(10) === 0x69 && at(11) === 0x66)
      || (at(8) === 0x61 && at(9) === 0x76 && at(10) === 0x69 && at(11) === 0x73))
  ) return 'avif'
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.byteLength, 512))).toLowerCase()
  return head.includes('<svg') ? 'svg' : undefined
}
