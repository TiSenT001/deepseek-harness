/**
 * Reader for the legacy PureRef document container (format 1.10, QDataStream).
 *
 * The file starts with a small header and a run of embedded PNG/JPEG blobs, then
 * a linked list of item records. Each record carries a Qt QTransform, an item
 * id, z order, a child-note count and either an image binding or a Qt rich-text
 * note. Notes parented to an item store a local transform and follow the parent;
 * their world transform is composed before placement. A directory after the
 * records maps each embedded picture offset to its item id.
 * @module dsh-obsidian-vault/vault/pur-legacy
 */

import type { ImportedElement } from './pur-import.ts'
import { richTextStyle, richTextToPlain } from './pur-sqlite.ts'
import { measureNoteBox } from './pur-text-box.ts'

/** Embedded picture handed to the legacy reader after the container scan. */
export interface LegacyPicture {
  /** Byte offset of the picture in the document. */
  readonly offset: number
  /** Raw picture bytes. */
  readonly bytes: Uint8Array
}

/** Elements recovered from one legacy document. */
export interface LegacyPurImportResult {
  /** Imported images and notes, in z order. */
  readonly elements: readonly ImportedElement[]
  /** Image items whose pictures could not be recovered. */
  readonly skipped: number
}

type LegacyKind = 'image' | 'text'

interface LegacyRecord {
  readonly start: number
  readonly end: number
  readonly kind: LegacyKind
  readonly itemId: number
  readonly z: number
  readonly transform: readonly number[]
  /** Number of following text items parented to this item. */
  readonly childCount: number
}

/** A located record before its class-specific payload has been read. */
interface LegacyRecordRef {
  readonly start: number
  readonly next: number
  readonly kind: LegacyKind
  readonly nameStart: number
}

interface LegacyImageRecord extends LegacyRecord {
  readonly kind: 'image'
  readonly halfWidth: number
  readonly halfHeight: number
}

interface LegacyTextRecord extends LegacyRecord {
  readonly kind: 'text'
  readonly text: string
  /** Font size before the item's own or inherited scale is applied. */
  readonly fontSize: number
  readonly bold: boolean
}

type LegacyImage = LegacyImageRecord
type LegacyText = LegacyTextRecord

const IMAGE_CLASS = 'GraphicsImageItem'
const TEXT_CLASS = 'GraphicsTextItem'

/** Length of the fixed prologue each item record carries before its class name. */
const RECORD_POINTER = 8
const STRING_LENGTH = 4

const IMAGE_NAME_BYTES = IMAGE_CLASS.length * 2
const TEXT_NAME_BYTES = TEXT_CLASS.length * 2

/** Byte offset of the leading double before an image record's QTransform. */
const IMAGE_TRANSFORM = 8
/** Byte offset of the natural half-size pair in an image record payload. */
const IMAGE_HALF_SIZE = 140

const DOCTYPE = utf16be('<!DOCTYPE')

/**
 * Encode ASCII as the big-endian UTF-16 units a QDataStream QString carries.
 * @param value - ASCII marker to encode.
 * @returns its UTF-16BE bytes.
 */
function utf16be(value: string): Buffer {
  const bytes = Buffer.alloc(value.length * 2)
  for (let index = 0; index < value.length; index += 1) bytes.writeUInt16BE(value.charCodeAt(index), index * 2)
  return bytes
}

/**
 * Decode a nullable QDataStream QString.
 * @param bytes - document bytes.
 * @param offset - offset of the four byte length prefix.
 * @returns the next offset and the string, or undefined for a malformed field.
 */
function readQString(bytes: Buffer, offset: number): { readonly next: number; readonly value: string | null } | undefined {
  if (offset < 0 || offset + STRING_LENGTH > bytes.length) return undefined
  const length = bytes.readInt32BE(offset)
  if (length === -1) return { next: offset + STRING_LENGTH, value: null }
  if (length < 0 || (length & 1) !== 0 || offset + STRING_LENGTH + length > bytes.length) return undefined
  const value = Buffer.from(bytes.subarray(offset + STRING_LENGTH, offset + STRING_LENGTH + length))
  value.swap16()
  return { next: offset + STRING_LENGTH + length, value: value.toString('utf16le') }
}

