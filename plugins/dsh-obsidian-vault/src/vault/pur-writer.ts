/**
 * Native PureRef 2.x `.pur` writer. A document is a SQLite database whose
 * first bytes were displaced by the PureRef 2.1 header (format version,
 * application version, checksum over the rest of the file, optional
 * thumbnail). The tables and QDataStream value encodings match what PureRef
 * 2.1.3 writes, so the result opens without migration warnings.
 * @module dsh-obsidian-vault/vault/pur-writer
 */
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

/** Red, green, blue and alpha channels in the 0-255 range. */
export interface PurefRgba {
  readonly red: number
  readonly green: number
  readonly blue: number
  readonly alpha: number
}

/** One QPainterPath element: 0 move-to, 1 line-to, 2 cubic start, 3 cubic continuation. */
export interface PurefPathElement {
  readonly type: 0 | 1 | 2 | 3
  readonly x: number
  readonly y: number
}

/** One drawing stroke: a path, colour, width and optional dashed pattern. */
export interface PurefStroke {
  readonly path: readonly PurefPathElement[]
  readonly rgba: PurefRgba
  readonly width: number
  readonly dashed?: boolean
}

/** One embedded picture; bytes are stored in the document and deduplicated by checksum. */
export interface PurefImageResource {
  readonly data: Uint8Array
  readonly format: string
  readonly width: number
  readonly height: number
  readonly source?: string
  readonly origin?: string
}

/** Translation and shared properties of one PureRef item. */
export interface PurefItemBase {
  /** Horizontal translation relative to the parent; images and notes are centred on it. */
  readonly x: number
  /** Vertical translation relative to the parent; images and notes are centred on it. */
  readonly y: number
  readonly name?: string
  readonly opacity?: number
  readonly locked?: boolean
  /** Rotation in degrees; positive turns clockwise on a y-down canvas. */
  readonly rotation?: number
}

/** An embedded picture with a display size that may differ from its pixel size. */
export interface PurefImageItem extends PurefItemBase {
  readonly type: 'image'
  readonly image: PurefImageResource
  /** Displayed width in world units. */
  readonly width: number
  /** Displayed height in world units. */
  readonly height: number
  readonly flipH?: boolean
  readonly flipV?: boolean
}

/** A rich-text note. Width and height are the fixed box size; -1 sizes it automatically. */
export interface PurefNoteItem extends PurefItemBase {
  readonly type: 'note'
  readonly html: string
  readonly width: number
  readonly height: number
  /** `#AARRGGBB`; omitted for PureRef's default note fill. */
  readonly backgroundColor?: string
  /** Text colour used when the HTML carries no inline colour. */
  readonly textColor?: string
  readonly style?: 'comfortable' | 'compact'
}

/** Vector strokes in the item's local coordinates. */
export interface PurefDrawingItem extends PurefItemBase {
  readonly type: 'drawing'
  readonly strokes: readonly PurefStroke[]
}

/** A group whose children are positioned relative to this item's translation. */
export interface PurefGroupItem extends PurefItemBase {
  readonly type: 'group'
  /** `#AARRGGBB`; omitted for PureRef's default group fill. */
  readonly backgroundColor?: string
  /** Children in painting order, with translations relative to the group origin. */
  readonly children: readonly PurefNode[]
}

/** Any top-level or grouped PureRef item. */
export type PurefNode = PurefImageItem | PurefNoteItem | PurefDrawingItem | PurefGroupItem

/** One scene ready to be serialized. */
export interface PurefScene {
  /** Top-level items in painting order. */
  readonly items: readonly PurefNode[]
}

/** PureRef envelope format version written for new files. */
const FORMAT_VERSION = '2.1'

/** PureRef application version the writer claims; must not be newer than the reader. */
const APPLICATION_VERSION = '2.1.3'

/** SQLite page size every written database uses. */
const PAGE_SIZE = 4096

/** PureRef's SQLite application id, checked by the application when opening. */
const APPLICATION_ID = 940753918

/** PureRef 2.x schema version; older readers migrate up to this. */
const USER_VERSION = 200101

/** Stroke style for a solid line with rounded ends. */
const STROKE_ROUND = 0

