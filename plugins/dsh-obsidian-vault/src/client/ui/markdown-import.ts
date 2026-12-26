/**
 * Markdown import logic: file-name cleanup, case-insensitive collision
 * suffixes, encoding fallback, race-safe batch writes through injected vault
 * calls, and the request bus that lets menus and commands open the explorer's
 * dialog.
 * @module dsh-obsidian-vault/client/ui/markdown-import
 */
import type { TreeNodeDto } from '../../protocol.ts'

/** File extensions the importer accepts. */
export const MARKDOWN_IMPORT_EXTENSIONS: readonly string[] = ['.md', '.markdown']

/** Byte limit used when the Host settings cannot be read; matches the Host default. */
export const DEFAULT_MARKDOWN_IMPORT_MAX_BYTES = 2 * 1024 * 1024

/** Times one file tries the next suffix when `createNote` refuses a path. */
export const DEFAULT_MARKDOWN_CREATE_ATTEMPTS = 8

/** Stem used when a file name has no usable characters left. */
export const DEFAULT_MARKDOWN_FALLBACK_NAME = '未命名笔记'

/** Longest stem kept before the `.md` tail, leaving room for a suffix. */
export const MAX_MARKDOWN_STEM_LENGTH = 80

/** Encoding used to read one imported file. */
export type MarkdownImportEncoding = 'utf-8' | 'gb18030' | 'gbk'

/** One local file handed to the importer. */
export interface MarkdownImportFile {
  /** Original local file name. */
  readonly name: string
  /** Raw file bytes. */
  readonly bytes: Uint8Array
}

/** Reason one file was not imported. */
export type MarkdownImportFailureCode = 'unsupported' | 'too-large' | 'decode' | 'create' | 'save' | 'read'

/** On-disk state of one candidate path, reported by {@link MarkdownImportDeps.probePath}. */
export type MarkdownPathState =
  | { readonly kind: 'absent' }
  | { readonly kind: 'empty'; readonly mtime?: number }
  | { readonly kind: 'content'; readonly mtime?: number }

/** One file written into the vault. */
export interface MarkdownImportSuccess {
  /** Position in the input array. */
  readonly sourceIndex: number
  /** Original local file name. */
  readonly sourceName: string
  /** Vault-relative path that was written. */
  readonly path: string
  /** Source byte length. */
  readonly size: number
  /** The decoded text was empty; the file was still created. */
  readonly empty: boolean
  /** Encoding the bytes were decoded with. */
  readonly encoding: MarkdownImportEncoding
  /** An existing path forced a collision suffix. */
  readonly renamed: boolean
}

/** One file that could not be imported. */
export interface MarkdownImportFailure {
  /** Position in the input array. */
  readonly sourceIndex: number
  /** Original local file name. */
  readonly sourceName: string
  /** Failure reason. */
  readonly code: MarkdownImportFailureCode
  /** Host or transport error text for create/save/read failures. */
  readonly detail?: string
  /** A created empty file was not removed: deletion failed, cleanup was skipped because the file became non-empty, or its state could not be confirmed. */
  readonly cleanupFailed?: boolean
}

/** Outcome of one import batch, split by file. */
export interface MarkdownImportResult {
  /** Files written into the vault. */
  readonly succeeded: readonly MarkdownImportSuccess[]
  /** Files that failed; their paths are not left in the vault unless `cleanupFailed`. */
  readonly failed: readonly MarkdownImportFailure[]
}

