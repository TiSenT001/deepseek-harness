/**
 * Cross-window canvas sync: wire validation, revision ordering, the hello
 * handshake, no-loop receiver behavior, loader cache/version handoff, and the
 * image decode timeout that turns a stalled request into a failed key.
 * @module dsh-obsidian-vault/tests/pur-popout-sync
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PurController } from '../src/pur-kernel/index.ts'
import type { PurControllerLabels, PurElement } from '../src/pur-kernel/index.ts'
import { PurDocumentSync, PUR_SYNC_CHANNEL, comparePurSyncOrder, parsePurSyncMessage } from '../src/client/pur/sync.ts'
import type { PurRemoteSaved, PurRemoteState, PurSyncMessage, PurSyncTransport, PurSyncTransportFactory } from '../src/client/pur/sync.ts'
import {
  IMAGE_DECODE_TIMEOUT_MS,
  PurImageCache,
  applyRemoteStudioSave,
  cacheRemoteStudioDocument,
  decodeBitmap,
  isStudioDocumentMissing,
  loadStudioDocument,
  saveStudioDocument,
} from '../src/client/pur/loader.ts'

/** Document path shared by the sync fixtures. */
const DOC_PATH = 'Pur画布/popout.PurStudio'

/** A plain viewport used in fixtures. */
const VIEW = { offsetX: 0, offsetY: 0, scale: 1 }

/** A minimal image card. */
function image(id: string, original = `${id}.png`): PurElement {
  return { id, type: 'image', x: 0, y: 0, w: 100, h: 80, original }
}

/** A minimal text card. */
function text(id: string, content = id): PurElement {
  return { id, type: 'text', x: 0, y: 0, w: 100, h: 40, content }
}

/** Manual timers so handshake delays run only when a test asks. */
class ManualTimers {
  private nextHandle = 1
  private readonly pending = new Map<unknown, { readonly callback: () => void; readonly delay: number }>()

  /** Queue one callback. @param callback - timer body. @param delay - delay in ms. @returns its handle. */
  readonly schedule = (callback: () => void, delay: number): unknown => {
    const handle = this.nextHandle++
    this.pending.set(handle, { callback, delay })
    return handle
  }

  /** Drop one queued callback. @param handle - handle returned by {@link schedule}. */
  readonly cancel = (handle: unknown): void => {
    this.pending.delete(handle)
  }

  /** How many timers are pending. @returns the count. */
  get size(): number {
    return this.pending.size
  }

  /**
   * Run the earliest pending timer, breaking ties by scheduling order.
   * @returns true when a timer ran.
   */
  runNext(): boolean {
    let firstHandle: unknown
    let firstDelay = Infinity
    let found = false
    for (const [handle, entry] of this.pending) {
      if (!found || entry.delay < firstDelay) {
        firstHandle = handle
        firstDelay = entry.delay
        found = true
      }
    }
    if (!found) return false
    const entry = this.pending.get(firstHandle)
    this.pending.delete(firstHandle)
    entry?.callback()
    return true
  }

  /** Run every pending timer in delay order. */
  runAll(): void {
    while (this.runNext()) {
      // Each pass drains one queued callback.
    }
  }
}

/** One in-memory pane side of a same-origin channel. */
class MemoryChannel implements PurSyncTransport {
  readonly name: string
  readonly sent: PurSyncMessage[] = []
  readonly deferred: PurSyncMessage[] = []
  closed = false
  /** When false, posts queue in {@link deferred} instead of reaching peers. */
  autoDeliver = true
  private readonly hub: MemoryHub
  private listener: ((message: unknown) => void) | null = null

  /**
   * @param hub - the channel group this pane belongs to.
   * @param name - channel name.
   */
  constructor(hub: MemoryHub, name: string) {
    this.hub = hub
    this.name = name
  }

  /** Whether a listener is currently subscribed. @returns true while subscribed. */
  get listening(): boolean {
    return this.listener !== null
  }

  /**
   * Record and deliver one message.
   * @param message - the protocol message.
   */
  post(message: PurSyncMessage): void {
    this.sent.push(structuredClone(message))
    if (this.closed) return
    if (this.autoDeliver) this.hub.broadcast(this, message)
    else this.deferred.push(structuredClone(message))
  }

  /**
   * Register the message listener.
   * @param listener - receives raw values.
   * @returns the unsubscribe function.
   */
  subscribe(listener: (message: unknown) => void): () => void {
    this.listener = listener
    return () => {
      if (this.listener === listener) this.listener = null
    }
  }

  /** Close the fake channel. */
  close(): void {
    this.closed = true
    this.listener = null
  }

  /**
   * Deliver one raw value to this pane as if a peer had posted it.
   * @param raw - the raw payload.
   */
  deliver(raw: unknown): void {
    if (this.closed) return
    this.listener?.(structuredClone(raw))
  }

