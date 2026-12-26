/**
 * Pure content helpers for "add to conversation": quote formatting, attachment
 * names and MIME selection, canvas image source resolution, and path
 * classification. No browser service is touched here.
 * @module dsh-obsidian-vault/client/dsh/content
 */
import { fileTypeOf } from '../../filetypes.ts'
import type { PurImageInput, QuoteSummaryLike } from './types.ts'

/** Localized line prefixes of one vault selection quote. */
export interface QuoteLabels {
  /** Heading, also used as the compact composer summary label. */
  readonly heading: string
  /** Prefix before the vault path, including its separator (`路径：` / `Path: `). */
  readonly path: string
  /** Prefix before the note title, including its separator. */
  readonly title: string
  /** Prefix before the section heading, including its separator. */
  readonly section: string
}

/** One formatted selection: the model-visible quote text and its composer summary. */
export interface SelectionQuote {
  readonly text: string
  readonly summary: QuoteSummaryLike
}

/** Inputs of {@link formatSelectionQuote}. */
export interface SelectionQuoteInput {
  readonly path: string
  readonly title: string
  readonly selection: string
  readonly heading?: string
  readonly labels: QuoteLabels
}

/**
 * Normalize a selection for quoting: CRLF/CR become LF, trailing horizontal
 * whitespace is dropped per line, and surrounding blank lines are removed.
 * @param text - raw selection.
 * @returns the normalized selection, empty when it has no content.
 */
export function normalizeSelection(text: string): string {
  return text
    .replace(/\r\n?/gu, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t]+$/u, ''))
    .join('\n')
    .replace(/^\n+|\n+$/gu, '')
}

/**
 * Format one vault selection as the quote text and composer summary. The
 * heading, path, title, optional section, and selection body appear in the
 * quote text; the summary carries the same selection with `title` as the path
 * and `detail` as the note title and section.
 * @param input - selection, source facts, and localized labels.
 * @returns the quote, or undefined when the selection is empty.
 */
export function formatSelectionQuote(input: SelectionQuoteInput): SelectionQuote | undefined {
  const body = normalizeSelection(input.selection)
  if (body === '') return undefined
  const section = input.heading?.trim() ?? ''
  const lines: string[] = [
    `## ${input.labels.heading}`,
    '',
    `${input.labels.path}\`${input.path}\``,
    `${input.labels.title}${input.title}`,
  ]
  if (section !== '') lines.push(`${input.labels.section}${section}`)
  lines.push('', body)
  return {
    text: lines.join('\n'),
    summary: {
      label: input.labels.heading,
      title: input.path,
      detail: section === '' ? input.title : `${input.title} · ${section}`,
      body,
    },
  }
}

/** Raster image MIME types the DSH composer accepts as image drafts. */
export const SUPPORTED_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

/** One MIME type the DSH composer accepts as an image draft. */
export type SupportedImageMime = (typeof SUPPORTED_IMAGE_MIMES)[number]

/**
 * Per-image byte ceiling checked before creating drafts. DSH's default Host
 * attachment limit is 50 MiB; a stricter Host limit still reports through its
 * upload error state in the composer.
 */
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024

/** Maximum images attached by one insertion; mirrors DSH's default per-message limit. */
export const MAX_IMAGES_PER_INSERT = 20

/** Image extensions the name-based MIME lookup recognizes. */
const IMAGE_EXTENSION_MIMES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
  ico: 'image/x-icon',
}

/** Extensions of the supported raster formats, used when renaming an image. */
const MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

/** Every image extension a raw name may carry before conversion. */
const KNOWN_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.avif', '.ico']

/** Markdown extensions treated as vault notes by references. */
const MARKDOWN_EXTENSION = /\.(md|markdown|mdown)$/iu

/**
 * Basename of a path or URL, ignoring query and fragment and trailing separators.
 * @param value - path or URL.
 * @returns the final segment, or an empty string when there is none.
 */