/** Stroke style for a dashed line. */
const STROKE_DASHED = 1

/** QMetaType id for a registered/custom type inside a serialized QVariant. */
const USER_TYPE = 1024

/** QMetaType id for QTransform. */
const TRANSFORM_TYPE = 80

/** QMetaType id for QSizeF. */
const SIZE_TYPE = 22

/** Tables PureRef expects; columns are matched by name, not position. */
const SCHEMA = `
CREATE TABLE images (id INTEGER PRIMARY KEY,source_type INTEGER,origin TEXT,source TEXT,format TEXT,checksum TEXT,data BLOB,width INTEGER,height INTEGER);
CREATE TABLE metadata (id INTEGER PRIMARY KEY,scene_rect TEXT,application_version TEXT,view_transform TEXT,thumbnail BLOB,horizontal_scroll INTEGER,vertical_scroll INTEGER,last_save_path TEXT,last_load_path TEXT,last_load_checksum TEXT,saved INTEGER);
CREATE TABLE items (parent INTEGER,id INTEGER PRIMARY KEY,name TEXT,transform BLOB,sort_order BLOB,z REAL,opacity REAL,locked INTEGER,comment INTEGER);
CREATE TABLE items_images (image INTEGER,playback_speed REAL,id INTEGER PRIMARY KEY,playback_state INTEGER,image_transform BLOB,image_bounds BLOB,playback_frame INTEGER,flags INTEGER);
CREATE TABLE items_drawings (id INTEGER PRIMARY KEY,strokes BLOB);
CREATE TABLE items_notes (text_color TEXT,id INTEGER PRIMARY KEY,fixed_size TEXT,background_color TEXT,text TEXT,style INTEGER);
CREATE TABLE items_groups (id INTEGER PRIMARY KEY,background_color TEXT,lock_mode INTEGER);
`

/** Whether a value is a finite number safe to serialize. */
function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

/** Big-endian unsigned 32-bit integer. */
function u32(value: number): Buffer {
  const out = Buffer.alloc(4)
  out.writeUInt32BE(value >>> 0)
  return out
}

/** Big-endian unsigned 64-bit integer. */
function u64(value: number): Buffer {
  const out = Buffer.alloc(8)
  out.writeBigUInt64BE(BigInt(value))
  return out
}

/** Big-endian signed 32-bit integer. */
function i32(value: number): Buffer {
  const out = Buffer.alloc(4)
  out.writeInt32BE(value | 0)
  return out
}

/** Big-endian IEEE-754 double. */
function f64(value: number): Buffer {
  const out = Buffer.alloc(8)
  out.writeDoubleBE(value)
  return out
}

/** A Qt QByteArray: length prefix plus bytes. */
function qbytes(value: Uint8Array): Buffer {
  return Buffer.concat([u32(value.length), Buffer.from(value)])
}

/** A Qt QString: UTF-16BE byte count plus UTF-16BE bytes. */
function qstring(value: string): Buffer {
  const text = Buffer.from(value, 'utf16le')
  text.swap16()
  return Buffer.concat([u32(text.length), text])
}

/**
 * One QVariant record: type id, non-null marker, optional registered type name
 * and the type payload. PureRef stores these bytes in SQLite TEXT cells, each
 * byte mapped to the code point of the same value.
 * @param typeId - QMetaType id.
 * @param payload - type-specific big-endian payload.
 * @param name - registered type name for user types, without the NUL terminator.
 * @returns the latin1 text a TEXT cell receives.
 */
function variant(typeId: number, payload: Uint8Array, name?: string): string {
  const head = name === undefined
    ? Buffer.from([0])
    : Buffer.concat([Buffer.from([0]), qbytes(Buffer.from(`${name}\0`, 'latin1'))])
  return Buffer.concat([u32(typeId), head, Buffer.from(payload)]).toString('latin1')
}

/**
 * Encode a QTransform placing an item at a translation with scale and rotation.
 * @param x - translation on x.
 * @param y - translation on y.
 * @param scaleX - signed horizontal scale (negative mirrors).
 * @param scaleY - signed vertical scale (negative mirrors).
 * @param rotation - clockwise rotation in degrees.
 * @returns the serialized value for an items transform cell.
 */
