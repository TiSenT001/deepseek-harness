/**
 * Canvas to native PureRef export: map Pur Studio cards, groups, connections and
 * pictures onto the writer's scene model, resolve picture bytes from the vault,
 * plugin assets, inline data URLs or public URLs, and write the finished `.pur`
 * under `收件箱/`. Pictures that cannot be read are skipped and reported.
 * @module dsh-obsidian-vault/vault/pur-export
 */
import { VaultFiles } from './files.ts'
import { attachmentFolderFor } from './pur-attachments.ts'
import { PUR_ASSET_SCHEME, readPurImage } from './pur-store.ts'
import { fetchRemoteImage, isPublicRemoteUrl } from './remote-image.ts'
import { writePurefFile } from './pur-writer.ts'
import type {
  PurefDrawingItem,
  PurefImageItem,
  PurefImageResource,
  PurefNode,
  PurefNoteItem,
  PurefPathElement,
  PurefRgba,
  PurefStroke,
} from './pur-writer.ts'
import { pinWorldPosition, worldRect } from '../pur-kernel/index.ts'
import type {
  PurCodeNodeElement,
  PurElement,
  PurGroupElement,
  PurImageElement,
  PurLineElement,
  PurNoteLinkElement,
  PurTextElement,
} from '../pur-kernel/index.ts'

/** Vault folder the exported `.pur` lands in, matching the other canvas exports. */
export const PUREF_EXPORT_DIR = '收件箱'

/** Longest base name kept for an exported file, in UTF-16 code units. */
const MAX_NAME_LENGTH = 80

/** Raw picture bytes returned by a resolver. */
export interface PurefImageSource {
  readonly data: Uint8Array
  /** Vault-relative path that supplied the bytes, when one did. */
  readonly source?: string
}

/** Resolve one image card's bytes; `undefined` marks the picture as skipped. */
export type PurefImageResolver = (element: PurImageElement) => Promise<PurefImageSource | undefined>

/** Inputs for {@link buildPurefExport}. */
export interface PurefExportOptions {
  /** Loads the bytes for one image card. */
  readonly resolveImage: PurefImageResolver
}

/** One built document: file bytes, item counts and skipped picture labels. */
export interface PurefExportSummary {
  readonly bytes: Buffer
  /** Image cards written as embedded pictures. */
  readonly images: number
  /** Notes written from text, note-link, code-node, group-label and line-label cards. */
  readonly notes: number
  /** Groups written as PureRef groups. */
  readonly groups: number
  /** Connection lines written as vector drawings. */
  readonly drawings: number
  /** Labels of image cards whose bytes could not be read. */
  readonly skippedImages: readonly string[]
}

/** Request from the open canvas for one `.pur` write under `收件箱/`. */
export interface PurefVaultExportRequest {
  /** Absolute vault root. */
  readonly root: string
  /** Absolute legacy plugin asset folder for `pur-asset:` references; new pictures live in `附件/`. */
  readonly assetsFolder: string
  /** Vault-relative path of the open canvas, used to resolve relative pictures. */
  readonly canvasPath: string
  /** Requested base name; defaults to the canvas file name. */
  readonly name?: string
  readonly elements: readonly PurElement[]
  /** Finds a vault file by name when a canvas lives in a subfolder. */
  readonly locate?: (fileName: string) => string | undefined
}

/** Result of one written `.pur` file. */
export interface PurefVaultExportResult {
  /** Vault-relative path of the written `.pur`. */
  readonly path: string
  readonly images: number
  readonly notes: number
  readonly groups: number
  readonly drawings: number
  readonly skippedImages: readonly string[]
}

/** White used by note-link titles and pin connections. */
const WHITE: PurefRgba = { red: 255, green: 255, blue: 255, alpha: 255 }

/** Default text-card body colour; matches the canvas renderer. */
const TEXT_COLOR: PurefRgba = { red: 224, green: 224, blue: 224, alpha: 255 }

/** Default code-node text colour; matches the canvas renderer. */
const CODE_COLOR: PurefRgba = WHITE

/** Default note-link fill; matches the canvas renderer's purple card. */
const LINK_BACKGROUND: PurefRgba = { red: 72, green: 54, blue: 153, alpha: 242 }

/** Group label colour; matches the canvas group title pill. */
const GROUP_LABEL_COLOR: PurefRgba = { red: 207, green: 213, blue: 222, alpha: 255 }

/** Default connection stroke; matches the canvas renderer's dashed connector. */
const LINE_COLOR: PurefRgba = { red: 150, green: 150, blue: 150, alpha: 140 }

/** Independent pin connection stroke; matches the canvas renderer. */
const PIN_LINE_COLOR: PurefRgba = { red: 255, green: 255, blue: 255, alpha: 230 }

/** Default connection label colour. */
const LINE_LABEL_COLOR: PurefRgba = { red: 200, green: 200, blue: 200, alpha: 230 }

/** Fully transparent note fill, used for labels drawn over the canvas. */
const TRANSPARENT = '#00000000'