/** Vault calls the importer makes; the dialog passes the real API, tests pass fakes. */
export interface MarkdownImportDeps {
  /** Paths already present in the vault tree. */
  readonly existingPaths: Iterable<string>
  /**
   * Read one candidate path from the vault (the dialog uses `fetchFile`).
   * Resolve `absent` only when the path does not exist on disk; other read
   * failures must reject so the importer reports the file instead of writing.
   */
  readonly probePath: (path: string) => Promise<MarkdownPathState>
  /** Create an empty note; resolves false when the Host refuses the path. */
  readonly createNote: (path: string) => Promise<boolean>
  /**
   * Write the decoded text into the created note. `baseMtime` is the empty
   * file's mtime so the Host rejects the write when the file changed since the
   * probe (409).
   */
  readonly saveNote: (path: string, content: string, baseMtime?: number) => Promise<unknown>
  /** Remove a still-empty note after a failed save. */
  readonly deleteEntry: (path: string) => Promise<void>
  /** Per-file byte limit; defaults to {@link DEFAULT_MARKDOWN_IMPORT_MAX_BYTES}. */
  readonly maxBytes?: number
  /** Collision attempts per file; defaults to {@link DEFAULT_MARKDOWN_CREATE_ATTEMPTS}. */
  readonly maxCreateAttempts?: number
  /** Stem used when a name has no usable characters; defaults to {@link DEFAULT_MARKDOWN_FALLBACK_NAME}. */
  readonly fallbackName?: string
  /** Decoder constructor used for encoding fallback; defaults to the global `TextDecoder`. */
  readonly decoder?: typeof TextDecoder
  /** Called after each file finishes with the completed count. */
  readonly onProgress?: (done: number, total: number) => void
}

/** Decoded file text and how it was obtained. */
export interface DecodedMarkdown {
  /** Body with a leading BOM removed and line endings normalized to `\n`. */
  readonly text: string
  /** Encoding that decoded the bytes. */
  readonly encoding: MarkdownImportEncoding
  /** A UTF-8 byte-order mark was present and removed. */
  readonly hadBom: boolean
}

/** Decode options for {@link decodeMarkdownBytes}. */
export interface MarkdownDecodeOptions {
  /** Decoder constructor override; defaults to the global `TextDecoder`. */
  readonly decoder?: typeof TextDecoder
}

/** Thrown when bytes decode as neither UTF-8 nor GB18030/GBK. */
export class MarkdownDecodeError extends Error {
  constructor(message = 'markdown file could not be decoded') {
    super(message)
    this.name = 'MarkdownDecodeError'
  }
}

/** One mounted explorer that can open the import dialog. */
export interface MarkdownImportTarget {
  /** Open the dialog with the given target folder; `''` is the vault root. */
  readonly open: (folder: string) => void
  /** Whether this target is currently on screen; visible targets win requests. */
  readonly visible?: () => boolean
}

const importTargets = new Set<MarkdownImportTarget>()

/**
 * Register an explorer as a receiver for {@link requestMarkdownImport}.
 * @param target - opener and optional visibility check.
 * @returns a disposer that unregisters the target.
 */
export function subscribeMarkdownImport(target: MarkdownImportTarget): () => void {
  importTargets.add(target)
  return () => {
    importTargets.delete(target)
  }
}

/**
 * Open the import dialog in a subscribed explorer. Visible targets are
 * preferred, most recently registered first; with none visible the most
 * recently registered target is used.
 * @param folder - target folder path; `''` is the vault root.
 * @returns true when a target took the request.
 */
export function requestMarkdownImport(folder: string): boolean {
  const ordered = [...importTargets].reverse()
  const target = ordered.find(item => item.visible === undefined || item.visible()) ?? ordered[0]
  if (target === undefined) return false
  target.open(folder)
  return true
}

const ILLEGAL_NAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g
const RESERVED_STEMS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const LEADING_DOTS_SPACES = /^[. ]+/
const TRAILING_DOTS_SPACES = /[. ]+$/
const MARKDOWN_EXTENSION = /\.(md|markdown)$/i
const SIZE_UNITS = ['B', 'KB', 'MB', 'GB'] as const

/**
 * Whether a local file name carries a Markdown extension (`.md` or `.markdown`).
 * @param name - local file name.
 * @returns true for accepted extensions, case-insensitively.
 */
export function isMarkdownImportName(name: string): boolean {
  const lower = name.toLowerCase()
  return MARKDOWN_IMPORT_EXTENSIONS.some(extension => lower.endsWith(extension))
}

/**
 * Turn a local file name into a safe vault note name ending in `.md`: path
 * separators and illegal characters become `-`, trailing dots/spaces are
 * dropped, Windows device names get a `_` prefix, and long stems are capped.
 * @param name - local file name, with or without `.md` / `.markdown`.
 * @param fallback - stem used when nothing usable remains.
 * @returns a non-empty file name ending in `.md`.
 */