/**
 * Decode one QTransform written as nine big-endian doubles.
 * @param bytes - document bytes.
 * @param offset - offset of the first double.
 * @returns the nine values, or undefined when they are not a transform.
 */
function readTransform(bytes: Buffer, offset: number): readonly number[] | undefined {
  if (offset < 0 || offset + 72 > bytes.length) return undefined
  const values: number[] = []
  for (let index = 0; index < 9; index += 1) {
    const value = bytes.readDoubleBE(offset + index * 8)
    if (!Number.isFinite(value)) return undefined
    values.push(value)
  }
  // Every PureRef item transform is affine and ends with 1.
  if (Math.abs((values[8] ?? 0) - 1) > 1e-6) return undefined
  return values
}

/**
 * Compose two PureRef item transforms as parent followed by child. Each stored
 * transform maps a local point to its parent's coordinates; Qt stores the
 * matrix in row-vector order, so the translation lives in entries 6 and 7.
 * @param parent - transform of the containing item.
 * @param child - transform of the contained item.
 * @returns the transform mapping the child's local coordinates to the scene.
 */
function composeTransforms(parent: readonly number[], child: readonly number[]): readonly number[] {
  const p0 = parent[0] ?? 1
  const p1 = parent[1] ?? 0
  const p3 = parent[3] ?? 0
  const p4 = parent[4] ?? 1
  const p6 = parent[6] ?? 0
  const p7 = parent[7] ?? 0
  const c0 = child[0] ?? 1
  const c1 = child[1] ?? 0
  const c3 = child[3] ?? 0
  const c4 = child[4] ?? 1
  const c6 = child[6] ?? 0
  const c7 = child[7] ?? 0
  return [
    p0 * c0 + p3 * c1,
    p1 * c0 + p4 * c1,
    0,
    p0 * c3 + p3 * c4,
    p1 * c3 + p4 * c4,
    0,
    p0 * c6 + p3 * c7 + p6,
    p1 * c6 + p4 * c7 + p7,
    1,
  ]
}

/**
 * Locate the chain of item records. Every record starts with a qint64 pointing at
 * the next record, followed by the class name; the longest such chain is the
 * document's item list.
 * @param bytes - document bytes.
 * @returns the records in chain order, or an empty array when none exist.
 */
function findRecords(bytes: Buffer): readonly LegacyRecordRef[] {
  const candidates: LegacyRecordRef[] = []
  for (const [kind, name] of [['image', IMAGE_CLASS], ['text', TEXT_CLASS]] as const) {
    const pattern = utf16be(name)
    let at = -1
    while ((at = bytes.indexOf(pattern, at + 1)) >= 0) {
      if (at < RECORD_POINTER + STRING_LENGTH) continue
      if (bytes.readUInt32BE(at - STRING_LENGTH) !== pattern.length) continue
      const start = at - RECORD_POINTER - STRING_LENGTH
      if (start + RECORD_POINTER > bytes.length) continue
      const next = readUint64(bytes, start)
      if (next <= start || next > bytes.length) continue
      candidates.push({ start, next, kind, nameStart: at })
    }
  }
  if (candidates.length === 0) return []
  const byStart = new Map(candidates.map(candidate => [candidate.start, candidate]))
  let best: readonly LegacyRecordRef[] = []
  for (const candidate of candidates) {
    const chain: LegacyRecordRef[] = []
    const seen = new Set<number>()
    let current: (typeof candidates)[number] | undefined = candidate
    while (current !== undefined && !seen.has(current.start)) {
      seen.add(current.start)
      chain.push(current)
      current = byStart.get(current.next)
    }
    if (chain.length > best.length) best = chain
  }
  return best
}

/**
 * Read a non-negative database pointer.
 * @param bytes - document bytes.
 * @param offset - offset of the big-endian qint64.
 * @returns the value as a safe integer, or Infinity when it cannot point into the file.
 */
function readUint64(bytes: Buffer, offset: number): number {
  const value = bytes.readBigUInt64BE(offset)
  return value > BigInt(Number.MAX_SAFE_INTEGER) ? Number.POSITIVE_INFINITY : Number(value)
}