/** Named CSS colours the canvas colour pickers can emit. */
const NAMED_COLORS: Readonly<Record<string, PurefRgba>> = {
  black: { red: 0, green: 0, blue: 0, alpha: 255 },
  white: { red: 255, green: 255, blue: 255, alpha: 255 },
  red: { red: 255, green: 0, blue: 0, alpha: 255 },
  green: { red: 0, green: 128, blue: 0, alpha: 255 },
  blue: { red: 0, green: 0, blue: 255, alpha: 255 },
  yellow: { red: 255, green: 255, blue: 0, alpha: 255 },
  orange: { red: 255, green: 165, blue: 0, alpha: 255 },
  purple: { red: 128, green: 0, blue: 128, alpha: 255 },
  magenta: { red: 255, green: 0, blue: 255, alpha: 255 },
  fuchsia: { red: 255, green: 0, blue: 255, alpha: 255 },
  cyan: { red: 0, green: 255, blue: 255, alpha: 255 },
  aqua: { red: 0, green: 255, blue: 255, alpha: 255 },
  lime: { red: 0, green: 255, blue: 0, alpha: 255 },
  gray: { red: 128, green: 128, blue: 128, alpha: 255 },
  grey: { red: 128, green: 128, blue: 128, alpha: 255 },
  silver: { red: 192, green: 192, blue: 192, alpha: 255 },
  maroon: { red: 128, green: 0, blue: 0, alpha: 255 },
  olive: { red: 128, green: 128, blue: 0, alpha: 255 },
  navy: { red: 0, green: 0, blue: 128, alpha: 255 },
  teal: { red: 0, green: 128, blue: 128, alpha: 255 },
  pink: { red: 255, green: 192, blue: 203, alpha: 255 },
}

/** Clamp a channel value to an integer 0-255. */
function channel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(Number.isFinite(value) ? value : 0)))
}

/** Parse one hex pair of a CSS colour. */
function hexPair(digits: string, index: number, doubled: boolean): number {
  const part = doubled ? digits.charAt(index) + digits.charAt(index) : digits.slice(index, index + 2)
  return Number.parseInt(part, 16)
}

/** Parse one RGB or alpha component of a functional CSS colour. */
function functionValue(part: string, alpha: boolean): number {
  const text = part.trim()
  if (text.endsWith('%')) {
    const percent = Number.parseFloat(text.slice(0, -1))
    return alpha ? (percent / 100) * 255 : (percent / 100) * 255
  }
  const value = Number.parseFloat(text)
  if (!Number.isFinite(value)) return 0
  return alpha && value <= 1 ? value * 255 : value
}

/**
 * Parse a CSS colour into RGBA channels. Unrecognised values keep the fallback.
 * @param value - CSS colour (`#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(...)`, `rgba(...)` or a basic name).
 * @param fallback - colour used when the value is absent or unreadable.
 * @returns the parsed colour.
 */
function parseColor(value: string | undefined, fallback: PurefRgba): PurefRgba {
  const text = (value ?? '').trim().toLowerCase()
  if (text === '') return fallback
  if (text === 'transparent') return { red: 0, green: 0, blue: 0, alpha: 0 }
  const named = NAMED_COLORS[text]
  if (named !== undefined) return named
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)
  if (hex !== null) {
    const digits = hex[1] ?? ''
    if (digits.length === 3 || digits.length === 4) {
      return {
        red: hexPair(digits, 0, true),
        green: hexPair(digits, 1, true),
        blue: hexPair(digits, 2, true),
        alpha: digits.length === 4 ? hexPair(digits, 3, true) : 255,
      }
    }
    if (digits.length === 6 || digits.length === 8) {
      return {
        red: hexPair(digits, 0, false),
        green: hexPair(digits, 2, false),
        blue: hexPair(digits, 4, false),
        alpha: digits.length === 8 ? hexPair(digits, 6, false) : 255,
      }
    }
    return fallback
  }
  const functional = /^(?:rgba?|hsla?)\(([^)]*)\)$/.exec(text)
  if (functional !== null && !text.startsWith('hsl')) {
    const parts = (functional[1] ?? '').split(/[,\s/]+/).filter(part => part !== '')
    if (parts.length >= 3) {
      return {
        red: channel(functionValue(parts[0] ?? '0', false)),
        green: channel(functionValue(parts[1] ?? '0', false)),
        blue: channel(functionValue(parts[2] ?? '0', false)),
        alpha: parts[3] === undefined ? 255 : channel(functionValue(parts[3], true)),
      }
    }
  }
  return fallback
}

/** Format a colour as PureRef's `#AARRGGBB`. */
function rgbaHex(color: PurefRgba): string {
  const byte = (value: number): string => channel(value).toString(16).padStart(2, '0')
  return `#${byte(color.alpha)}${byte(color.red)}${byte(color.green)}${byte(color.blue)}`
}

/** Format a colour as CSS `#rrggbb`, used in Qt rich-text HTML and text_color. */
function rgbHex(color: PurefRgba): string {
  const byte = (value: number): string => channel(value).toString(16).padStart(2, '0')
  return `#${byte(color.red)}${byte(color.green)}${byte(color.blue)}`
}

/** Multiply a colour's alpha, as the canvas text renderer combines opacity and bgOpacity. */
function withAlpha(color: PurefRgba, factor: number): PurefRgba {
  return { ...color, alpha: channel(color.alpha * Math.max(0, Math.min(1, factor))) }
}

/** Escape text placed in HTML body content. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Clamp a font size to a readable pixel range. */
function fontSizeOf(value: number | undefined, fallback: number): number {
  const size = value ?? fallback
  return Math.max(6, Math.min(96, Number.isFinite(size) ? size : fallback))
}

/** Escape a font family for a style attribute, falling back to sans-serif. */
function fontFamilyOf(value: string | undefined): string {
  return escapeHtml((value ?? '').trim() || 'sans-serif')
}

/**
 * Build one Qt-compatible HTML note document.
 * @param fontFamily - CSS family list.
 * @param fontSize - root font size in pixels.
 * @param color - root text colour.
 * @param bold - whether the body defaults to bold.
 * @param body - escaped paragraph markup.
 * @returns a complete HTML document.
 */
function noteDocument(fontFamily: string, fontSize: number, color: string, bold: boolean, body: string): string {
  const weight = bold ? 'font-weight:bold;' : ''
  return `<html><body style="font-family:${fontFamilyOf(fontFamily)};font-size:${fontSize}px;color:${color};${weight}">${body}</body></html>`
}