export function sanitizeMarkdownFileName(name: string, fallback = DEFAULT_MARKDOWN_FALLBACK_NAME): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  const rawStem = MARKDOWN_EXTENSION.test(base) ? base.replace(MARKDOWN_EXTENSION, '') : base
  let stem = rawStem
    .replace(ILLEGAL_NAME_CHARS, '-')
    .replace(/-{2,}/g, '-')
    .replace(/\s+/g, ' ')
    .replace(LEADING_DOTS_SPACES, '')
    .replace(TRAILING_DOTS_SPACES, '')
    .trim()
  if (stem.length > MAX_MARKDOWN_STEM_LENGTH) {
    stem = stem.slice(0, MAX_MARKDOWN_STEM_LENGTH).replace(TRAILING_DOTS_SPACES, '').trim()
  }
  // A stem made only of replacement dashes carries no usable name.
  if (/^-*$/.test(stem)) stem = ''
  const head = stem.split('.')[0] ?? ''
  if (stem.length > 0 && RESERVED_STEMS.test(head)) stem = `_${stem}`
  if (stem.length === 0) {
    const safeFallback = fallback.replace(ILLEGAL_NAME_CHARS, '-').replace(LEADING_DOTS_SPACES, '').replace(TRAILING_DOTS_SPACES, '').trim()
    stem = safeFallback.length > 0 ? safeFallback : 'note'
    if (RESERVED_STEMS.test(stem.split('.')[0] ?? '')) stem = `_${stem}`
  }
  return `${stem}.md`
}

/**
 * Normalize a target folder path: forward slashes, no empty or dot segments.
 * @param folder - user or tree supplied folder path; `''` is the vault root.
 * @returns the normalized folder path.
 */
export function normalizeImportFolder(folder: string): string {
  return folder
    .replace(/\\/g, '/')
    .split('/')
    .filter(part => part.length > 0 && part !== '.' && part !== '..')
    .join('/')
}

/**
 * Choose the first free note path for one file in a folder. Comparison is
 * case-insensitive so Windows name collisions are avoided; conflicting names
 * gain ` (2)`, ` (3)`, and so on. A source name that already ends in ` (N)`
 * continues from that number.
 * @param folder - target folder path; `''` is the vault root.
 * @param fileName - local name to place; sanitized before use.
 * @param taken - every path already present or reserved by this batch.
 * @returns the vault-relative path to create.
 */
export function uniqueMarkdownPath(folder: string, fileName: string, taken: Iterable<string>): string {
  const used = lowerPathSet(taken)
  return nextMarkdownPath(normalizeImportFolder(folder), sanitizeMarkdownFileName(fileName), used)
}

/**
 * List every folder in a tree in display order, excluding the implicit root.
 * @param nodes - vault tree nodes.
 * @returns folder paths sorted by path.
 */
export function listMarkdownTargetFolders(nodes: readonly TreeNodeDto[]): readonly string[] {
  const folders: string[] = []
  const walk = (list: readonly TreeNodeDto[]): void => {
    for (const node of list) {
      if (node.kind !== 'dir') continue
      folders.push(node.path)
      if (node.children !== undefined) walk(node.children)
    }
  }
  walk(nodes)
  return folders.sort((left, right) => left.localeCompare(right, 'zh'))
}

/**
 * Format a byte count for the file list.
 * @param bytes - byte length.
 * @returns a compact human-readable size such as `1.5 KB`.
 */
export function formatImportFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  const text = unit === 0 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, '')
  return `${text} ${SIZE_UNITS[unit] ?? 'B'}`
}

/**
 * Decode Markdown bytes: UTF-8 first, then GB18030 and GBK when
 * `TextDecoder` is available. A leading UTF-8 BOM is removed and CRLF/CR line
 * endings become LF; frontmatter and body text are otherwise unchanged.
 * @param bytes - raw file bytes.
 * @param options - optional decoder override.
 * @returns decoded text with its encoding.
 * @throws {@link MarkdownDecodeError} when no encoding decodes the bytes.
 */
