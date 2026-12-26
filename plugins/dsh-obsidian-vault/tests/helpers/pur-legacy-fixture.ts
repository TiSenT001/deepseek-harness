/**
 * Fixture builder for the legacy PureRef container (QDataStream 1.10). It lays
 * out embedded pictures, then the item record chain, then the picture directory
 * exactly as the legacy reader expects, without depending on a real user file.
 * @module dsh-obsidian-vault/tests/helpers/pur-legacy-fixture
 */

/** One image item in the synthetic legacy document. */
export interface LegacyFixtureImage {
  readonly itemId: number
  /** Centre x in source world units. */
  readonly x: number
  /** Centre y in source world units. */
  readonly y: number
  readonly scale?: number
  readonly rotation?: number
  readonly z?: number
  /** Natural picture width and height. */
  readonly width: number
  readonly height: number
  /** When true the record has no embedded picture (a missing source image). */
  readonly missing?: boolean
  /** Text notes parented to this image. */
  readonly children?: readonly LegacyFixtureNote[]
}

/** One rich-text note item in the synthetic legacy document. */
export interface LegacyFixtureNote {
  readonly itemId: number
  readonly name: string
  readonly text: string
  /** Top-left x in source world units. */
  readonly x: number
  readonly y: number
  readonly scale?: number
  readonly rotation?: number
  readonly z?: number
  readonly fontSize?: number
  /** Text notes parented to this note; their positions are relative to it. */
  readonly children?: readonly LegacyFixtureNote[]
}

/** Everything the fixture builder accepts. */
export interface LegacyFixtureSpec {
  readonly images: readonly LegacyFixtureImage[]
  readonly notes?: readonly LegacyFixtureNote[]
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/**
 * Encode ASCII text as big-endian UTF-16.
 * @param value - text to encode.
 * @returns the UTF-16BE bytes.
 */
function utf16be(value: string): Buffer {
  const bytes = Buffer.alloc(value.length * 2)
  for (let index = 0; index < value.length; index += 1) bytes.writeUInt16BE(value.charCodeAt(index), index * 2)
  return bytes
}

/**
 * Encode one QDataStream QString.
 * @param value - text to encode.
 * @returns its four byte length prefix and UTF-16BE units.
 */
function qString(value: string): Buffer {
  const text = utf16be(value)
  const prefix = Buffer.alloc(4)
  prefix.writeUInt32BE(text.length, 0)
  return Buffer.concat([prefix, text])
}

/**
 * Build the 80-byte image transform payload: a five byte prologue plus a
 * QTransform's nine big-endian doubles.
 * @param x - centre x.
 * @param y - centre y.
 * @param scale - uniform scale.
 * @param rotation - rotation in degrees.
 * @returns the serialized transform.
 */
function transformPayload(x: number, y: number, scale: number, rotation: number): Buffer {
  const radians = (rotation * Math.PI) / 180
  const cos = Math.cos(radians) * scale
  const sin = Math.sin(radians) * scale
  const values = [cos, sin, 0, -sin, cos, 0, x, y, 1]
  const bytes = Buffer.alloc(72)
  values.forEach((value, index) => bytes.writeDoubleBE(value, index * 8))
  return bytes
}

/**
 * A picture with an IHDR dimension pair and a valid chunk chain. The legacy
 * reader only inspects the header and chunk lengths, so no pixel data is needed.
 * @param width - natural width.
 * @param height - natural height.
 * @returns PNG bytes.
 */
function fixturePng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const chunk = (type: string, data: Buffer): Buffer => {
    const head = Buffer.alloc(4)
    head.writeUInt32BE(data.length, 0)
    return Buffer.concat([head, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)])
  }
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('tEXt', Buffer.alloc(32, 0x41)), chunk('IEND', Buffer.alloc(0))])
}

/**
 * Append a placeholder pointer field and a class record header.
 * @param className - legacy class name.
 * @returns record bytes with an unpatched pointer.
 */
function recordHeader(className: string): Buffer {
  const name = utf16be(className)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(name.length, 0)
  return Buffer.concat([Buffer.alloc(8), length, name])
}

/**
 * Build one image record.
 * @param image - fixture image.
 * @returns record bytes with an unpatched next pointer.
 */