/** Build one pre-wrap paragraph; plain text keeps its spaces and line breaks. */
function noteParagraph(text: string, options: { readonly bold?: boolean; readonly color?: string; readonly mono?: boolean; readonly size?: number } = {}): string {
  const styles = ['white-space:pre-wrap', 'margin:0']
  if (options.mono === true) styles.push('font-family:monospace')
  if (options.color !== undefined) styles.push(`color:${options.color}`)
  if (options.size !== undefined) styles.push(`font-size:${options.size}px`)
  const inner = options.bold === true ? `<b>${escapeHtml(text)}</b>` : escapeHtml(text)
  return `<p style="${styles.join(';')}">${inner}</p>`
}

/** Width estimate for one label note, enough for PureRef's fixed box to keep its place. */
function estimateTextWidth(text: string, fontSize: number): number {
  let units = 0
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0
    units += code > 0x2e80 ? 1 : character === ' ' ? 0.35 : 0.6
  }
  return Math.ceil(units * fontSize)
}

/** Fixed box for a transparent label note, with enough padding that PureRef keeps the text on one line. */
function labelBox(text: string, fontSize: number): { readonly width: number; readonly height: number } {
  return {
    width: Math.max(32, estimateTextWidth(text, fontSize) + 44),
    height: Math.ceil(fontSize * 1.8 + 16),
  }
}

/** Positive finite number or fallback. */
function positive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback
}

/** Fixed note size: the element box when positive, otherwise auto-size. */
function noteSize(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : -1
}

/** Last path segment of a vault path. */
function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** Last path segment without its extension. */
function fileBaseName(path: string): string {
  return baseName(path).replace(/\.[^.]*$/, '')
}

/** Replace characters vault file names cannot carry. */
function safeFileName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\.+$/, '').trim()
  return cleaned.slice(0, MAX_NAME_LENGTH) || 'canvas'
}

/** The picture label and item name used for one image card. */
function imageLabel(element: PurImageElement): string {
  const title = (element.title ?? '').trim()
  if (title !== '') return title
  const original = element.original.trim()
  if (original !== '' && !original.startsWith('data:')) return baseName(original)
  return element.id
}

/** Path stored in the PureRef image row; inline data is never copied into it. */
function imageSourceLabel(element: PurImageElement): string {
  const original = element.original.trim()
  if (original !== '' && !original.startsWith('data:')) return original
  return (element.title ?? '').trim() || element.id
}

/**
 * Decode a base64 or percent-encoded data URL.
 * @param value - `data:` URL.
 * @returns bytes, or undefined when the URL is malformed.
 */
function decodeDataUrl(value: string): Buffer | undefined {
  if (!value.startsWith('data:')) return undefined
  const comma = value.indexOf(',')
  if (comma < 0) return undefined
  const meta = value.slice(5, comma)
  const payload = value.slice(comma + 1)
  if (meta.endsWith(';base64')) return Buffer.from(payload, 'base64')
  try {
    return Buffer.from(decodeURIComponent(payload), 'utf8')
  } catch {
    // A malformed percent escape cannot be decoded; the card stays skipped.
    return undefined
  }
}

/** Read a big-endian unsigned 32-bit integer, or undefined when short. */
function readU32BE(bytes: Uint8Array, offset: number): number | undefined {
  if (offset < 0 || offset + 4 > bytes.length) return undefined
  return ((bytes[offset] ?? 0) * 0x1000000) + (((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0))
}

/** Read a little-endian unsigned 16-bit integer, or undefined when short. */
function readU16LE(bytes: Uint8Array, offset: number): number | undefined {
  if (offset < 0 || offset + 2 > bytes.length) return undefined
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8)
}

/** Read a little-endian unsigned 32-bit integer, or undefined when short. */
function readU32LE(bytes: Uint8Array, offset: number): number | undefined {
  if (offset < 0 || offset + 4 > bytes.length) return undefined
  return ((bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16) | ((bytes[offset + 3] ?? 0) << 24)) >>> 0
}

/** ASCII text at an offset, for format signatures and SVG attributes. */
function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let out = ''
  for (let index = 0; index < length; index += 1) {
    const byte = bytes[offset + index]
    if (byte === undefined) return out
    out += String.fromCharCode(byte)
  }
  return out
}

/** Picture format and pixel size read from leading bytes. */
interface DetectedPicture {
  readonly format: string
  readonly width?: number
  readonly height?: number
}

/** Size read from an SVG's width/height attributes or viewBox. */
function svgSize(text: string): { width?: number; height?: number } {
  const open = /<svg\b[^>]*>/i.exec(text)?.[0] ?? ''
  const attribute = (name: string): string | undefined => {
    const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(open)
    return match?.[1] ?? match?.[2]
  }
  const length = (name: string): number | undefined => {
    const raw = attribute(name)
    if (raw === undefined) return undefined
    const match = /^\s*([0-9]+(?:\.[0-9]+)?)\s*(?:px)?\s*$/i.exec(raw)
    const value = match === null ? undefined : Number(match[1])
    return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined
  }
  const width = length('width')
  const height = length('height')
  if (width !== undefined && height !== undefined) return { width, height }
  const viewBox = attribute('viewBox') ?? attribute('viewbox')
  if (viewBox !== undefined) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts.every(Number.isFinite) && (parts[2] ?? 0) > 0 && (parts[3] ?? 0) > 0) {
      return { width: parts[2], height: parts[3] }
    }
  }
  return {}
}

/**
 * Identify a picture's format and, when cheaply available, its pixel size.
 * @param bytes - encoded picture bytes.
 * @returns the detected format, or undefined when it is not a known image.
 */