export function decodeMarkdownBytes(bytes: Uint8Array, options: MarkdownDecodeOptions = {}): DecodedMarkdown {
  let body = bytes
  let hadBom = false
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    body = bytes.subarray(3)
    hadBom = true
  }
  const Decoder = options.decoder ?? (typeof TextDecoder === 'undefined' ? undefined : TextDecoder)
  let text: string | undefined
  let encoding: MarkdownImportEncoding | undefined
  if (Decoder === undefined) {
    text = decodeUtf8WithoutTextDecoder(body)
    if (text !== undefined) encoding = 'utf-8'
  } else {
    text = tryDecode(Decoder, 'utf-8', body)
    if (text !== undefined) encoding = 'utf-8'
    for (const fallback of ['gb18030', 'gbk'] as const) {
      if (text !== undefined) break
      text = tryDecode(Decoder, fallback, body)
      if (text !== undefined) encoding = fallback
    }
  }
  if (text === undefined || encoding === undefined) throw new MarkdownDecodeError()
  let normalized = text
  if (normalized.startsWith('\uFEFF')) {
    normalized = normalized.slice(1)
    hadBom = true
  }
  return { text: normalized.replace(/\r\n?/g, '\n'), encoding, hadBom }
}

/**
 * Import Markdown files one by one into a folder. Each file is decoded,
 * placed at a unique path, created with `createNote`, and written with
 * `saveNote`. Before creating, each candidate path is probed on disk so a note
 * written after the dialog's tree snapshot is skipped instead of overwritten;
 * after creating, the path must read back as an empty file, otherwise the file
 * is kept and the next suffix is tried. `saveNote` receives the empty file's
 * mtime as its base precondition, and a failed save removes the file with
 * `deleteEntry` only while it is still empty. Refused creates (false or a
 * 400/409 conflict) and detected races retry the next suffix; a read failure
 * fails that file without writing or deleting.
 * @param files - files to import, processed in order.
 * @param folder - target folder path; `''` is the vault root.
 * @param deps - vault calls and limits.
 * @returns per-file successes and failures.
 */
export async function importMarkdownFiles(
  files: readonly MarkdownImportFile[],
  folder: string,
  deps: MarkdownImportDeps,
): Promise<MarkdownImportResult> {
  const targetFolder = normalizeImportFolder(folder)
  const maxBytes = deps.maxBytes ?? DEFAULT_MARKDOWN_IMPORT_MAX_BYTES
  const maxCreateAttempts = Math.max(1, Math.floor(deps.maxCreateAttempts ?? DEFAULT_MARKDOWN_CREATE_ATTEMPTS))
  const fallbackName = deps.fallbackName ?? DEFAULT_MARKDOWN_FALLBACK_NAME
  const taken = lowerPathSet(deps.existingPaths)
  const succeeded: MarkdownImportSuccess[] = []
  const failed: MarkdownImportFailure[] = []

  const progress = (index: number): void => {
    deps.onProgress?.(index + 1, files.length)
  }

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]
    if (file === undefined) continue
    if (!isMarkdownImportName(file.name)) {
      failed.push({ sourceIndex: index, sourceName: file.name, code: 'unsupported' })
      progress(index)
      continue
    }
    if (file.bytes.byteLength > maxBytes) {
      failed.push({ sourceIndex: index, sourceName: file.name, code: 'too-large', detail: String(maxBytes) })
      progress(index)
      continue
    }
    let decoded: DecodedMarkdown
    try {
      decoded = decodeMarkdownBytes(file.bytes, deps.decoder === undefined ? {} : { decoder: deps.decoder })
    } catch {
      // Decode errors are reported per file; other files in the batch continue.
      failed.push({ sourceIndex: index, sourceName: file.name, code: 'decode' })
      progress(index)
      continue
    }
    const sanitized = sanitizeMarkdownFileName(file.name, fallbackName)
    const prepared = await prepareImportedNote(sanitized, targetFolder, taken, deps, maxCreateAttempts)
    if (prepared.kind === 'create') {
      failed.push({
        sourceIndex: index,
        sourceName: file.name,
        code: 'create',
        ...(prepared.error === undefined ? {} : { detail: prepared.error }),
      })
      progress(index)
      continue
    }
    if (prepared.kind === 'verify') {
      // The empty file exists but its content could not be confirmed; write
      // nothing and leave the path in place for the user to check.
      failed.push({
        sourceIndex: index,
        sourceName: file.name,
        code: 'save',
        detail: prepared.error,
        cleanupFailed: true,
      })
      progress(index)
      continue
    }
    const targetPath = prepared.path
    try {
      // The mtime precondition makes the Host reject this write when an
      // external writer changed the empty file after the probe above.
      await deps.saveNote(targetPath, decoded.text, prepared.baseMtime)
    } catch (cause) {
      const cleanupFailed = await cleanupFailedImport(targetPath, deps)
      failed.push({
        sourceIndex: index,
        sourceName: file.name,
        code: 'save',
        detail: describeError(cause),
        ...(cleanupFailed ? { cleanupFailed: true } : {}),
      })
      progress(index)
      continue
    }
    const nominalPath = joinImportPath(targetFolder, sanitized)
    succeeded.push({
      sourceIndex: index,
      sourceName: file.name,
      path: targetPath,
      size: file.bytes.byteLength,
      empty: decoded.text.length === 0,
      encoding: decoded.encoding,
      renamed: targetPath !== nominalPath,
    })
    progress(index)
  }

  return { succeeded, failed }
}