  /** Deliver every queued post to the other panes in post order. */
  flushDeferred(): void {
    const queued = this.deferred.splice(0)
    for (const message of queued) this.hub.broadcast(this, message)
  }
}

/** A group of in-memory panes wired like same-origin BroadcastChannel objects. */
class MemoryHub {
  private readonly channels: MemoryChannel[] = []

  /**
   * Open one channel on the hub.
   * @param name - channel name.
   * @returns the channel.
   */
  create(name: string): MemoryChannel {
    const channel = new MemoryChannel(this, name)
    this.channels.push(channel)
    return channel
  }

  /**
   * Deliver a message to every open channel except its sender.
   * @param sender - channel that posted.
   * @param message - protocol message.
   */
  broadcast(sender: MemoryChannel, message: PurSyncMessage): void {
    for (const channel of this.channels) {
      if (channel === sender || channel.closed) continue
      channel.deliver(message)
    }
  }
}

/** Test harness around one {@link PurDocumentSync}. */
interface PaneHarness {
  readonly sync: PurDocumentSync
  readonly timers: ManualTimers
  readonly snapshots: PurRemoteState[]
  readonly saved: PurRemoteSaved[]
  readonly local: { elements: readonly PurElement[] | undefined }
  readonly channel: MemoryChannel
  /** Simulate a document load: the tree becomes local state and the sync baseline. */
  load(elements: readonly PurElement[]): void
  /** Simulate the pane applying a received snapshot to its controller. */
  adopt(remote: PurRemoteState): void
  /** Open the channel and send the hello handshake. */
  start(): void
}

/**
 * Create one pane wired to a memory hub.
 * @param hub - channel group.
 * @param options - source id and optional document path.
 * @returns the harness.
 */
function createPane(hub: MemoryHub, options: { readonly sourceId: string; readonly path?: string }): PaneHarness {
  const timers = new ManualTimers()
  const snapshots: PurRemoteState[] = []
  const saved: PurRemoteSaved[] = []
  const local: { elements: readonly PurElement[] | undefined } = { elements: undefined }
  let channel: MemoryChannel | undefined
  const sync = new PurDocumentSync({
    path: options.path ?? DOC_PATH,
    sourceId: options.sourceId,
    helloResponseDelayMs: 0,
    schedule: timers.schedule,
    cancelSchedule: timers.cancel,
    createTransport: (name) => {
      assert.equal(name, PUR_SYNC_CHANNEL)
      channel = hub.create(name)
      return channel
    },
    readLocal: () => local.elements,
    onRemoteSnapshot: (remote) => { snapshots.push(remote) },
    onRemoteSaved: (entry) => { saved.push(entry) },
  })
  return {
    sync,
    timers,
    snapshots,
    saved,
    local,
    get channel(): MemoryChannel {
      if (channel === undefined) throw new Error('channel not started')
      return channel
    },
    load(elements) {
      local.elements = elements
      sync.noteLocalLoaded(elements)
    },
    adopt(remote) {
      local.elements = remote.elements
    },
    start() {
      sync.start()
    },
  }
}

/**
 * Count the messages of one kind a pane posted.
 * @param pane - the pane.
 * @param kind - message kind.
 * @returns the number of messages sent.
 */
function sentOf(pane: PaneHarness, kind: PurSyncMessage['kind']): number {
  return pane.channel.sent.filter((message) => message.kind === kind).length
}

test('parsePurSyncMessage accepts valid messages and rejects malformed wire values', () => {
  assert.deepEqual(parsePurSyncMessage({ kind: 'hello', sourceId: 'a', path: 'x' }), { kind: 'hello', sourceId: 'a', path: 'x' })
  const snapshot = { kind: 'snapshot', sourceId: 'a', path: 'x', revision: 3, elements: [image('i')] }
  assert.deepEqual(parsePurSyncMessage(snapshot), snapshot)
  const saved = { kind: 'saved', sourceId: 'a', path: 'x', revision: 4, elements: [text('t')], mtime: 99 }
  assert.deepEqual(parsePurSyncMessage(saved), saved)

  assert.equal(parsePurSyncMessage(null), undefined)
  assert.equal(parsePurSyncMessage([]), undefined)
  assert.equal(parsePurSyncMessage('hello'), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'other', sourceId: 'a', path: 'x' }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'hello', sourceId: '', path: 'x' }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'hello', sourceId: 'a' }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: -1, elements: [] }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: Number.NaN, elements: [] }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: 1, elements: 'nope' }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: 1, elements: [{}] }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: 1, elements: [{ id: 'i', type: 'image' }] }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: 1, elements: [{ id: 'l', type: 'line', from: 'a' }] }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: 1, elements: [{ id: 'g', type: 'group', children: [{}] }] }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: 1, elements: [{ id: 'g', type: 'group' }] }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'saved', sourceId: 'a', path: 'x', revision: 1, elements: [], mtime: 'soon' }), undefined)
  assert.equal(parsePurSyncMessage({ kind: 'snapshot', sourceId: 'a', path: 'x', revision: 1, elements: [{ id: 'x', type: 'text', content: 'hi', x: Number.POSITIVE_INFINITY }] }), undefined)
})