function encodeTransform(x: number, y: number, scaleX = 1, scaleY = 1, rotation = 0): string {
  const radians = (finite(rotation, 0) * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const values = [
    finite(scaleX, 1) * cos, finite(scaleX, 1) * sin, 0,
    -finite(scaleY, 1) * sin, finite(scaleY, 1) * cos, 0,
    finite(x, 0), finite(y, 0), 1,
  ]
  return variant(TRANSFORM_TYPE, Buffer.concat(values.map(f64)))
}

/**
 * Encode a QSizeF for a note's fixed size or its auto-size sentinel.
 * @param width - width, or -1 for automatic sizing.
 * @param height - height, or -1 for automatic sizing.
 * @returns the serialized value for an items_notes fixed_size cell.
 */
function encodeSize(width: number, height: number): string {
  return variant(SIZE_TYPE, Buffer.concat([f64(width), f64(height)]))
}

/**
 * Encode one non-negative integer as the BigInteger layout BigRational uses.
 * @param value - non-negative integer.
 * @returns sign word, block count and little-endian 32-bit blocks.
 */
function bigInteger(value: bigint): Buffer {
  const magnitude = value < 0n ? -value : value
  const blocks: number[] = []
  let remaining = magnitude
  while (remaining > 0n) {
    blocks.push(Number(remaining & 0xffffffffn))
    remaining >>= 32n
  }
  const sign = value === 0n ? 0 : value > 0n ? 1 : 0xffffffff
  return Buffer.concat([u32(sign), u64(blocks.length), ...blocks.map(u32)])
}

/**
 * Encode a sibling sort order. PureRef renormalizes these to 1..n on save.
 * @param order - positive integer order.
 * @returns the serialized BigRational value.
 */
function encodeSortOrder(order: number): string {
  return variant(USER_TYPE, Buffer.concat([bigInteger(BigInt(order)), bigInteger(1n)]), 'BigRational')
}

/**
 * Encode a QPainterPath payload without the QVariant wrapper, as strokes embed it.
 * @param elements - path elements.
 * @param closed - whether the path carries a subpath start index and fill rule.
 * @returns big-endian path bytes.
 */
function pathPayload(elements: readonly PurefPathElement[], closed = true): Buffer {
  const parts: Buffer[] = [u32(elements.length)]
  for (const element of elements) {
    parts.push(i32(element.type), f64(finite(element.x, 0)), f64(finite(element.y, 0)))
  }
  if (closed && elements.length > 0) parts.push(i32(0), i32(0))
  return Buffer.concat(parts)
}

/**
 * Encode a rectangle as the closed QPainterPath an image item's bounds use.
 * @param width - rectangle width.
 * @param height - rectangle height.
 * @returns the serialized QPainterPath value.
 */
function encodeBounds(width: number, height: number): string {
  const halfW = width / 2
  const halfH = height / 2
  return variant(USER_TYPE, pathPayload([
    { type: 0, x: -halfW, y: -halfH },
    { type: 1, x: halfW, y: -halfH },
    { type: 1, x: halfW, y: halfH },
    { type: 1, x: -halfW, y: halfH },
    { type: 1, x: -halfW, y: -halfH },
  ]), 'QPainterPath')
}

/**
 * Encode a drawing item's stroke list. Each stroke starts with version 100 and
 * an RGB QColor, then its QPainterPath, transient point and style.
 * @param strokes - strokes in painting order.
 * @returns the serialized QList<GraphicsDrawItem::Stroke> value.
 */
function encodeStrokes(strokes: readonly PurefStroke[]): string {
  const parts: Buffer[] = [u32(strokes.length)]
  for (const stroke of strokes) {
    const channel = (value: number): number => Math.max(0, Math.min(255, Math.round(finite(value, 0)))) * 257
    const rgba = stroke.rgba
    const color = Buffer.alloc(2 + 10)
    color.writeInt8(100, 0)
    color.writeInt8(1, 1)
    color.writeUInt16BE(channel(rgba.alpha), 2)
    color.writeUInt16BE(channel(rgba.red), 4)
    color.writeUInt16BE(channel(rgba.green), 6)
    color.writeUInt16BE(channel(rgba.blue), 8)
    color.writeUInt16BE(0, 10)
    const style = stroke.dashed === true ? STROKE_DASHED : STROKE_ROUND
    parts.push(
      color,
      f64(Math.max(0.01, finite(stroke.width, 1))),
      pathPayload(stroke.path),
      f64(0),
      f64(0),
      i32(style),
    )
  }
  return variant(USER_TYPE, Buffer.concat(parts), 'QList<GraphicsDrawItem::Stroke>')
}

/**
 * Wrap a serialized SQLite database in the PureRef 2.1 container: header in
 * front, the displaced first `headerLength` database bytes at the end, and a
 * checksum over the thumbnail and all displaced database bytes.
 * @param database - complete SQLite database bytes.
 * @returns the `.pur` file bytes.
 */
function wrapDatabase(database: Buffer): Buffer {
  const preview = qbytes(Buffer.alloc(0))
  const prefix = Buffer.concat([
    qstring(FORMAT_VERSION),
    u32(0),
    u64(database.length),
    qstring(APPLICATION_VERSION),
  ])
  const zeroChecksum = qstring('0'.repeat(32))
  const headerLength = prefix.length + zeroChecksum.length + preview.length
  if (headerLength > database.length) throw new Error('PureRef header exceeds the database size')
  const tail = Buffer.concat([preview, database.subarray(headerLength), database.subarray(0, headerLength)])
  const checksum = createHash('md5').update(tail).digest('hex')
  return Buffer.concat([prefix, qstring(checksum), tail])
}

/** Writer state while the scene tree is copied into rows. */
interface WriterState {
  nextItemId: number
  nextImageId: number
  readonly imageRows: Map<string, number>
}

/** Prepared insert statements for one scene. */
interface WriterStatements {
  readonly image: ReturnType<DatabaseSync['prepare']>
  readonly item: ReturnType<DatabaseSync['prepare']>
  readonly imageItem: ReturnType<DatabaseSync['prepare']>
  readonly note: ReturnType<DatabaseSync['prepare']>
  readonly group: ReturnType<DatabaseSync['prepare']>
  readonly drawing: ReturnType<DatabaseSync['prepare']>
  readonly metadata: ReturnType<DatabaseSync['prepare']>
}

/**
 * Register one embedded picture, reusing the row when identical bytes were
 * already added.
 * @param state - writer state.
 * @param statements - prepared inserts.
 * @param image - picture resource.
 * @returns the images row id.
 */
function imageRowId(state: WriterState, statements: WriterStatements, image: PurefImageResource): number {
  const data = Buffer.from(image.data)
  const checksum = createHash('md5').update(data).digest('hex')
  const existing = state.imageRows.get(checksum)
  if (existing !== undefined) return existing
  const id = state.nextImageId
  state.nextImageId += 1
  const source = image.source ?? ''
  statements.image.run(
    id,
    1,
    image.origin ?? source,
    source,
    image.format,
    checksum,
    data,
    Math.max(1, Math.round(image.width)),
    Math.max(1, Math.round(image.height)),
  )
  state.imageRows.set(checksum, id)
  return id
}

/**
 * Write one item and its kind-specific row; groups recurse into their children.
 * @param node - item to write.
 * @param parentId - owning group id, or -1 at the root.
 * @param state - writer state.
 * @param statements - prepared inserts.
 */
function writeNode(node: PurefNode, parentId: number, state: WriterState, statements: WriterStatements): void {
  const id = state.nextItemId
  state.nextItemId += 1
  const opacity = Math.max(0, Math.min(1, finite(node.opacity ?? 1, 1)))
  const locked = node.locked === true ? 1 : 0
  const name = node.name === undefined || node.name === '' ? null : node.name
  const insertCommon = (scaleX: number, scaleY: number, rotation: number): void => {
    statements.item.run(
      parentId,
      id,
      name,
      encodeTransform(node.x, node.y, scaleX, scaleY, rotation),
      encodeSortOrder(id + 1),
      id + 1,
      opacity,
      locked,
      null,
    )
  }
  if (node.type === 'image') {
    const pixelWidth = Math.max(1, finite(node.image.width, 1))
    const pixelHeight = Math.max(1, finite(node.image.height, 1))
    const displayWidth = Math.max(1, finite(node.width, pixelWidth))
    const displayHeight = Math.max(1, finite(node.height, pixelHeight))
    const scaleX = (node.flipH === true ? -1 : 1) * (displayWidth / pixelWidth)
    const scaleY = (node.flipV === true ? -1 : 1) * (displayHeight / pixelHeight)
    insertCommon(scaleX, scaleY, node.rotation ?? 0)
    statements.imageItem.run(
      imageRowId(state, statements, node.image),
      1,
      id,
      0,
      encodeTransform(-pixelWidth / 2, -pixelHeight / 2),
      encodeBounds(pixelWidth, pixelHeight),
      0,
      1,
    )
    return
  }
  if (node.type === 'note') {
    insertCommon(1, 1, node.rotation ?? 0)
    statements.note.run(
      node.textColor ?? null,
      id,
      encodeSize(finite(node.width, -1), finite(node.height, -1)),
      node.backgroundColor ?? '',
      node.html,
      node.style === 'compact' ? 1 : 0,
    )
    return
  }
  if (node.type === 'drawing') {
    insertCommon(1, 1, node.rotation ?? 0)
    statements.drawing.run(id, encodeStrokes(node.strokes))
    return
  }
  insertCommon(1, 1, 0)
  statements.group.run(id, node.backgroundColor ?? null, node.locked === true ? 1 : 0)
  for (const child of node.children) writeNode(child, id, state, statements)
}

/**
 * Serialize a scene into a native `.pur` file.
 * @param scene - items to write, in painting order.
 * @returns the complete `.pur` bytes.
 */
export async function writePurefFile(scene: PurefScene): Promise<Buffer> {
  const { DatabaseSync: FileDatabase } = await import('node:sqlite')
  // A file-backed database is read back after close: the SQLite type surface
  // does not expose serialization, and the closed file is the exact byte image
  // the editor would save.
  const folder = mkdtempSync(join(tmpdir(), 'dsh-pur-export-'))
  try {
    const file = join(folder, 'scene.sqlite')
    const db = new FileDatabase(file)
    try {
      // Page size and auto-vacuum are only honoured before the first table exists.
      db.exec(`PRAGMA page_size = ${PAGE_SIZE}; PRAGMA auto_vacuum = FULL; PRAGMA application_id = ${APPLICATION_ID}; PRAGMA user_version = ${USER_VERSION};`)
      db.exec(SCHEMA)
      const statements: WriterStatements = {
        image: db.prepare('INSERT INTO images (id, source_type, origin, source, format, checksum, data, width, height) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
        item: db.prepare('INSERT INTO items (parent, id, name, transform, sort_order, z, opacity, locked, comment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
        imageItem: db.prepare('INSERT INTO items_images (image, playback_speed, id, playback_state, image_transform, image_bounds, playback_frame, flags) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
        note: db.prepare('INSERT INTO items_notes (text_color, id, fixed_size, background_color, text, style) VALUES (?, ?, ?, ?, ?, ?)'),
        group: db.prepare('INSERT INTO items_groups (id, background_color, lock_mode) VALUES (?, ?, ?)'),
        drawing: db.prepare('INSERT INTO items_drawings (id, strokes) VALUES (?, ?)'),
        metadata: db.prepare('INSERT INTO metadata (id, scene_rect, application_version, view_transform, thumbnail, horizontal_scroll, vertical_scroll, last_save_path, last_load_path, last_load_checksum, saved) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
      }
      const state: WriterState = { nextItemId: 0, nextImageId: 0, imageRows: new Map() }
      for (const node of scene.items) writeNode(node, -1, state, statements)
      // Leaving scene_rect NULL lets PureRef frame the board around its content.
      statements.metadata.run(
        0,
        null,
        APPLICATION_VERSION,
        encodeTransform(0, 0),
        Buffer.alloc(0),
        0,
        0,
        null,
        null,
        null,
        1,
      )
    } finally {
      db.close()
    }
    const serialized = readFileSync(file)
    if (serialized.length % PAGE_SIZE !== 0) throw new Error('serialized database is not page aligned')
    return wrapDatabase(serialized)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