/** Outcome of choosing a path, creating its empty file, and confirming it is empty. */
type PrepareOutcome =
  | { readonly kind: 'ready'; readonly path: string; readonly baseMtime: number | undefined }
  | { readonly kind: 'create'; readonly error: string | undefined }
  | { readonly kind: 'verify'; readonly error: string }

/**
 * Choose a destination and create its empty file. Every candidate is probed on
 * disk before `createNote`, so a note written after the dialog's tree snapshot
 * (or a path that already exists empty) is skipped instead of reused. After
 * creation the path is probed again: only an empty file is ours to write; a
 * non-empty file is left untouched and the next suffix is tried. The empty
 * file's mtime becomes the save precondition.
 * @param fileName - sanitized `.md` file name.
 * @param folder - normalized target folder.
 * @param taken - lowercase paths already reserved in this batch; extended with skipped candidates.
 * @param deps - vault calls and limits.
 * @param attempts - how many create/race retries one file may use.
 * @returns the ready path with its base mtime, or the failing stage and error.
 */
async function prepareImportedNote(
  fileName: string,
  folder: string,
  taken: Set<string>,
  deps: MarkdownImportDeps,
  attempts: number,
): Promise<PrepareOutcome> {
  let candidate = nextMarkdownPath(folder, fileName, taken)
  let lastError: string | undefined
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let absent = false
    for (let probes = 0; probes < PREFLIGHT_PROBE_LIMIT; probes += 1) {
      let state: MarkdownPathState
      try {
        state = await deps.probePath(candidate)
      } catch (cause) {
        // The path state could not be confirmed; fail the file rather than risk a write.
        return { kind: 'create', error: describeError(cause) }
      }
      if (state.kind === 'absent') {
        absent = true
        break
      }
      taken.add(candidate.toLowerCase())
      candidate = nextMarkdownPath(folder, fileName, taken)
    }
    if (!absent) return { kind: 'create', error: undefined }
    let created: boolean
    try {
      created = await deps.createNote(candidate)
    } catch (cause) {
      lastError = describeError(cause)
      if (!isPathCollision(cause)) return { kind: 'create', error: lastError }
      taken.add(candidate.toLowerCase())
      candidate = nextMarkdownPath(folder, fileName, taken)
      continue
    }
    if (!created) {
      taken.add(candidate.toLowerCase())
      candidate = nextMarkdownPath(folder, fileName, taken)
      continue
    }
    let verified: MarkdownPathState
    try {
      verified = await deps.probePath(candidate)
    } catch (cause) {
      // The file was created but its content could not be confirmed; keep it
      // (it may belong to another writer) and let the caller ask the user to check.
      return { kind: 'verify', error: describeError(cause) }
    }
    if (verified.kind !== 'empty') {
      // A non-empty file means an external writer filled the path; an absent
      // one means it vanished before we could write. Keep the path untouched
      // and try the next suffix.
      taken.add(candidate.toLowerCase())
      candidate = nextMarkdownPath(folder, fileName, taken)
      continue
    }
    taken.add(candidate.toLowerCase())
    return { kind: 'ready', path: candidate, baseMtime: verified.mtime }
  }
  return { kind: 'create', error: lastError }
}