function detectPicture(bytes: Uint8Array): DetectedPicture | undefined {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const width = readU32BE(bytes, 16)
    const height = readU32BE(bytes, 20)
    return { format: 'PNG', ...(width === undefined ? {} : { width }), ...(height === undefined ? {} : { height }) }
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1
        continue
      }
      const marker = bytes[offset + 1] ?? 0
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return {
          format: 'JPG',
          height: ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0),
          width: ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0),
        }
      }
      const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)
      if (length < 2) break
      offset += 2 + length
    }
    return { format: 'JPG' }
  }
  const head = asciiAt(bytes, 0, 12)
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) {
    return { format: 'GIF', width: readU16LE(bytes, 6), height: readU16LE(bytes, 8) }
  }
  if (head.startsWith('BM') && bytes.length >= 26) {
    const width = readU32LE(bytes, 18)
    const height = readU32LE(bytes, 22)
    return {
      format: 'BMP',
      ...(width === undefined ? {} : { width: Math.abs(width | 0) }),
      ...(height === undefined ? {} : { height: Math.abs(height | 0) }),
    }
  }
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') {
    const chunk = asciiAt(bytes, 12, 4)
    if (chunk === 'VP8X' && bytes.length >= 30) {
      const width = 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16))
      const height = 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16))
      return { format: 'WEBP', width, height }
    }
    if (chunk === 'VP8 ' && bytes.length >= 30 && asciiAt(bytes, 23, 3) === '\u009d\u0001\u002a') {
      const width = readU16LE(bytes, 26)
      const height = readU16LE(bytes, 28)
      return {
        format: 'WEBP',
        ...(width === undefined ? {} : { width: width & 0x3fff }),
        ...(height === undefined ? {} : { height: height & 0x3fff }),
      }
    }
    if (chunk === 'VP8L' && bytes.length >= 25) {
      const bits = readU32LE(bytes, 21)
      if (bits !== undefined) {
        return { format: 'WEBP', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
      }
    }
    return { format: 'WEBP' }
  }
  if (head.startsWith('II*\u0000') || head.startsWith('MM\u0000*')) return { format: 'TIFF' }
  if (bytes.length >= 8 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) {
    const width = bytes[6] ?? 0
    const height = bytes[7] ?? 0
    return { format: 'ICO', width: width === 0 ? 256 : width, height: height === 0 ? 256 : height }
  }
  if (bytes.length >= 12 && asciiAt(bytes, 4, 4) === 'ftyp') {
    const brand = asciiAt(bytes, 8, 4)
    if (brand === 'avif' || brand === 'avis' || brand === 'heic' || brand === 'heix' || brand === 'mif1') {
      const ispe = Buffer.from(bytes).indexOf('ispe')
      if (ispe >= 0 && ispe + 16 <= bytes.length) {
        return { format: 'AVIF', width: readU32BE(bytes, ispe + 8), height: readU32BE(bytes, ispe + 12) }
      }
      return { format: 'AVIF' }
    }
  }
  const prefix = asciiAt(bytes, 0, Math.min(bytes.length, 2048)).toLowerCase()
  if (prefix.includes('<svg')) {
    const size = svgSize(prefix)
    return { format: 'SVG', ...size }
  }
  return undefined
}

/**
 * Turn one image card and its resolved bytes into a writer picture resource.
 * @param element - image card.
 * @param source - resolved bytes.
 * @returns the resource, or undefined when the format is unrecognised.
 */
function imageResource(element: PurImageElement, source: PurefImageSource): PurefImageResource | undefined {
  const detected = detectPicture(source.data)
  if (detected === undefined) return undefined
  const fallbackWidth = Math.max(1, Math.round(positive(element.w, 1)))
  const fallbackHeight = Math.max(1, Math.round(positive(element.h, 1)))
  const width = detected.width !== undefined && detected.width > 0 ? Math.round(detected.width) : fallbackWidth
  const height = detected.height !== undefined && detected.height > 0 ? Math.round(detected.height) : fallbackHeight
  const label = source.source ?? imageSourceLabel(element)
  return {
    data: source.data,
    format: detected.format,
    width,
    height,
    source: label,
    origin: label,
  }
}

/**
 * Resolve one image card against inline data, legacy plugin assets, the vault and public URLs.
 * @param files - root-confined vault access.
 * @param assetsFolder - absolute legacy plugin asset folder.
 * @param canvasPath - open canvas path, for relative references.
 * @param locate - optional vault-wide name lookup.
 * @param element - image card.
 * @returns bytes and their source, or undefined when nothing readable is found.
 */
async function resolveImageElement(
  files: VaultFiles,
  assetsFolder: string,
  canvasPath: string,
  locate: ((fileName: string) => string | undefined) | undefined,
  element: PurImageElement,
): Promise<PurefImageSource | undefined> {
  const inline = element.dataURL
  if (inline !== undefined && inline.startsWith('data:')) {
    const decoded = decodeDataUrl(inline)
    if (decoded !== undefined && decoded.length > 0) return { data: decoded }
  }
  const original = element.original.trim()
  if (original === '') return undefined
  if (original.startsWith('data:')) {
    const decoded = decodeDataUrl(original)
    return decoded !== undefined && decoded.length > 0 ? { data: decoded } : undefined
  }
  if (original.startsWith(PUR_ASSET_SCHEME)) {
    const bytes = await readPurImage(assetsFolder, original.slice(PUR_ASSET_SCHEME.length))
    return bytes === undefined ? undefined : { data: bytes }
  }
  if (/^https?:/i.test(original)) {
    if (!isPublicRemoteUrl(original)) return undefined
    try {
      const remote = await fetchRemoteImage(original)
      return remote === undefined ? undefined : { data: remote.bytes }
    } catch {
      // A failed download leaves the picture unresolved and reported as skipped.
      return undefined
    }
  }
  for (const candidate of imageCandidates(original, canvasPath, locate)) {
    try {
      const bytes = await files.readBytes(candidate)
      if (bytes.length > 0) return { data: bytes, source: candidate }
    } catch (missing) {
      // Missing candidate; try the next conventional location.
      void missing
    }
  }
  return undefined
}