export function baseNameOf(value: string): string {
  const withoutQuery = value.replace(/[?#].*$/u, '')
  const trimmed = withoutQuery.replace(/[\\/]+$/u, '')
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return index === -1 ? trimmed : trimmed.slice(index + 1)
}

/**
 * Note title derived from a vault path: the basename without its Markdown
 * extension, or the basename with extension for other files.
 * @param path - vault-relative path.
 * @returns the display title.
 */
export function titleForPath(path: string): string {
  const name = baseNameOf(path)
  return MARKDOWN_EXTENSION.test(name) ? name.replace(MARKDOWN_EXTENSION, '') : name
}

/**
 * Reference chip label for one vault path: notes drop `.md`, other files keep
 * their extension so the chip names the actual file.
 * @param path - vault-relative path.
 * @returns the label.
 */
export function referenceLabelForPath(path: string): string {
  return titleForPath(path) || path
}

/**
 * How one vault path becomes conversation content.
 * @param path - vault-relative path.
 * @returns `note` for Markdown, `image` for raster/image files, `file` otherwise.
 */
export function contentKindOfPath(path: string): 'note' | 'image' | 'file' {
  const kind = fileTypeOf(path).kind
  if (kind === 'markdown') return 'note'
  if (kind === 'image') return 'image'
  return 'file'
}

/**
 * Whether a MIME type is one the DSH composer accepts as an image draft.
 * @param value - MIME type.
 * @returns whether it is a supported raster image type.
 */
export function isSupportedImageMime(value: string): value is SupportedImageMime {
  return (SUPPORTED_IMAGE_MIMES as readonly string[]).includes(value)
}

/**
 * Infer an image MIME type from a file name's extension.
 * @param name - file name or path.
 * @returns the MIME type, or undefined for a non-image name.
 */
export function imageMimeFromName(name: string): string | undefined {
  const base = baseNameOf(name).toLowerCase()
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return undefined
  return IMAGE_EXTENSION_MIMES[base.slice(dot + 1)]
}

/**
 * Resolve the effective MIME type of a fetched image: a real `image/*` content
 * type wins, otherwise a recognizable image extension decides; an opaque
 * `application/octet-stream` never blocks a known image.
 * @param header - `Content-Type` response header, when available.
 * @param name - file name used for the extension fallback.
 * @returns the MIME type, or undefined when neither source names an image.
 */
export function normalizeImageMime(header: string | null | undefined, name: string): string | undefined {
  const raw = (header ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  if (raw.startsWith('image/')) return raw
  const inferred = imageMimeFromName(name)
  if (inferred !== undefined) return inferred
  if (raw === '' || raw === 'application/octet-stream') return undefined
  return raw
}

/**
 * File extension for one supported image MIME type.
 * @param mime - supported image MIME type.
 * @returns the dotted extension.
 */
export function imageExtensionForMime(mime: string): string {
  return MIME_EXTENSIONS[mime] ?? '.png'
}

/**
 * Sanitize a proposed attachment name: take its basename, replace characters
 * forbidden in Windows file names, collapse whitespace, and bound its length.
 * @param name - raw title or file name.
 * @returns a non-empty safe name without a guarantee about its extension.
 */
export function sanitizeImageName(name: string): string {
  const base = baseNameOf(name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/gu, '_')
    .replace(/\s+/gu, ' ')
    .trim()
  const clipped = [...base].slice(0, 80).join('')
  return clipped === '' || clipped === '.' || clipped === '..' ? 'image' : clipped
}

/**
 * Build the attachment file name for one image: sanitize, keep a matching
 * extension, and replace a missing or mismatched image extension with the one
 * the MIME type requires.
 * @param rawName - proposed name from a title or source path.
 * @param mime - MIME type the resulting File carries.
 * @returns the file name including its extension.
 */
export function imageFileName(rawName: string, mime: string): string {
  const base = sanitizeImageName(rawName)
  const wanted: SupportedImageMime = isSupportedImageMime(mime) ? mime : 'image/png'
  const extension = imageExtensionForMime(wanted)
  const lower = base.toLowerCase()
  if (wanted === 'image/jpeg' && (lower.endsWith('.jpg') || lower.endsWith('.jpeg'))) return base
  if (lower.endsWith(extension)) return base
  const known = KNOWN_IMAGE_EXTENSIONS.find(candidate => lower.endsWith(candidate))
  const stem = known === undefined ? base : base.slice(0, -known.length)
  return `${stem === '' ? 'image' : stem}${extension}`
}

/**
 * Display name of one canvas image before its extension is settled: the
 * element title, then the source file name, then the asset id.
 * @param element - canvas image facts.
 * @returns the raw attachment name.
 */
export function purImageName(element: PurImageInput): string {
  const title = element.title?.trim() ?? ''
  if (title !== '') return title
  const original = element.original.trim()
  if (original === '') return 'image'
  if (original.startsWith('pur-asset:')) {
    const id = original.slice('pur-asset:'.length).trim()
    return id === '' ? 'image' : `image-${id}`
  }
  const name = baseNameOf(original)
  return name === '' ? 'image' : name
}

/** Where one canvas image's bytes can be read from. */
export type PurImageSource =
  | { readonly kind: 'data'; readonly url: string; readonly name: string }
  | { readonly kind: 'remote'; readonly url: string; readonly name: string }
  | { readonly kind: 'asset'; readonly url: string; readonly name: string }

/**
 * Resolve the byte source of one canvas image: inline data URL first, then a
 * remote URL, then the canvas image's `pur-asset:` or vault path through the
 * plugin asset routes.
 * @param element - canvas image facts.
 * @param assetUrl - vault asset route builder.
 * @param purAssetUrl - `pur-asset:`/vault asset route builder.
 * @returns the source, or undefined when the element carries no picture.
 */
export function purImageSource(
  element: PurImageInput,
  assetUrl: (path: string) => string,
  purAssetUrl: (original: string) => string,
): PurImageSource | undefined {
  const name = purImageName(element)
  const dataUrl = element.dataURL?.trim() ?? ''
  if (dataUrl !== '') return { kind: 'data', url: dataUrl, name }
  const original = element.original.trim()
  if (original === '') return undefined
  if (/^https?:\/\//iu.test(original)) return { kind: 'remote', url: original, name }
  return {
    kind: 'asset',
    url: original.startsWith('pur-asset:') ? purAssetUrl(original) : assetUrl(original),
    name,
  }
}

/**
 * Format a byte count for a user-facing size message.
 * @param bytes - byte count.
 * @returns a short human-readable size.
 */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return String(bytes)
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${Math.round(bytes)} B`
}