function imageRecord(image: LegacyFixtureImage): Buffer {
  const header = recordHeader('GraphicsImageItem')
  const path = qString(`C:/fixture/${image.itemId}.png`)
  const hash = qString(image.itemId.toString(16).padStart(32, '0'))
  const fixed = Buffer.alloc(164)
  fixed.writeDoubleBE(1, 0)
  transformPayload(image.x, image.y, image.scale ?? 1, image.rotation ?? 0).copy(fixed, 8)
  fixed.writeInt32BE(image.itemId, 80)
  fixed.writeDoubleBE(image.z ?? 1, 84)
  fixed.writeDoubleBE(image.width / 2, 140)
  fixed.writeDoubleBE(image.height / 2, 148)
  const pointCount = Buffer.alloc(4)
  pointCount.writeUInt32BE(5, 0)
  const points = Buffer.alloc(5 * 20)
  const tail = Buffer.alloc(25)
  tail.writeUInt32BE(image.children?.length ?? 0, 21)
  return Buffer.concat([header, path, hash, fixed, pointCount, points, tail])
}

/**
 * Build one note record.
 * @param note - fixture note.
 * @returns record bytes with an unpatched next pointer.
 */
function noteRecord(note: LegacyFixtureNote): Buffer {
  const header = recordHeader('GraphicsTextItem')
  const name = qString(note.name)
  const transform = transformPayload(note.x, note.y, note.scale ?? 1, note.rotation ?? 0)
  const leading = Buffer.alloc(12)
  leading.writeInt32BE(note.itemId, 0)
  leading.writeDoubleBE(note.z ?? 1, 4)
  // Style block after the transform: foreground/background colours, two fixed
  // bytes and the number of text children parented to this note.
  const style = Buffer.alloc(26)
  style[0] = 1
  style.writeUInt16BE(0xffff, 1)
  style.writeUInt16BE(0xe0e0, 3)
  style.writeUInt16BE(0xe0e0, 5)
  style.writeUInt16BE(0xe0e0, 7)
  style[11] = 1
  style.writeUInt16BE(0xffff, 12)
  style.writeUInt16BE(0x1111, 14)
  style.writeUInt16BE(0x1111, 16)
  style.writeUInt16BE(0x1111, 18)
  style.writeUInt32BE(note.children?.length ?? 0, 22)
  const html = Buffer.from(
    `<!DOCTYPE HTML><html><body style="font-size:${note.fontSize ?? 22}px">${note.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</body></html>`,
    'utf16le',
  )
  const swapped = Buffer.from(html)
  swapped.swap16()
  const htmlLength = Buffer.alloc(4)
  htmlLength.writeUInt32BE(swapped.length, 0)
  return Buffer.concat([header, name, transform, leading, style, htmlLength, swapped])
}

/**
 * Build one legacy `.pur` document.
 * @param spec - images and notes to include.
 * @returns complete document bytes.
 */
export function buildLegacyPur(spec: LegacyFixtureSpec): Buffer {
  const header = Buffer.alloc(64, 0)
  const pictures: Buffer[] = []
  const pictureEntries = new Map<number, { readonly start: number; readonly end: number }>()
  let pictureOffset = header.length
  for (const image of spec.images) {
    if (image.missing === true) continue
    const png = fixturePng(image.width, image.height)
    pictureEntries.set(image.itemId, { start: pictureOffset, end: pictureOffset + png.length })
    pictures.push(png)
    pictureOffset += png.length
  }
  const records: { readonly image?: LegacyFixtureImage; readonly note?: LegacyFixtureNote }[] = []
  const appendNote = (note: LegacyFixtureNote): void => {
    records.push({ note })
    for (const child of note.children ?? []) appendNote(child)
  }
  for (const image of spec.images) {
    records.push({ image })
    for (const child of image.children ?? []) appendNote(child)
  }
  for (const note of spec.notes ?? []) appendNote(note)
  const built = records.map(entry => entry.image !== undefined ? imageRecord(entry.image) : noteRecord(entry.note!))
  let recordOffset = header.length + pictures.reduce((sum, picture) => sum + picture.length, 0)
  const starts = built.map((bytes) => {
    const start = recordOffset
    recordOffset += bytes.length
    return start
  })
  const tailStart = recordOffset
  for (let index = 0; index < built.length; index += 1) {
    const next = index + 1 < starts.length ? starts[index + 1]! : tailStart
    built[index]!.writeBigUInt64BE(BigInt(next), 0)
  }
  const directory: Buffer[] = [qString('C:/fixture')]
  for (const image of spec.images) {
    const span = pictureEntries.get(image.itemId)
    if (span === undefined) continue
    const entry = Buffer.alloc(20)
    entry.writeUInt32BE(image.itemId, 0)
    entry.writeBigUInt64BE(BigInt(span.start), 4)
    entry.writeBigUInt64BE(BigInt(span.end), 12)
    directory.push(entry)
  }
  return Buffer.concat([header, ...pictures, ...built, ...directory])
}