/**
 * Read the natural pixel dimensions from a picture header.
 * @param bytes - picture bytes.
 * @returns width and height, or undefined for an unrecognised format.
 */
function pictureDimensions(bytes: Uint8Array): { readonly width: number; readonly height: number } | undefined {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes.length >= 24) {
    const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    return { width: view.readUInt32BE(16), height: view.readUInt32BE(20) }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let offset = 2
    while (offset + 3 < view.length) {
      if (view[offset] !== 0xff) return undefined
      while (view[offset + 1] === 0xff) offset += 1
      const marker = view[offset + 1] ?? 0
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2
        continue
      }
      if (offset + 4 > view.length) return undefined
      const length = view.readUInt16BE(offset + 2)
      if (length < 2 || offset + 2 + length > view.length) return undefined
      const sof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)
        || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)
      if (sof) {
        if (offset + 9 > view.length) return undefined
        return { height: view.readUInt16BE(offset + 5), width: view.readUInt16BE(offset + 7) }
      }
      offset += 2 + length
    }
  }
  return undefined
}

/**
 * Whether an image record's natural size agrees with its embedded picture.
 * @param record - parsed image record.
 * @param picture - embedded picture.
 * @returns true when the dimensions match, or when the picture format is unknown.
 */
function sameSize(record: LegacyImageRecord, picture: LegacyPicture): boolean {
  const size = pictureDimensions(picture.bytes)
  if (size === undefined) return true
  const tolerance = (expected: number) => Math.max(2, expected * 0.02)
  return Math.abs(size.width - record.halfWidth * 2) <= tolerance(record.halfWidth * 2)
    && Math.abs(size.height - record.halfHeight * 2) <= tolerance(record.halfHeight * 2)
}

/**
 * Decode one item record, reading its class-specific fields and transform.
 * @param bytes - document bytes.
 * @param record - chain record with its byte bounds.
 * @returns the parsed item, or undefined when the record is malformed.
 */
function decodeRecord(bytes: Buffer, record: LegacyRecordRef): LegacyImageRecord | LegacyTextRecord | undefined {
  if (record.kind === 'image') {
    const pathStart = record.nameStart + IMAGE_NAME_BYTES
    const path = readQString(bytes, pathStart)
    if (path === undefined) return undefined
    const hash = readQString(bytes, path.next)
    if (hash === undefined) return undefined
    const payload = hash.next
    if (payload + IMAGE_HALF_SIZE + 16 > record.next) return undefined
    const transform = readTransform(bytes, payload + IMAGE_TRANSFORM)
    if (transform === undefined) return undefined
    const itemId = bytes.readInt32BE(payload + IMAGE_TRANSFORM + 72)
    const z = bytes.readDoubleBE(payload + IMAGE_TRANSFORM + 76)
    const halfWidth = Math.abs(bytes.readDoubleBE(payload + IMAGE_HALF_SIZE))
    const halfHeight = Math.abs(bytes.readDoubleBE(payload + IMAGE_HALF_SIZE + 8))
    if (itemId < 0 || !Number.isFinite(z) || !(halfWidth > 0) || !(halfHeight > 0)) return undefined
    // Crop points sit between the crop fields and the text-children count.
    let childCount = 0
    if (payload + 168 <= record.next) {
      const pointCount = bytes.readUInt32BE(payload + 164)
      const countAt = payload + 168 + pointCount * 20 + 21
      if (pointCount <= 1024 && countAt + 4 <= record.next) childCount = bytes.readUInt32BE(countAt)
    }
    return { start: record.start, end: record.next, itemId, z, transform, halfWidth, halfHeight, childCount, kind: 'image' }
  }
  const name = readQString(bytes, record.nameStart + TEXT_NAME_BYTES)
  if (name === undefined) return undefined
  const transform = readTransform(bytes, name.next)
  if (transform === undefined) return undefined
  const headerEnd = name.next + 72
  if (headerEnd + 12 > record.next) return undefined
  const itemId = bytes.readInt32BE(headerEnd)
  const z = bytes.readDoubleBE(headerEnd + 4)
  if (itemId < 0 || !Number.isFinite(z)) return undefined
  // The style block follows z; two fixed bytes then the text-children count.
  const childCount = headerEnd + 38 <= record.next ? bytes.readUInt32BE(headerEnd + 34) : 0
  const html = readNoteHtml(bytes, headerEnd + 12, record.next)
  const plain = html === undefined ? '' : richTextToPlain(html).trim()
  const text = plain !== '' ? plain : (name.value ?? '').trim()
  if (text === '') return undefined
  const style = html === undefined ? undefined : richTextStyle(html)
  const base = style?.fontSize ?? 22
  return { start: record.start, end: record.next, itemId, z, transform, childCount, kind: 'text', text, fontSize: base, bold: style?.bold === true }
}