/**
 * Remove the empty note a failed save left behind. Only a path that still
 * reads as empty is deleted; a non-empty file (changed by an external writer)
 * or an unknown state is kept in place.
 * @param path - path created for the failed import.
 * @param deps - vault calls.
 * @returns true when the file was left behind or could not be removed.
 */
async function cleanupFailedImport(path: string, deps: MarkdownImportDeps): Promise<boolean> {
  try {
    const state = await deps.probePath(path)
    if (state.kind === 'absent') return false
    if (state.kind === 'content') return true
    try {
      await deps.deleteEntry(path)
      return false
    } catch {
      // A failed delete leaves the empty note on disk; report it so the user
      // can check the vault instead of assuming the import left nothing behind.
      return true
    }
  } catch {
    // The state could not be read; keep the file and ask the user to check.
    return true
  }
}

/** A 400/409 from `createNote` means the Host refused this path, so another suffix is tried. */
function isPathCollision(cause: unknown): boolean {
  if (typeof cause !== 'object' || cause === null || !('status' in cause)) return false
  return cause.status === 400 || cause.status === 409
}

/** Text for a transport or Host failure. */
function describeError(cause: unknown): string {
  if (cause instanceof Error && cause.message.length > 0) return cause.message
  return String(cause)
}

/** Lowercase set of paths for Windows-style case-insensitive collision checks. */
function lowerPathSet(paths: Iterable<string>): Set<string> {
  const set = new Set<string>()
  for (const path of paths) set.add(path.toLowerCase())
  return set
}

/** Join a normalized folder and a file name. */
function joinImportPath(folder: string, fileName: string): string {
  return folder.length === 0 ? fileName : `${folder}/${fileName}`
}

/** Split a sanitized `.md` name into its stem and the first suffix number to try. */
function namedStem(fileName: string): { readonly stem: string; readonly start: number } {
  const stem = MARKDOWN_EXTENSION.test(fileName) ? fileName.replace(MARKDOWN_EXTENSION, '') : fileName
  const match = /^(.*) \((\d+)\)$/.exec(stem)
  if (match === null) return { stem, start: 1 }
  const base = match[1] ?? ''
  const start = Number(match[2])
  if (base.length === 0 || !Number.isFinite(start) || start < 2) return { stem, start: 1 }
  return { stem: base, start }
}

const SUFFIX_SEARCH_LIMIT = 10_000

/** Existing paths one file may skip during the pre-create existence probe. */
const PREFLIGHT_PROBE_LIMIT = 128

/** Pick the first free path from the suffix sequence, using a lowercase taken set. */
function nextMarkdownPath(folder: string, fileName: string, taken: ReadonlySet<string>): string {
  const { stem, start } = namedStem(fileName)
  for (let index = start; index < start + SUFFIX_SEARCH_LIMIT; index += 1) {
    const name = index === 1 ? `${stem}.md` : `${stem} (${index}).md`
    const path = joinImportPath(folder, name)
    if (!taken.has(path.toLowerCase())) return path
  }
  // Thousands of same-named notes are far beyond a real vault; keep the last candidate.
  return joinImportPath(folder, `${stem} (${start + SUFFIX_SEARCH_LIMIT - 1}).md`)
}

/** Try one decoder label; unsupported labels and invalid bytes both fall through. */
function tryDecode(Decoder: typeof TextDecoder, encoding: string, bytes: Uint8Array): string | undefined {
  try {
    return new Decoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    // RangeError means the label is unsupported in this runtime, TypeError means
    // the bytes are invalid for the encoding; either way the caller tries the next one.
    return undefined
  }
}

/** Decode UTF-8 without `TextDecoder` by percent-encoding every byte. */
function decodeUtf8WithoutTextDecoder(bytes: Uint8Array): string | undefined {
  let escaped = ''
  for (const byte of bytes) escaped += `%${byte.toString(16).padStart(2, '0')}`
  try {
    return decodeURIComponent(escaped)
  } catch {
    // decodeURIComponent throws URIError for invalid UTF-8 sequences.
    return undefined
  }
}