test('comparePurSyncOrder orders by revision and breaks ties by source id', () => {
  assert.ok(comparePurSyncOrder({ revision: 2, sourceId: 'a' }, { revision: 1, sourceId: 'z' }) > 0)
  assert.ok(comparePurSyncOrder({ revision: 1, sourceId: 'a' }, { revision: 2, sourceId: 'z' }) < 0)
  assert.ok(comparePurSyncOrder({ revision: 2, sourceId: 'b' }, { revision: 2, sourceId: 'a' }) > 0)
  assert.ok(comparePurSyncOrder({ revision: 2, sourceId: 'a' }, { revision: 2, sourceId: 'b' }) < 0)
  assert.equal(comparePurSyncOrder({ revision: 2, sourceId: 'a' }, { revision: 2, sourceId: 'a' }), 0)
})

test('local edits flow both ways and a receiver never announces on its own', () => {
  const hub = new MemoryHub()
  const a = createPane(hub, { sourceId: 'pane-a' })
  const b = createPane(hub, { sourceId: 'pane-b' })
  a.start()
  b.start()
  a.load([])
  b.load([])
  assert.equal(a.sync.announceLocal([]), undefined, 'unchanged content sends nothing')
  a.local.elements = [image('a1')]
  const first = a.sync.announceLocal(a.local.elements)
  assert.equal(first, 1)
  assert.equal(b.snapshots.length, 1)
  assert.deepEqual(b.snapshots[0]?.elements, [image('a1')])
  assert.equal(b.snapshots[0]?.saved, false)
  assert.equal(b.snapshots[0]?.sourceId, 'pane-a')
  assert.deepEqual(b.sync.order, { revision: 1, sourceId: 'pane-a' })
  // Receiving a snapshot only records it; the receiver posts nothing back.
  assert.equal(sentOf(b, 'snapshot'), 0)
  assert.equal(sentOf(b, 'saved'), 0)

  b.adopt(b.snapshots[0]!)
  b.local.elements = [image('a1'), image('b1')]
  const reply = b.sync.announceLocal(b.local.elements)
  assert.equal(reply, 2)
  assert.equal(a.snapshots.length, 1)
  assert.deepEqual(a.snapshots[0]?.elements, [image('a1'), image('b1')])
  assert.deepEqual(a.sync.order, { revision: 2, sourceId: 'pane-b' })
})

test('an out-of-order older snapshot is ignored and an older save report still updates the version', () => {
  const hub = new MemoryHub()
  const a = createPane(hub, { sourceId: 'pane-a' })
  const b = createPane(hub, { sourceId: 'pane-b' })
  a.start()
  b.start()
  a.channel.autoDeliver = false
  a.load([])
  b.load([])
  a.local.elements = [image('first')]
  assert.equal(a.sync.announceLocal(a.local.elements), 1)
  a.local.elements = [image('first'), image('second')]
  assert.equal(a.sync.announceLocal(a.local.elements), 2)
  assert.equal(a.channel.deferred.length, 2)
  const [older, newer] = a.channel.deferred
  a.channel.deferred.length = 0
  b.channel.deliver(newer)
  b.channel.deliver(older)
  assert.equal(b.snapshots.length, 1)
  assert.equal(b.snapshots[0]?.revision, 2)
  assert.deepEqual(b.snapshots[0]?.elements, [image('first'), image('second')])
  // A late save report for the older revision must not replace the newer tree,
  // but it still tells the pane which version the disk now holds.
  const olderSaved: PurSyncMessage = {
    kind: 'saved',
    sourceId: 'pane-a',
    path: DOC_PATH,
    revision: 1,
    elements: [image('first')],
    mtime: 111,
  }
  b.channel.deliver(olderSaved)
  assert.equal(b.snapshots.length, 1)
  assert.equal(b.saved.length, 1)
  assert.equal(b.saved[0]?.mtime, 111)
  assert.equal(b.saved[0]?.applied, false)
  assert.deepEqual(b.sync.order, { revision: 2, sourceId: 'pane-a' })
})