/**
 * Read the HTML document of a note record. The document is a UTF-16BE QString
 * whose length prefix sits immediately before the doctype.
 * @param bytes - document bytes.
 * @param start - first byte after the item header.
 * @param end - end of this record.
 * @returns the decoded HTML, or undefined when it is missing or malformed.
 */
function readNoteHtml(bytes: Buffer, start: number, end: number): string | undefined {
  const at = bytes.indexOf(DOCTYPE, start)
  if (at < 0 || at + DOCTYPE.length > end) return undefined
  const lengthAt = at - STRING_LENGTH
  if (lengthAt < start) return undefined
  const length = bytes.readInt32BE(lengthAt)
  if (length < 0 || (length & 1) !== 0 || at + length > end) return undefined
  const html = Buffer.from(bytes.subarray(at, at + length))
  html.swap16()
  return html.toString('utf16le')
}

/**
 * Pair embedded pictures with image records. After the folder name, the scene
 * directory stores one 20-byte entry per picture: item id, start offset and end
 * offset. That survives mixed image formats and a missing picture; dimension
 * matching guards against unrelated offsets.
 * @param bytes - document bytes.
 * @param tailStart - first byte after the item chain.
 * @param images - parsed image records.
 * @param pictures - embedded pictures in file order.
 * @returns image record item id to picture.
 */
function mapPictures(
  bytes: Buffer,
  tailStart: number,
  images: readonly LegacyImageRecord[],
  pictures: readonly LegacyPicture[],
): Map<number, LegacyPicture> {
  const result = new Map<number, LegacyPicture>()
  const recordsById = new Map(images.map(record => [record.itemId, record]))
  const byOffset = new Map(pictures.map(picture => [picture.offset, picture]))
  const folder = readQString(bytes, tailStart)
  if (folder !== undefined) {
    for (let offset = folder.next; offset + 20 <= bytes.length; offset += 20) {
      const itemId = bytes.readUInt32BE(offset)
      const start = readUint64(bytes, offset + 4)
      const record = recordsById.get(itemId)
      const picture = byOffset.get(start)
      if (record === undefined || picture === undefined || result.has(itemId)) continue
      if (!sameSize(record, picture)) continue
      result.set(itemId, picture)
    }
  }
  if (result.size > 0) return result
  // Documents without a readable directory still preserve order: pictures are
  // stored in file order and image items by ascending item id.
  const remaining = [...pictures].sort((a, b) => a.offset - b.offset)
  let cursor = 0
  for (const record of [...images].sort((a, b) => a.itemId - b.itemId)) {
    while (cursor < remaining.length && !sameSize(record, remaining[cursor]!)) cursor += 1
    const picture = remaining[cursor]
    if (picture === undefined) break
    result.set(record.itemId, picture)
    cursor += 1
  }
  return result
}

/**
 * Import one legacy `.pur` document with its real layout and notes.
 * @param bytes - raw document bytes, after any `.purz` decompression.
 * @param pictures - embedded pictures recovered from the same bytes.
 * @param store - callback storing one picture and returning its `pur-asset:` ref.
 * @returns imported elements and the number of image items without a picture, or
 *   undefined when the document is not a legacy container.
 */