/** Vault-relative candidates for one image reference, in resolution order. */
function imageCandidates(original: string, canvasPath: string, locate: ((fileName: string) => string | undefined) | undefined): string[] {
  const normalized = original.replace(/\\/g, '/').replace(/^\.\//, '')
  const out: string[] = []
  const relative = normalized.length > 0 && !normalized.startsWith('/') && !/^[a-z]:/i.test(normalized) && !normalized.split('/').includes('..')
  if (relative) {
    const base = baseName(normalized)
    const perCanvas = attachmentFolderFor(canvasPath)
    out.push(normalized)
    const dir = canvasPath.includes('/') ? canvasPath.slice(0, canvasPath.lastIndexOf('/')) : ''
    if (dir !== '') out.push(`${dir}/${normalized}`)
    // Bare names and legacy `附件/<file>` references may now live in the owning
    // canvas' folder; the `附件/` root stays as the fallback.
    const bare = base === normalized || normalized === `附件/${base}` || normalized === `Pur画布/附件/${base}`
    if (base.length > 0 && bare) out.push(`${perCanvas}/${base}`, `Pur画布/附件/${base}`, `附件/${base}`)
    else out.push(`Pur画布/${normalized}`, `Pur画布/附件/${normalized}`, `附件/${normalized}`)
  }
  if (locate !== undefined) {
    const found = locate(normalized) ?? locate(baseName(normalized))
    if (found !== undefined) out.push(found)
  }
  return [...new Set(out)]
}

/** Axis-aligned box shared by every node element. */
interface BoxElement {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** Card centre and fixed box size, keeping auto-size notes at the element origin. */
function cardCenter(element: BoxElement): { x: number; y: number } {
  const width = positive(element.w, 0)
  const height = positive(element.h, 0)
  return { x: element.x + width / 2, y: element.y + height / 2 }
}

/** Build the note item shared by all card kinds. */
function makeNote(
  center: { x: number; y: number },
  html: string,
  width: number,
  height: number,
  options: {
    readonly backgroundColor?: string
    readonly textColor?: string
    readonly opacity?: number
    readonly locked?: boolean
    readonly rotation?: number
    readonly name?: string
  },
): PurefNoteItem {
  return {
    type: 'note',
    x: center.x,
    y: center.y,
    width,
    height,
    html,
    ...(options.backgroundColor === undefined ? {} : { backgroundColor: options.backgroundColor }),
    ...(options.textColor === undefined ? {} : { textColor: options.textColor }),
    ...(options.opacity === undefined ? {} : { opacity: options.opacity }),
    ...(options.locked === undefined ? {} : { locked: options.locked }),
    ...(options.rotation === undefined ? {} : { rotation: options.rotation }),
    ...(options.name === undefined ? {} : { name: options.name }),
  }
}

/** Build a text card's note: title pill plus body, colours and background preserved. */
function textNode(element: PurTextElement): PurefNoteItem {
  const fontSize = fontSizeOf(element.fontSize, 14)
  const color = parseColor(element.color, TEXT_COLOR)
  const colorHex = rgbHex(color)
  const title = (element.title ?? '').trim()
  const content = element.content ?? ''
  const parts: string[] = []
  if (title !== '') parts.push(noteParagraph(title, { bold: true, color: colorHex }))
  if (content !== '' || title === '') parts.push(noteParagraph(content, { bold: element.bold === true, color: colorHex }))
  const html = noteDocument(element.fontFamily ?? 'sans-serif', fontSize, colorHex, false, parts.join(''))
  let background: string | undefined
  if (element.bgColor !== undefined) {
    const base = parseColor(element.bgColor, { red: 32, green: 34, blue: 38, alpha: 230 })
    background = rgbaHex(withAlpha(base, element.bgOpacity ?? 0.92))
  }
  const width = noteSize(element.w)
  const height = noteSize(element.h)
  return makeNote(cardCenter(element), html, width, height, {
    ...(background === undefined ? {} : { backgroundColor: background }),
    textColor: colorHex,
    ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
    ...(element.locked === undefined ? {} : { locked: element.locked }),
    ...(element.rotation === undefined ? {} : { rotation: element.rotation }),
    ...(title === '' ? {} : { name: title }),
  })
}

/** Build a note-link card's note: visible title plus its link target. */
function noteLinkNode(element: PurNoteLinkElement): PurefNoteItem {
  const fontSize = fontSizeOf(element.fontSize, 14)
  const firstLine = (element.content || '').split('\n').map(line => line.trim()).find(line => line !== '')
  const link = element.link.trim()
  const title = (firstLine ?? '').replace(/^#+\s*/, '') || baseName(link) || link || 'Note'
  const parts: string[] = [noteParagraph(title, { bold: true, color: rgbHex(WHITE), size: fontSize })]
  if (link !== '') parts.push(noteParagraph(link, { color: '#d9d9e6', size: Math.max(9, fontSize - 3) }))
  const secondary = (element.note ?? '').trim()
  if (secondary !== '') parts.push(noteParagraph(secondary, { color: '#d9d9e6', size: Math.max(9, fontSize - 3) }))
  const html = noteDocument(element.fontFamily ?? 'sans-serif', fontSize, rgbHex(WHITE), false, parts.join(''))
  const base = parseColor(element.cardColor, LINK_BACKGROUND)
  return makeNote(cardCenter(element), html, noteSize(element.w), noteSize(element.h), {
    backgroundColor: rgbaHex(base),
    textColor: rgbHex(WHITE),
    ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
    ...(element.locked === undefined ? {} : { locked: element.locked }),
    ...(element.rotation === undefined ? {} : { rotation: element.rotation }),
    name: title,
  })
}

/** Build a code node's note: title, pin labels and evaluable body. */
function codeNodeNode(element: PurCodeNodeElement): PurefNoteItem {
  const fontSize = fontSizeOf(element.fontSize, 13)
  const title = (element.title ?? '').trim() || (element.content || '').split('\n').map(line => line.trim()).find(line => line !== '') || 'Code'
  const color = parseColor(element.textColor, CODE_COLOR)
  const colorHex = rgbHex(color)
  const parts: string[] = [noteParagraph(title, { bold: true, color: colorHex, size: fontSize })]
  const inputs = (element.inputs ?? []).map(pin => pin.label.trim()).filter(label => label !== '')
  const outputs = (element.outputs ?? []).map(pin => pin.label.trim()).filter(label => label !== '')
  if (inputs.length > 0 || outputs.length > 0) {
    const wiring = `${inputs.join(', ')}${outputs.length > 0 ? ` → ${outputs.join(', ')}` : ''}`
    parts.push(noteParagraph(wiring, { color: '#b8b8c2', size: Math.max(9, fontSize - 2) }))
  }
  const code = (element.code ?? element.content ?? '').trim()
  if (code !== '') parts.push(noteParagraph(code, { color: colorHex, mono: true, size: Math.max(9, fontSize - 1) }))
  const html = noteDocument(element.fontFamily ?? 'sans-serif', fontSize, colorHex, false, parts.join(''))
  let background: string | undefined
  if (element.bgColor !== undefined) background = rgbaHex(parseColor(element.bgColor, { red: 32, green: 34, blue: 38, alpha: 235 }))
  return makeNote(cardCenter(element), html, noteSize(element.w), noteSize(element.h), {
    ...(background === undefined ? {} : { backgroundColor: background }),
    textColor: colorHex,
    ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
    ...(element.locked === undefined ? {} : { locked: element.locked }),
    ...(element.rotation === undefined ? {} : { rotation: element.rotation }),
    name: title,
  })
}

/** The label text of one group, trimmed; empty when it has none. */
function groupLabel(group: PurGroupElement): string {
  return (group.content ?? '').trim()
}

/** A transparent note showing a group's title above its frame, as the canvas draws it. */
function groupLabelNode(group: PurGroupElement): PurefNoteItem | undefined {
  const label = groupLabel(group)
  if (label === '') return undefined
  const fontSize = fontSizeOf(group.fontSize, 12)
  const font = group.fontFamily ?? 'sans-serif'
  const color = GROUP_LABEL_COLOR
  const { width, height } = labelBox(label, fontSize)
  const left = group.x + 4
  const top = group.y - height - 2
  const html = noteDocument(font, fontSize, rgbHex(color), true, noteParagraph(label, { bold: true, color: rgbHex(color) }))
  return makeNote({ x: left + width / 2, y: top + height / 2 }, html, width, height, {
    backgroundColor: TRANSPARENT,
    textColor: rgbHex(color),
    name: label,
    ...(group.locked === undefined ? {} : { locked: group.locked }),
  })
}

/** A transparent blue label above a renamed image card, matching its title pill on the canvas. */
function imageTitleNode(element: PurImageElement): PurefNoteItem | undefined {
  const title = (element.title ?? '').trim()
  if (title === '') return undefined
  const fontSize = Math.max(8, Math.min(24, Math.round((element.fontSize ?? 12) * 0.8)))
  const color = { red: 74, green: 158, blue: 255, alpha: 255 }
  const { width, height } = labelBox(title, fontSize)
  // The pill sits flush above the card, so the transparent note's padding is
  // offset downward instead of moving the visible text further up.
  const left = element.x + 5
  const top = element.y - height + 6
  const html = noteDocument('sans-serif', fontSize, rgbHex(color), true, noteParagraph(title, { bold: true, color: rgbHex(color) }))
  return makeNote({ x: left + width / 2, y: top + height / 2 }, html, width, height, {
    backgroundColor: TRANSPARENT,
    textColor: rgbHex(color),
    name: title,
    ...(element.locked === undefined ? {} : { locked: element.locked }),
  })
}

/**
 * Fallback for a group with no exportable children: PureRef derives a group's
 * frame from its contents, so an empty group becomes a label note inside the
 * old frame bounds instead of a zero-sized group.
 */
function emptyGroupNode(group: PurGroupElement): PurefNoteItem | undefined {
  const label = groupLabel(group)
  if (label === '') return undefined
  const fontSize = fontSizeOf(group.fontSize, 12)
  const color = GROUP_LABEL_COLOR
  const html = noteDocument(group.fontFamily ?? 'sans-serif', fontSize, rgbHex(color), true, noteParagraph(label, { bold: true, color: rgbHex(color) }))
  const width = noteSize(group.w)
  const height = noteSize(group.h)
  return makeNote(cardCenter(group), html, width, height, {
    backgroundColor: TRANSPARENT,
    textColor: rgbHex(color),
    ...(group.locked === undefined ? {} : { locked: group.locked }),
    name: label,
  })
}

/** Build the note item for one image card using its resolved resource. */
function imageNode(element: PurImageElement, resource: PurefImageResource): PurefImageItem {
  const width = positive(element.w, resource.width)
  const height = positive(element.h, resource.height)
  return {
    type: 'image',
    x: element.x + width / 2,
    y: element.y + height / 2,
    width,
    height,
    image: resource,
    ...(element.title !== undefined && element.title.trim() !== '' ? { name: element.title.trim() } : { name: imageLabel(element) }),
    ...(element.flipH === true ? { flipH: true } : {}),
    ...(element.flipV === true ? { flipV: true } : {}),
    ...(element.opacity === undefined ? {} : { opacity: element.opacity }),
    ...(element.locked === undefined ? {} : { locked: element.locked }),
    ...(element.rotation === undefined ? {} : { rotation: element.rotation }),
  }
}

/** Collect every line in the element tree, groups included. */
function collectLines(elements: readonly PurElement[]): PurLineElement[] {
  const lines: PurLineElement[] = []
  for (const element of elements) {
    if (element.type === 'line') lines.push(element)
    if (element.type === 'group') lines.push(...collectLines(element.children))
  }
  return lines
}

/** World point a line endpoint attaches to, mirroring the canvas renderer. */
function endpointOf(elements: readonly PurElement[], nodeId: string, pinId: string | undefined): { x: number; y: number } | null {
  const rect = worldRect(elements, nodeId)
  if (rect === null) return null
  if (pinId !== undefined && pinId !== '') {
    const pin = pinWorldPosition(elements, nodeId, pinId)
    if (pin !== null) return { x: pin.x, y: pin.y }
  }
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
}

/** World start and end of one connection; detached lines carry their own box. */
function lineEnds(elements: readonly PurElement[], line: PurLineElement): { start: { x: number; y: number }; end: { x: number; y: number } } | null {
  if (line.from === '' && line.to === '') {
    if (line.x === undefined || line.y === undefined) return null
    return { start: { x: line.x, y: line.y }, end: { x: line.x + (line.w ?? 0), y: line.y + (line.h ?? 0) } }
  }
  const start = endpointOf(elements, line.from, line.fromPin)
  const end = endpointOf(elements, line.to, line.toPin)
  if (start === null || end === null) return null
  return { start, end }
}

/** Move/line/cubic path matching the canvas routing for one connection. */
function linePath(style: PurLineElement['style'], start: { x: number; y: number }, end: { x: number; y: number }): PurefPathElement[] {
  if (style === 'straight') return [{ type: 0, x: start.x, y: start.y }, { type: 1, x: end.x, y: end.y }]
  if (style === 'rect') {
    const midX = (start.x + end.x) / 2
    return [
      { type: 0, x: start.x, y: start.y },
      { type: 1, x: midX, y: start.y },
      { type: 1, x: midX, y: end.y },
      { type: 1, x: end.x, y: end.y },
    ]
  }
  const control = Math.max(50, Math.abs(end.x - start.x) * 0.5)
  return [
    { type: 0, x: start.x, y: start.y },
    { type: 2, x: start.x + control, y: start.y },
    { type: 3, x: end.x - control, y: end.y },
    { type: 3, x: end.x, y: end.y },
  ]
}

/** Arrowhead outline approximated with three stroke segments. */
function arrowPath(start: { x: number; y: number }, end: { x: number; y: number }, size: number): PurefPathElement[] {
  const angle = Math.atan2(end.y - start.y, end.x - start.x)
  const tipX = end.x - Math.cos(angle) * size * 0.6
  const tipY = end.y - Math.sin(angle) * size * 0.6
  const leftX = tipX - Math.sin(angle) * size * 0.5
  const leftY = tipY + Math.cos(angle) * size * 0.5
  const rightX = tipX + Math.sin(angle) * size * 0.5
  const rightY = tipY - Math.cos(angle) * size * 0.5
  return [
    { type: 0, x: end.x, y: end.y },
    { type: 1, x: leftX, y: leftY },
    { type: 1, x: rightX, y: rightY },
    { type: 1, x: end.x, y: end.y },
  ]
}

/**
 * Turn one connection into a drawing item plus an optional transparent label note.
 * @param elements - top-level elements, for endpoint lookup.
 * @param line - connection to export.
 * @returns nodes and the counts they contribute.
 */
function lineNodes(elements: readonly PurElement[], line: PurLineElement): { readonly nodes: readonly PurefNode[]; readonly drawings: number; readonly notes: number } {
  const ends = lineEnds(elements, line)
  if (ends === null) return { nodes: [], drawings: 0, notes: 0 }
  const isPin = Boolean(line.fromPin || line.toPin)
  const color = isPin ? PIN_LINE_COLOR : parseColor(line.color, LINE_COLOR)
  const width = positive(line.width, isPin ? 2.5 : 2)
  const routed = linePath(line.style, ends.start, ends.end)
  const strokes: PurefStroke[] = [{
    path: routed,
    rgba: color,
    width,
    dashed: !isPin,
  }]
  if (line.arrow !== false) {
    const arrowSize = positive(line.arrowSize, 10)
    strokes.push({
      path: arrowPath(ends.start, ends.end, arrowSize),
      rgba: color,
      width: Math.max(1.25, width * 0.75),
    })
  }
  const drawing: PurefDrawingItem = {
    type: 'drawing',
    x: 0,
    y: 0,
    strokes,
    ...(line.opacity === undefined ? {} : { opacity: line.opacity }),
    ...(line.locked === undefined ? {} : { locked: line.locked }),
    ...(line.content !== undefined && line.content.trim() !== '' ? { name: line.content.trim() } : {}),
  }
  const nodes: PurefNode[] = [drawing]
  let notes = 0
  const label = (line.content ?? '').trim()
  if (label !== '') {
    const fontSize = fontSizeOf(line.fontSize, 12)
    const labelColor = parseColor(line.textColor ?? line.color, LINE_LABEL_COLOR)
    const labelHex = rgbHex(labelColor)
    const { width: labelWidth, height: labelHeight } = labelBox(label, fontSize)
    const html = noteDocument(line.fontFamily ?? 'sans-serif', fontSize, labelHex, false, noteParagraph(label, { color: labelHex }))
    nodes.push(makeNote(
      { x: ends.start.x + (ends.end.x - ends.start.x) / 2, y: ends.start.y + (ends.end.y - ends.start.y) / 2 },
      html,
      labelWidth,
      labelHeight,
      {
        backgroundColor: TRANSPARENT,
        textColor: labelHex,
        name: label,
        ...(line.opacity === undefined ? {} : { opacity: line.opacity }),
        ...(line.locked === undefined ? {} : { locked: line.locked }),
      },
    ))
    notes += 1
  }
  return { nodes, drawings: 1, notes }
}

/** Item counts while the scene tree is built. */
interface BuildCounts {
  images: number
  notes: number
  groups: number
  drawings: number
}

/**
 * Build the `.pur` bytes for one canvas element tree.
 * @param elements - top-level canvas elements.
 * @param options - image resolver.
 * @returns the file bytes, item counts and labels of skipped pictures.
 */
export async function buildPurefExport(elements: readonly PurElement[], options: PurefExportOptions): Promise<PurefExportSummary> {
  const images: PurImageElement[] = []
  const collectImages = (list: readonly PurElement[]): void => {
    for (const element of list) {
      if (element.type === 'image') images.push(element)
      else if (element.type === 'group') collectImages(element.children)
    }
  }
  collectImages(elements)
  const skippedImages: string[] = []
  const resources = new Map<PurImageElement, PurefImageResource>()
  const resolved = await Promise.all(images.map(async (element) => {
    try {
      return { element, source: await options.resolveImage(element) }
    } catch {
      // A failing resolver only skips that picture; the rest of the board exports.
      return { element, source: undefined }
    }
  }))
  for (const { element, source } of resolved) {
    if (source === undefined) {
      skippedImages.push(imageLabel(element))
      continue
    }
    const resource = imageResource(element, source)
    if (resource === undefined) {
      skippedImages.push(imageLabel(element))
      continue
    }
    resources.set(element, resource)
  }
  const counts: BuildCounts = { images: 0, notes: 0, groups: 0, drawings: 0 }
  const buildNodes = (list: readonly PurElement[]): PurefNode[] => {
    const out: PurefNode[] = []
    for (const element of list) {
      if (element.type === 'line') continue
      if (element.type === 'group') {
        const children = buildNodes(element.children)
        const label = groupLabel(element)
        if (children.length === 0) {
          const fallback = emptyGroupNode(element)
          if (fallback !== undefined) {
            out.push(fallback)
            counts.notes += 1
          }
          continue
        }
        const labelNode = groupLabelNode(element)
        if (labelNode !== undefined) {
          out.push(labelNode)
          counts.notes += 1
        }
        out.push({
          type: 'group',
          x: element.x,
          y: element.y,
          ...(label === '' ? {} : { name: label }),
          ...(element.bgColor === undefined ? {} : { backgroundColor: rgbaHex(parseColor(element.bgColor, { red: 0, green: 0, blue: 0, alpha: 0 })) }),
          ...(element.locked === undefined ? {} : { locked: element.locked }),
          children,
        })
        counts.groups += 1
        continue
      }
      if (element.type === 'image') {
        const resource = resources.get(element)
        if (resource === undefined) continue
        const titleNode = imageTitleNode(element)
        if (titleNode !== undefined) {
          out.push(titleNode)
          counts.notes += 1
        }
        out.push(imageNode(element, resource))
        counts.images += 1
        continue
      }
      if (element.type === 'text') {
        out.push(textNode(element))
        counts.notes += 1
        continue
      }
      if (element.type === 'note-link') {
        out.push(noteLinkNode(element))
        counts.notes += 1
        continue
      }
      out.push(codeNodeNode(element))
      counts.notes += 1
    }
    return out
  }
  const items: PurefNode[] = []
  for (const line of collectLines(elements)) {
    const built = lineNodes(elements, line)
    items.push(...built.nodes)
    counts.drawings += built.drawings
    counts.notes += built.notes
  }
  items.push(...buildNodes(elements))
  const bytes = await writePurefFile({ items })
  return { bytes, ...counts, skippedImages }
}

/**
 * Build a canvas export and write it under `收件箱/` with a non-colliding name.
 * @param request - vault root, asset folder, canvas path and elements.
 * @returns the written path and counts, or undefined when nothing can be exported.
 */
export async function exportPurefToVault(request: PurefVaultExportRequest): Promise<PurefVaultExportResult | undefined> {
  const files = new VaultFiles(request.root)
  const summary = await buildPurefExport(request.elements, {
    resolveImage: element => resolveImageElement(files, request.assetsFolder, request.canvasPath, request.locate, element),
  })
  if (summary.images + summary.notes + summary.groups + summary.drawings === 0) return undefined
  const base = safeFileName((request.name ?? '').trim() || fileBaseName(request.canvasPath))
  let path = `${PUREF_EXPORT_DIR}/${base}.pur`
  let counter = 1
  while (await files.exists(path)) {
    path = `${PUREF_EXPORT_DIR}/${base}_${counter}.pur`
    counter += 1
  }
  await files.writeBytes(path, summary.bytes)
  return {
    path,
    images: summary.images,
    notes: summary.notes,
    groups: summary.groups,
    drawings: summary.drawings,
    skippedImages: summary.skippedImages,
  }
}