test('concurrent edits at the same revision converge on the larger source id', () => {
  const hub = new MemoryHub()
  const a = createPane(hub, { sourceId: 'pane-a' })
  const b = createPane(hub, { sourceId: 'pane-b' })
  a.start()
  b.start()
  a.channel.autoDeliver = false
  b.channel.autoDeliver = false
  a.load([])
  b.load([])
  a.local.elements = [image('from-a')]
  b.local.elements = [image('from-b')]
  assert.equal(a.sync.announceLocal(a.local.elements), 1)
  assert.equal(b.sync.announceLocal(b.local.elements), 1)
  const fromA = a.channel.deferred.splice(0)
  const fromB = b.channel.deferred.splice(0)
  // Cross-deliver both edits: each pane holds its own rev 1, then sees the peer's.
  for (const message of fromB) a.channel.deliver(message)
  for (const message of fromA) b.channel.deliver(message)
  assert.equal(a.snapshots.length, 1)
  assert.equal(a.snapshots[0]?.sourceId, 'pane-b')
  assert.deepEqual(a.snapshots[0]?.elements, [image('from-b')])
  assert.equal(b.snapshots.length, 0, 'the larger source id keeps its own state')
  assert.deepEqual(a.sync.order, { revision: 1, sourceId: 'pane-b' })
  assert.deepEqual(b.sync.order, { revision: 1, sourceId: 'pane-b' })
})

test('a saved snapshot reports its revision and stamp; a later peer save claims a fresh revision', () => {
  const hub = new MemoryHub()
  const a = createPane(hub, { sourceId: 'pane-a' })
  const b = createPane(hub, { sourceId: 'pane-b' })
  a.start()
  b.start()
  a.load([])
  b.load([])
  a.local.elements = [image('a1')]
  assert.equal(a.sync.announceLocal(a.local.elements), 1)
  assert.deepEqual(b.snapshots.map((entry) => entry.revision), [1])
  // The write follows the already announced edit and reuses its revision.
  assert.equal(a.sync.announceSaved(a.local.elements, 5000), 1)
  assert.equal(b.saved.length, 1)
  assert.equal(b.saved[0]?.applied, false)
  assert.equal(b.saved[0]?.mtime, 5000)
  assert.equal(b.snapshots.length, 1, 'the same revision does not replace the tree again')
  // B saves the remote-owned state: it claims the next revision so the save is a
  // distinct last-writer state, and A adopts both the stamp and the elements.
  b.adopt(b.snapshots[0]!)
  assert.equal(b.sync.announceSaved(b.local.elements!, 6000), 2)
  assert.equal(a.snapshots.length, 1)
  assert.equal(a.snapshots[0]?.revision, 2)
  assert.equal(a.snapshots[0]?.saved, true)
  assert.equal(a.snapshots[0]?.mtime, 6000)
  assert.equal(a.saved.length, 1)
  assert.equal(a.saved[0]?.applied, true)
  assert.equal(a.saved[0]?.mtime, 6000)
  assert.equal(a.sync.announceSaved([image('a1'), image('a2')], 7000), 3)
  assert.deepEqual(a.sync.order, { revision: 3, sourceId: 'pane-a' })
})

test('a hello handshake returns the unsaved state of an already-open pane', () => {
  const hub = new MemoryHub()
  const a = createPane(hub, { sourceId: 'pane-a' })
  a.start()
  a.load([])
  a.local.elements = [image('unsaved')]
  assert.equal(a.sync.announceLocal(a.local.elements), 1)
  const b = createPane(hub, { sourceId: 'pane-b' })
  b.start()
  assert.equal(sentOf(b, 'hello'), 1)
  assert.equal(a.timers.size, 1, 'the existing pane scheduled one answer')
  a.timers.runAll()
  assert.equal(b.snapshots.length, 1)
  assert.deepEqual(b.snapshots[0]?.elements, [image('unsaved')])
  assert.equal(b.snapshots[0]?.revision, 1)
  assert.deepEqual(b.sync.order, { revision: 1, sourceId: 'pane-a' })
})

test('an unedited pane does not answer a hello, while a pending debounced edit does', () => {
  const hub = new MemoryHub()
  const clean = createPane(hub, { sourceId: 'clean' })
  clean.start()
  clean.load([])
  const joiner = createPane(hub, { sourceId: 'joiner' })
  joiner.start()
  assert.equal(clean.timers.size, 0, 'a pane with only the loaded tree has nothing newer to offer')
  assert.equal(joiner.snapshots.length, 0)

  const pending = createPane(hub, { sourceId: 'pending' })
  pending.start()
  pending.load([])
  // The local tree diverged but its debounced announcement has not fired yet.
  pending.local.elements = [image('debounced')]
  const secondJoiner = createPane(hub, { sourceId: 'joiner-2' })
  secondJoiner.start()
  assert.equal(pending.timers.size, 1)
  pending.timers.runAll()
  assert.equal(secondJoiner.snapshots.length, 1)
  assert.deepEqual(secondJoiner.snapshots[0]?.elements, [image('debounced')])
  assert.equal(secondJoiner.snapshots[0]?.revision, 1)
})