export async function importLegacyPur(
  bytes: Buffer,
  pictures: readonly LegacyPicture[],
  store: (name: string, data: Uint8Array) => Promise<string | undefined>,
): Promise<LegacyPurImportResult | undefined> {
  const chain = findRecords(bytes)
  if (chain.length === 0) return undefined
  const decoded: (LegacyImageRecord | LegacyTextRecord)[] = []
  for (const raw of chain) {
    const record = decodeRecord(bytes, raw)
    if (record !== undefined) decoded.push(record)
  }
  const images = decoded.filter((record): record is LegacyImage => record.kind === 'image')
  const texts = decoded.filter((record): record is LegacyText => record.kind === 'text')
  if (images.length === 0 && texts.length === 0) return undefined
  const tailStart = chain.at(-1)?.next ?? bytes.length
  const pictureById = mapPictures(bytes, Math.min(tailStart, bytes.length), images, pictures)
  const zipped: { readonly element: ImportedElement; readonly z: number; readonly itemId: number }[] = []
  let skipped = 0
  // Parent notes carry the following text records as children. Their stored
  // transforms are relative to the parent, so resolve the tree before placing
  // anything; a missing or non-text record ends a parent's child run.
  const placed: { readonly record: LegacyImageRecord | LegacyTextRecord; readonly world: readonly number[] }[] = []
  let cursor = 0
  const visit = (parentWorld: readonly number[] | undefined): void => {
    if (cursor >= decoded.length) return
    const record = decoded[cursor]!
    cursor += 1
    const world = parentWorld === undefined ? record.transform : composeTransforms(parentWorld, record.transform)
    placed.push({ record, world })
    for (let child = 0; child < record.childCount; child += 1) {
      if (cursor >= decoded.length || decoded[cursor]!.kind !== 'text') break
      visit(world)
    }
  }
  while (cursor < decoded.length) visit(undefined)
  for (const { record, world } of placed) {
    if (record.kind === 'image') {
      const picture = pictureById.get(record.itemId)
      if (picture === undefined) {
        skipped += 1
        continue
      }
      const scaleX = Math.hypot(world[0] ?? 1, world[1] ?? 0)
      const scaleY = Math.hypot(world[3] ?? 0, world[4] ?? 1)
      const width = record.halfWidth * 2 * scaleX
      const height = record.halfHeight * 2 * scaleY
      if (!(width > 0) || !(height > 0)) {
        skipped += 1
        continue
      }
      const isPng = picture.bytes[0] === 0x89 && picture.bytes[1] === 0x50
      const ref = await store(`legacy-${record.itemId}.${isPng ? 'png' : 'jpg'}`, picture.bytes)
      if (ref === undefined) {
        skipped += 1
        continue
      }
      const determinant = (world[0] ?? 0) * (world[4] ?? 0)
        - (world[1] ?? 0) * (world[3] ?? 0)
      const rotation = Math.atan2(world[1] ?? 0, world[0] ?? 1) * (180 / Math.PI)
      zipped.push({
        itemId: record.itemId,
        z: record.z,
        element: {
          type: 'image',
          ref,
          // A QGraphicsItem's transform places its centered local geometry; the
          // stored translation is the picture's centre, not its top-left corner.
          x: (world[6] ?? 0) - width / 2,
          y: (world[7] ?? 0) - height / 2,
          w: width,
          h: height,
          ...(Math.abs(rotation) < 0.01 ? {} : { rotation }),
          ...(determinant < 0 ? { flipH: true } : {}),
        },
      })
      continue
    }
    const scale = Math.hypot(world[0] ?? 1, world[1] ?? 0)
    const fontSize = record.fontSize * (scale || 1)
    const box = measureNoteBox(record.text, fontSize)
    const rotation = Math.atan2(world[1] ?? 0, world[0] ?? 1) * (180 / Math.PI)
    zipped.push({
      itemId: record.itemId,
      z: record.z,
      element: {
        type: 'text',
        x: world[6] ?? 0,
        y: world[7] ?? 0,
        w: box.width,
        h: box.height,
        text: record.text,
        fontSize,
        ...(record.bold ? { bold: true } : {}),
        ...(Math.abs(rotation) < 0.01 ? {} : { rotation }),
      },
    })
  }
  if (zipped.length === 0) return undefined
  zipped.sort((a, b) => a.z - b.z || a.itemId - b.itemId)
  return { elements: zipped.map(entry => entry.element), skipped }
}