test('a relay yields its hello answer once another pane answers the same revision', () => {
  const hub = new MemoryHub()
  const owner = createPane(hub, { sourceId: 'owner' })
  owner.start()
  owner.load([])
  owner.local.elements = [image('shared')]
  assert.equal(owner.sync.announceLocal(owner.local.elements), 1)
  const relay = createPane(hub, { sourceId: 'relay' })
  relay.start()
  owner.timers.runAll()
  assert.equal(relay.snapshots.length, 1)
  relay.adopt(relay.snapshots[0]!)
  assert.deepEqual(relay.sync.order, { revision: 1, sourceId: 'owner' })

  const joiner = createPane(hub, { sourceId: 'joiner' })
  joiner.start()
  assert.equal(owner.timers.size, 1)
  assert.equal(relay.timers.size, 1)
  const ownerSnapshotsBefore = sentOf(owner, 'snapshot')
  const relaySnapshotsBefore = sentOf(relay, 'snapshot')
  // The owner answers first; the relay sees that answer and cancels its own.
  owner.timers.runAll()
  assert.equal(joiner.snapshots.length, 1)
  assert.equal(relay.timers.size, 0)
  relay.timers.runAll()
  assert.equal(joiner.snapshots.length, 1)
  assert.equal(sentOf(owner, 'snapshot'), ownerSnapshotsBefore + 1)
  assert.equal(sentOf(relay, 'snapshot'), relaySnapshotsBefore)
})

test('when two panes answer with different revisions the joiner applies the newest', () => {
  const hub = new MemoryHub()
  const older = createPane(hub, { sourceId: 'older' })
  older.start()
  older.load([])
  older.local.elements = [image('old')]
  assert.equal(older.sync.announceLocal(older.local.elements), 1)

  const newer = createPane(hub, { sourceId: 'newer' })
  newer.start()
  older.timers.runAll()
  assert.equal(newer.snapshots.length, 1, 'the hello pulled the older pane state')
  newer.adopt(newer.snapshots[0]!)
  assert.deepEqual(newer.sync.order, { revision: 1, sourceId: 'older' })
  // Hold the newer edit back so the older pane stays at revision 1 while the
  // joiner's hello reaches both panes.
  newer.channel.autoDeliver = false
  newer.local.elements = [image('old'), image('new')]
  assert.equal(newer.sync.announceLocal(newer.local.elements), 2)

  const joiner = createPane(hub, { sourceId: 'joiner' })
  joiner.start()
  assert.equal(older.timers.size, 1)
  assert.equal(newer.timers.size, 1)
  // The older answer arrives first; the newer pane keeps its own answer pending.
  older.timers.runAll()
  assert.equal(joiner.snapshots.length, 1)
  assert.equal(joiner.snapshots[0]?.revision, 1)
  assert.equal(newer.timers.size, 1)
  newer.timers.runAll()
  newer.channel.flushDeferred()
  assert.equal(joiner.snapshots.length, 2)
  assert.equal(joiner.snapshots[1]?.revision, 2)
  assert.deepEqual(joiner.snapshots[1]?.elements, [image('old'), image('new')])
  assert.deepEqual(joiner.sync.order, { revision: 2, sourceId: 'newer' })
})

test('messages from this pane, other paths and malformed payloads are ignored', () => {
  const hub = new MemoryHub()
  const a = createPane(hub, { sourceId: 'pane-a' })
  a.start()
  a.load([])
  a.channel.deliver({ kind: 'snapshot', sourceId: 'pane-a', path: DOC_PATH, revision: 9, elements: [image('ghost')] })
  a.channel.deliver({ kind: 'snapshot', sourceId: 'other', path: 'Pur画布/other.PurStudio', revision: 99, elements: [image('other')] })
  a.channel.deliver('garbage')
  a.channel.deliver({ kind: 'snapshot', sourceId: 'other', path: DOC_PATH, revision: 1, elements: 'nope' })
  assert.equal(a.snapshots.length, 0)
  assert.equal(a.saved.length, 0)
  assert.equal(a.sync.order.revision, 0)
  assert.equal(a.timers.size, 0)
})

test('panes on different paths never exchange state or answer each other', () => {
  const hub = new MemoryHub()
  const one = createPane(hub, { sourceId: 'one', path: 'Pur画布/one.PurStudio' })
  const two = createPane(hub, { sourceId: 'two', path: 'Pur画布/two.PurStudio' })
  one.start()
  two.start()
  one.load([])
  two.load([])
  one.local.elements = [image('one')]
  assert.equal(one.sync.announceLocal(one.local.elements), 1)
  assert.equal(two.snapshots.length, 0)
  assert.equal(two.saved.length, 0)
  const joiner = createPane(hub, { sourceId: 'joiner', path: 'Pur画布/two.PurStudio' })
  joiner.start()
  assert.equal(one.timers.size, 0, 'the hello for another path is not answered')
  assert.equal(two.timers.size, 0, 'the other pane has no newer state for its own path')
  assert.equal(joiner.snapshots.length, 0)
})

test('dispose closes the channel, cancels the handshake timer and stops announcements', () => {
  const hub = new MemoryHub()
  const a = createPane(hub, { sourceId: 'pane-a' })
  a.start()
  a.load([])
  a.local.elements = [image('a1')]
  assert.equal(a.sync.announceLocal(a.local.elements), 1)
  const channel = a.channel
  assert.equal(channel.listening, true)
  const b = createPane(hub, { sourceId: 'pane-b' })
  b.start()
  assert.equal(a.timers.size, 1)
  const sentBefore = channel.sent.length
  a.sync.dispose()
  a.sync.dispose()
  assert.equal(a.sync.isDisposed, true)
  assert.equal(channel.closed, true)
  assert.equal(channel.listening, false)
  assert.equal(a.timers.size, 0, 'the pending handshake answer was canceled')
  a.timers.runAll()
  assert.equal(channel.sent.length, sentBefore)
  assert.equal(a.sync.announceLocal([image('a2')]), undefined)
  assert.equal(a.sync.announceSaved([image('a2')], 1234), undefined)
  assert.equal(channel.sent.length, sentBefore)
  // A disposed pane no longer hears peers.
  a.channel.deliver({ kind: 'snapshot', sourceId: 'pane-b', path: DOC_PATH, revision: 7, elements: [image('b1')] })
  assert.equal(a.snapshots.length, 0)
})

test('applyRemoteDocument keeps the viewport and surviving selection, clears transients and never saves', () => {
  const labels: PurControllerLabels = {
    textPlaceholder: 'text',
    codeNodeFallbackTitle: 'node',
    copiedElements: (count) => `copied ${count}`,
    relinkedFrom: 'from',
    relinkedTo: 'to',
    lineCreated: 'line',
    lineDisconnected: 'cut',
    connectNeedsTwo: 'two',
    selectTwoToGroup: 'group',
    saved: 'saved',
    lockedNotice: 'locked',
    nodeUpdated: 'updated',
    nodeDeleted: 'deleted',
    webLinkCard: 'web',
  }
  const controller = new PurController(
    { canvasWidth: 800, canvasHeight: 600, createId: () => 'new', now: () => 1000, hasOpenDialog: () => false },
    labels,
    [text('keep'), image('drop'), { id: 'group', type: 'group', x: 0, y: 0, w: 300, h: 200, children: [text('child')] }],
    { offsetX: 12, offsetY: 34, scale: 1.5 },
  )
  for (const id of ['keep', 'drop', 'child', 'gone']) controller.state.selectedIds.add(id)
  controller.state.pinDrop = { nodeId: 'keep', pinId: 'out', clientX: 1, clientY: 2, worldX: 3, worldY: 4 }
  controller.state.pinDrag = { fromNodeId: 'keep', fromPinId: 'out', mouseScreenX: 1, mouseScreenY: 2, lineId: null }
  controller.state.selectionRect = { x: 0, y: 0, w: 10, h: 10 }
  controller.state.selectionBefore = new Set(['keep'])
  controller.state.dragStart = { clientX: 1, clientY: 2, pointerWorldX: 3, pointerWorldY: 4, elements: [null] }
  controller.state.dragging = true
  controller.state.resizing = true
  controller.state.selecting = true
  controller.state.panning = true
  controller.state.snapGuides = { x: 5, y: 6 }
  controller.state.hoveredLineId = 'line-1'
  controller.state.hoverPin = { nodeId: 'keep', pinId: 'out', isOutput: true }
  const viewBefore = { ...controller.state.view }

  const remote: PurElement[] = [
    text('keep'),
    { id: 'group', type: 'group', x: 0, y: 0, w: 300, h: 200, children: [text('child')] },
    image('added'),
  ]
  const effects = controller.applyRemoteDocument(remote)
  assert.deepEqual(effects, [{ type: 'render' }], 'remote state must not request a save')
  assert.deepEqual(controller.state.elements, remote)
  assert.deepEqual(controller.state.view, viewBefore)
  assert.deepEqual([...controller.state.selectedIds].sort(), ['child', 'keep'])
  assert.equal(controller.state.pinDrop, null)
  assert.equal(controller.state.pinDrag, null)
  assert.equal(controller.state.selectionRect, null)
  assert.equal(controller.state.selectionBefore, null)
  assert.equal(controller.state.dragStart, null)
  assert.equal(controller.state.dragging, false)
  assert.equal(controller.state.resizing, false)
  assert.equal(controller.state.selecting, false)
  assert.equal(controller.state.panning, false)
  assert.deepEqual(controller.state.snapGuides, { x: null, y: null })
  assert.equal(controller.state.hoveredLineId, null)
  assert.equal(controller.state.hoverPin, null)
  assert.equal(controller.history.stack.length, 0, 'applying remote state is not a local undo step')
  assert.equal(controller.history.index, -1)
})

/** One file served by the bridge fetch stub. */
interface BridgeFile {
  content: string
  mtime: number
}

/** Fetch stub answering the bridge routes the loader uses, with versioned files. */
class BridgeStub {
  readonly files = new Map<string, BridgeFile>()
  readonly writes: { path: string; content: string; expectedMtime?: number }[] = []
  reads = 0
  private clock = 0
  private readonly original: typeof fetch

  constructor() {
    this.original = globalThis.fetch
    globalThis.fetch = this.fetch
  }

  /** Install a file. @param path - vault path. @param file - content and mtime. */
  put(path: string, file: BridgeFile): void {
    this.files.set(path, file)
  }

  /** Restore the original fetch. */
  restore(): void {
    globalThis.fetch = this.original
  }

  /** Read one request path parameter. @param url - request URL. @returns the decoded path. */
  private static pathOf(url: string): string {
    return decodeURIComponent(url.slice(url.indexOf('path=') + 'path='.length))
  }

  private readonly fetch: typeof fetch = async (input, init) => {
    const url = String(input)
    if (url.includes('/bridge/info?path=')) {
      const path = BridgeStub.pathOf(url)
      const file = this.files.get(path)
      if (file === undefined) return new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
      return Response.json({ path, size: file.content.length, mtime: file.mtime })
    }
    if (url.includes('/bridge/read-text?path=')) {
      this.reads += 1
      const path = BridgeStub.pathOf(url)
      const file = this.files.get(path)
      if (file === undefined) return new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
      return Response.json({ path, content: file.content, mtime: file.mtime })
    }
    if (url.endsWith('/bridge/write-text')) {
      const body = JSON.parse(String(init?.body)) as { path: string; content: string; expectedMtime?: number }
      this.writes.push({ path: body.path, content: body.content, ...(body.expectedMtime === undefined ? {} : { expectedMtime: body.expectedMtime }) })
      const current = this.files.get(body.path)?.mtime
      if (current !== undefined && body.expectedMtime !== undefined && Math.abs(current - body.expectedMtime) > 1) {
        return new Response(JSON.stringify({ conflict: true, mtime: current }), { status: 409 })
      }
      this.clock = Math.max(this.clock + 1, (current ?? 0) + 1)
      const mtime = this.clock
      this.files.set(body.path, { content: body.content, mtime })
      return Response.json({ ok: true, path: body.path, mtime })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
}

/** JSON text of a minimal canvas document. */
function documentText(elements: readonly PurElement[]): string {
  return JSON.stringify({ elements, viewState: VIEW })
}

test('a remote save updates the known version so the next local write does not conflict', async () => {
  const bridge = new BridgeStub()
  try {
    bridge.put('sync-a.PurStudio', { content: documentText([text('a')]), mtime: 100 })
    const loaded = await loadStudioDocument('sync-a.PurStudio')
    assert.deepEqual(loaded.elements, [text('a')])
    const remote = [text('a'), image('b')]
    // The other window wrote the file; disk now carries its version and bytes.
    bridge.put('sync-a.PurStudio', { content: documentText(remote), mtime: 200 })
    applyRemoteStudioSave('sync-a.PurStudio', remote, 200, VIEW)
    const stamp = await saveStudioDocument('sync-a.PurStudio', { elements: remote, viewState: VIEW })
    assert.equal(bridge.writes.at(-1)?.expectedMtime, 200, 'the save must use the peer write version')
    assert.equal(stamp.mtime, 201)
    // The save refreshed the cache, so reopening the document needs no read.
    const readsAfterSave = bridge.reads
    const reopened = await loadStudioDocument('sync-a.PurStudio')
    assert.equal(bridge.reads, readsAfterSave)
    assert.deepEqual(reopened.elements, remote)
  } finally {
    bridge.restore()
  }
})

test('an unsaved remote snapshot refreshes the parsed cache under the known version', async () => {
  const bridge = new BridgeStub()
  try {
    bridge.put('sync-b.PurStudio', { content: documentText([text('a')]), mtime: 100 })
    await loadStudioDocument('sync-b.PurStudio')
    const remote = [text('a'), image('b')]
    cacheRemoteStudioDocument('sync-b.PurStudio', remote, VIEW)
    const reopened = await loadStudioDocument('sync-b.PurStudio')
    assert.equal(bridge.reads, 1, 'the cached remote tree should satisfy the reopen')
    assert.deepEqual(reopened.elements, remote)
    // An older write report never moves the version backwards; a newer one does.
    applyRemoteStudioSave('sync-b.PurStudio', [text('stale')], 50, VIEW)
    await saveStudioDocument('sync-b.PurStudio', { elements: [text('current')], viewState: VIEW })
    assert.equal(bridge.writes.at(-1)?.expectedMtime, 100)
    bridge.put('sync-b.PurStudio', { content: documentText([text('newer')]), mtime: 2000 })
    applyRemoteStudioSave('sync-b.PurStudio', [text('newer')], 2000, VIEW)
    await saveStudioDocument('sync-b.PurStudio', { elements: [text('newest')], viewState: VIEW })
    assert.equal(bridge.writes.at(-1)?.expectedMtime, 2000)
  } finally {
    bridge.restore()
  }
})

test('a remote save of a missing document clears the missing marker and records its version', async () => {
  const bridge = new BridgeStub()
  try {
    const loaded = await loadStudioDocument('sync-c.PurStudio')
    assert.deepEqual(loaded.elements, [])
    assert.equal(isStudioDocumentMissing('sync-c.PurStudio'), true)
    applyRemoteStudioSave('sync-c.PurStudio', [image('created')], 300, VIEW)
    assert.equal(isStudioDocumentMissing('sync-c.PurStudio'), false)
    await saveStudioDocument('sync-c.PurStudio', { elements: [image('created')], viewState: VIEW })
    assert.equal(bridge.writes.at(-1)?.expectedMtime, 300)
  } finally {
    bridge.restore()
  }
})

test('a remote save without a version stamp drops the cached parse and leaves the version alone', async () => {
  const bridge = new BridgeStub()
  try {
    bridge.put('sync-d.PurStudio', { content: documentText([text('a')]), mtime: 100 })
    await loadStudioDocument('sync-d.PurStudio')
    applyRemoteStudioSave('sync-d.PurStudio', [text('b')], undefined, VIEW)
    const reopened = await loadStudioDocument('sync-d.PurStudio')
    assert.equal(bridge.reads, 2, 'the cached parse could not be trusted and was re-read')
    assert.deepEqual(reopened.elements, [text('a')])
  } finally {
    bridge.restore()
  }
})

test('the image decode timeout is bounded and a stalled decode settles as failed', async () => {
  assert.ok(IMAGE_DECODE_TIMEOUT_MS >= 15_000 && IMAGE_DECODE_TIMEOUT_MS <= 20_000, `timeout ${IMAGE_DECODE_TIMEOUT_MS}`)
  const originalFetch = globalThis.fetch
  let aborted = false
  const stub: typeof fetch = (_input, init) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      aborted = true
      reject(new Error('aborted'))
    })
  })
  globalThis.fetch = stub
  try {
    const started = Date.now()
    const bitmap = await decodeBitmap('http://example.invalid/slow.png', undefined, 25)
    assert.equal(bitmap, undefined)
    assert.equal(aborted, true)
    assert.ok(Date.now() - started < 1000, 'the timeout must settle well before the 15 s default')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('decodeBitmap resolves the bitmap when the fetch and decode finish in time', async () => {
  const originalFetch = globalThis.fetch
  const originalBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap')
  const bitmap = {} as CanvasImageSource
  globalThis.fetch = (async () => new Response(new Blob(['png']), { status: 200 })) as typeof fetch
  Object.assign(globalThis, { createImageBitmap: async () => bitmap })
  try {
    assert.equal(await decodeBitmap('http://example.invalid/fast.png', undefined, 1000), bitmap)
  } finally {
    globalThis.fetch = originalFetch
    if (originalBitmap === undefined) Reflect.deleteProperty(globalThis, 'createImageBitmap')
    else Object.defineProperty(globalThis, 'createImageBitmap', originalBitmap)
  }
})

test('the image cache records a failed bitmap decode and settles the repaint', async () => {
  const originalFetch = globalThis.fetch
  const originalBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap')
  globalThis.fetch = (async () => new Response('missing', { status: 404 })) as typeof fetch
  Object.assign(globalThis, {
    createImageBitmap: async () => {
      throw new Error('decode must not run after a failed fetch')
    },
  })
  try {
    const cache = new PurImageCache()
    const settled: string[] = []
    cache.request('附件/坏图.png', () => { settled.push('settled') })
    await new Promise((resolve) => setTimeout(resolve, 10))
    assert.equal(cache.map.failedKeys?.has('附件/坏图.png'), true)
    assert.deepEqual(settled, ['settled'])
  } finally {
    globalThis.fetch = originalFetch
    if (originalBitmap === undefined) Reflect.deleteProperty(globalThis, 'createImageBitmap')
    else Object.defineProperty(globalThis, 'createImageBitmap', originalBitmap)
  }
})
