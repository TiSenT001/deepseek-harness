/**
 * Cross-window document sync for one Pur canvas. Same-origin windows (the
 * workspace canvas and its popout, or two split panes) share a BroadcastChannel:
 * local edits are announced as full snapshots ordered by a logical revision, a
 * newly mounted pane asks existing panes for their current state with a hello
 * handshake, and a successful write reports the version stamp it produced so a
 * peer's next save is not rejected as stale. The protocol is pure and takes an
 * injectable transport so Node tests can drive order, loss and teardown.
 * @module dsh-obsidian-vault/client/pur/sync
 */
import type { PurElement } from '../../pur-kernel/index.ts'

/** Channel every pane shares; each message carries its document path. */
export const PUR_SYNC_CHANNEL = 'dsh-obsidian-vault/pur-documents'

/** Base wait before answering a hello, so other windows with newer state can answer first. */
const DEFAULT_HELLO_RESPONSE_DELAY_MS = 40

/** Extra delay spread added per window, derived from its source id. */
const HELLO_RESPONSE_JITTER_MS = 25

/** A newly mounted pane asks existing panes for the current state. */
export interface PurSyncHelloMessage {
  /** Message discriminator. */
  readonly kind: 'hello'
  /** Pane instance that sent the message. */
  readonly sourceId: string
  /** Vault-relative document path the sender is showing. */
  readonly path: string
}

/** One document state, posted after local edits and in answer to a hello. */
export interface PurSyncSnapshotMessage {
  /** Message discriminator. */
  readonly kind: 'snapshot'
  /** Pane instance that sent the message. */
  readonly sourceId: string
  /** Vault-relative document path this state belongs to. */
  readonly path: string
  /** Monotonic logical revision assigned by the sender. */
  readonly revision: number
  /** Top-level element tree. */
  readonly elements: readonly PurElement[]
}

/** A state this window just wrote to disk, with the version the write produced. */
export interface PurSyncSavedMessage {
  /** Message discriminator. */
  readonly kind: 'saved'
  /** Pane instance that sent the message. */
  readonly sourceId: string
  /** Vault-relative document path this state belongs to. */
  readonly path: string
  /** Monotonic logical revision assigned by the sender. */
  readonly revision: number
  /** Top-level element tree the sender persisted. */
  readonly elements: readonly PurElement[]
  /** Modification time the host reported for the write, when available. */
  readonly mtime?: number
}

/** Every message that travels on the channel. */
export type PurSyncMessage = PurSyncHelloMessage | PurSyncSnapshotMessage | PurSyncSavedMessage

/** Ordering key: the higher revision wins, and equal revisions break by source id. */
export interface PurSyncOrder {
  /** Logical revision. */
  readonly revision: number
  /** Pane instance that produced the revision. */
  readonly sourceId: string
}

/** State delivered when a remote snapshot wins the order. */
export interface PurRemoteState {
  /** The remote top-level element tree. */
  readonly elements: PurElement[]
  /** Revision that won. */
  readonly revision: number
  /** Pane instance that produced the winning state. */
  readonly sourceId: string
  /** True when the sender had just written this state to disk. */
  readonly saved: boolean
  /** Modification time reported with a write, when available. */
  readonly mtime?: number
}

/** A remote write report, delivered for every valid `saved` message. */
export interface PurRemoteSaved {
  /** The persisted top-level element tree. */
  readonly elements: PurElement[]
  /** Revision of the persisted state. */
  readonly revision: number
  /** Pane instance that wrote the file. */
  readonly sourceId: string
  /** True when the saved state also won the order and replaced the local tree. */
  readonly applied: boolean
  /** Modification time reported for the write, when available. */
  readonly mtime?: number
}

/** Transport over one named channel; tests replace BroadcastChannel with memory. */
export interface PurSyncTransport {
  /**
   * Send one message to every other pane on the channel.
   * @param message - the protocol message.
   */
  post(message: PurSyncMessage): void
  /**
   * Subscribe to raw messages from other panes.
   * @param listener - receives each raw value for validation.
   * @returns the unsubscribe function.
   */
  subscribe(listener: (message: unknown) => void): () => void
  /** Release the channel and its listener. */
  close(): void
}

/** Creates the transport for a channel name; returning undefined disables sync. */
export type PurSyncTransportFactory = (channelName: string) => PurSyncTransport | undefined

/** Options for {@link PurDocumentSync}. */
export interface PurDocumentSyncOptions {
  /** Vault-relative path this pane edits; messages for other paths are ignored. */
  readonly path: string
  /** Unique id for this pane instance; defaults to a fresh random id. */
  readonly sourceId?: string
  /** Transport factory; defaults to BroadcastChannel. */
  readonly createTransport?: PurSyncTransportFactory
  /** Called when a remote state wins the order and must replace the local elements. */
  readonly onRemoteSnapshot: (remote: PurRemoteState) => void
  /** Called for every valid remote write report, including one whose elements lost the order. */
  readonly onRemoteSaved?: (saved: PurRemoteSaved) => void
  /** Current local elements for answering a hello; undefined while the document is not loaded. */
  readonly readLocal?: () => readonly PurElement[] | undefined
  /** Base wait before answering a hello; defaults to 40 ms. */
  readonly helloResponseDelayMs?: number
  /** Timer scheduler; defaults to the global `setTimeout`. */
  readonly schedule?: (callback: () => void, delayMs: number) => unknown
  /** Timer canceller matching {@link schedule}; defaults to the global `clearTimeout`. */
  readonly cancelSchedule?: (handle: unknown) => void
}

/**
 * Create a fresh source id for one mounted pane instance.
 * @returns a random id that sorts deterministically for equal-revision ties.
 */
export function createPurSyncSourceId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Compare two ordering keys.
 * @param left - candidate order.
 * @param right - current order.
 * @returns a positive number when `left` is newer, negative when older, zero when equal.
 */
export function comparePurSyncOrder(left: PurSyncOrder, right: PurSyncOrder): number {
  if (left.revision !== right.revision) return left.revision > right.revision ? 1 : -1
  if (left.sourceId === right.sourceId) return 0
  return left.sourceId > right.sourceId ? 1 : -1
}

/** Element kinds the wire validator accepts. */
const ELEMENT_TYPES: readonly string[] = ['text', 'image', 'note-link', 'code-node', 'group', 'line']

/**
 * Narrow an untrusted value to a plain record.
 * @param value - candidate.
 * @returns the record, or undefined for arrays, `null` and primitives.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Whether a value is a finite number.
 * @param value - candidate.
 * @returns true for a finite numeric value.
 */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * Validate one element from the channel. Only the properties the renderer and
 * controller read are required; unknown extras pass through like the document
 * parser passes them through.
 * @param value - candidate element.
 * @returns true when the value has a known kind and the fields that kind needs.
 */
function isPurElement(value: unknown): value is PurElement {
  if (!isRecord(value)) return false
  const type = value['type']
  if (typeof type !== 'string' || !ELEMENT_TYPES.includes(type)) return false
  if (typeof value['id'] !== 'string' || value['id'] === '') return false
  for (const key of ['x', 'y', 'w', 'h']) {
    const coordinate = value[key]
    if (coordinate !== undefined && !isFiniteNumber(coordinate)) return false
  }
  switch (type) {
    case 'group': {
      const children = value['children']
      return Array.isArray(children) && children.every(isPurElement)
    }
    case 'image': return typeof value['original'] === 'string'
    case 'line': return typeof value['from'] === 'string' && typeof value['to'] === 'string'
    case 'note-link': return typeof value['content'] === 'string' && typeof value['link'] === 'string'
    case 'text':
    case 'code-node': return typeof value['content'] === 'string'
    default: return false
  }
}

/**
 * Validate a top-level element list.
 * @param value - candidate list.
 * @returns the elements, or undefined when any item is not a valid element.
 */
function readElements(value: unknown): PurElement[] | undefined {
  if (!Array.isArray(value)) return undefined
  const elements: PurElement[] = []
  for (const item of value) {
    if (!isPurElement(item)) return undefined
    elements.push(item)
  }
  return elements
}

/**
 * Validate one raw channel value and narrow it to a protocol message.
 * @param value - raw data from the transport.
 * @returns the message, or undefined when the value is not a valid message.
 */
export function parsePurSyncMessage(value: unknown): PurSyncMessage | undefined {
  if (!isRecord(value)) return undefined
  const kind = value['kind']
  if (kind !== 'hello' && kind !== 'snapshot' && kind !== 'saved') return undefined
  const sourceId = value['sourceId']
  const path = value['path']
  if (typeof sourceId !== 'string' || sourceId === '' || typeof path !== 'string' || path === '') return undefined
  if (kind === 'hello') return { kind, sourceId, path }
  const revision = value['revision']
  if (!isFiniteNumber(revision) || revision < 0) return undefined
  const elements = readElements(value['elements'])
  if (elements === undefined) return undefined
  if (kind === 'snapshot') return { kind, sourceId, path, revision, elements }
  const mtime = value['mtime']
  if (mtime !== undefined && !isFiniteNumber(mtime)) return undefined
  return { kind, sourceId, path, revision, elements, ...(mtime === undefined ? {} : { mtime }) }
}

/**
 * Build the default transport over the browser's BroadcastChannel.
 * @param channelName - same-origin channel name.
 * @returns the transport, or undefined when BroadcastChannel is unavailable.
 */
export function broadcastChannelTransport(channelName: string): PurSyncTransport | undefined {
  if (typeof BroadcastChannel !== 'function') return undefined
  const channel = new BroadcastChannel(channelName)
  return {
    post: (message) => { channel.postMessage(message) },
    subscribe: (listener) => {
      const onMessage = (event: MessageEvent): void => { listener(event.data) }
      channel.addEventListener('message', onMessage)
      return () => { channel.removeEventListener('message', onMessage) }
    },
    close: () => {
      channel.close()
    },
  }
}

/**
 * Content fingerprint used to suppress no-op announcements. A document that
 * cannot be serialised gets a unique sentinel instead of throwing out of an
 * edit handler; such a state is announced rather than silently skipped.
 * @param elements - the element tree.
 * @returns a string that changes when the tree content changes.
 */
function fingerprint(elements: readonly PurElement[]): string {
  try {
    return JSON.stringify(elements)
  } catch {
    return `unserialisable:${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`
  }
}

/**
 * Deterministic offset for handshake answers, so two responders do not answer
 * in the same instant; the receiver still applies the newest by order.
 * @param sourceId - the answering pane's id.
 * @returns milliseconds to add to the base answer delay.
 */
function helloJitter(sourceId: string): number {
  let hash = 0
  for (let index = 0; index < sourceId.length; index++) {
    hash = (hash * 31 + sourceId.charCodeAt(index)) >>> 0
  }
  return hash % HELLO_RESPONSE_JITTER_MS
}

/** Result of reading the local tree for a handshake. */
interface HelloLocal {
  /** Current local tree. */
  readonly elements: readonly PurElement[]
  /** Fingerprint of that tree. */
  readonly json: string
  /** Existing revision to reuse, undefined when the tree still needs a fresh one. */
  readonly revision?: number
}

/**
 * One pane's side of the document channel: tracks the highest revision it has
 * seen, announces local state, answers handshakes, and applies newer remote
 * states in `(revision, sourceId)` order. Two windows editing at the same
 * revision converge on the state with the lexicographically larger source id.
 */
export class PurDocumentSync {
  private readonly path: string
  private readonly sourceId: string
  private readonly options: PurDocumentSyncOptions
  private readonly schedule: (callback: () => void, delayMs: number) => unknown
  private readonly cancelSchedule: (handle: unknown) => void
  private transport: PurSyncTransport | undefined
  private unsubscribe: (() => void) | undefined
  private helloResponse: unknown | null = null
  private current: PurSyncOrder = { revision: 0, sourceId: '' }
  private observedMax = 0
  private lastJson: string | null = null
  private started = false
  private disposed = false

  /**
   * @param options - path, identity, callbacks and optional transport/timers.
   */
  constructor(options: PurDocumentSyncOptions) {
    this.options = options
    this.path = options.path
    this.sourceId = options.sourceId ?? createPurSyncSourceId()
    this.schedule = options.schedule ?? ((callback, delayMs) => setTimeout(callback, delayMs))
    this.cancelSchedule = options.cancelSchedule ?? ((handle) => { clearTimeout(handle as ReturnType<typeof setTimeout>) })
  }

  /** The ordering key currently winning for this path. @returns a copy of the order. */
  get order(): PurSyncOrder {
    return { ...this.current }
  }

  /** This pane's source id. @returns the id used on every message it sends. */
  get id(): string {
    return this.sourceId
  }

  /** Whether {@link dispose} has run. @returns true after teardown. */
  get isDisposed(): boolean {
    return this.disposed
  }

  /**
   * Open the channel and ask existing panes for their state. The request is
   * sent once; later calls are ignored.
   */
  start(): void {
    if (this.started || this.disposed) return
    this.started = true
    const factory = this.options.createTransport ?? broadcastChannelTransport
    this.transport = factory(PUR_SYNC_CHANNEL)
    if (this.transport === undefined) return
    this.unsubscribe = this.transport.subscribe((message) => { this.receive(message) })
    this.post({ kind: 'hello', sourceId: this.sourceId, path: this.path })
  }

  /**
   * Remember the document this pane loaded from disk or received before it was
   * ready. It is the baseline that makes the first edit a meaningful revision;
   * it is not an edit itself and sends nothing.
   * @param elements - the loaded element tree.
   */
  noteLocalLoaded(elements: readonly PurElement[]): void {
    if (this.disposed) return
    this.lastJson = fingerprint(elements)
  }

  /**
   * Announce the local tree after an edit. Content identical to the last
   * announced or applied state is not sent again, so a click that commits no
   * change does not bump the revision.
   * @param elements - the current local element tree.
   * @returns the revision assigned, or undefined when there was nothing to send.
   */
  announceLocal(elements: readonly PurElement[]): number | undefined {
    if (this.disposed) return undefined
    const json = fingerprint(elements)
    if (json === this.lastJson) return undefined
    const revision = this.nextRevision()
    this.lastJson = json
    this.current = { revision, sourceId: this.sourceId }
    this.cancelHelloResponse()
    this.post({ kind: 'snapshot', sourceId: this.sourceId, path: this.path, revision, elements: [...elements] })
    return revision
  }

  /**
   * Announce a local write: the persisted element tree, its revision and the
   * modification time the host reported. A state already announced by
   * {@link announceLocal} reuses that revision; an unannounced or remote-owned
   * state claims a fresh revision so the write is a distinct last-writer state.
   * @param elements - the persisted element tree.
   * @param mtime - the write's modification time, when the host reported one.
   * @returns the revision assigned, or undefined when the session is disposed.
   */
  announceSaved(elements: readonly PurElement[], mtime?: number): number | undefined {
    if (this.disposed) return undefined
    const json = fingerprint(elements)
    let revision = this.current.revision
    if (json !== this.lastJson || this.current.sourceId !== this.sourceId || revision === 0) {
      revision = this.nextRevision()
      this.lastJson = json
    }
    this.current = { revision, sourceId: this.sourceId }
    this.cancelHelloResponse()
    this.post({
      kind: 'saved',
      sourceId: this.sourceId,
      path: this.path,
      revision,
      elements: [...elements],
      ...(mtime === undefined ? {} : { mtime }),
    })
    return revision
  }

  /**
   * Remove the message listener, cancel the handshake timer and close the
   * channel. Announcements and receives after this are no-ops.
   */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.cancelHelloResponse()
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.transport?.close()
    this.transport = undefined
  }

  /**
   * Handle one raw transport value: validate it, drop other paths and our own
   * messages, and route hello or snapshot/saved messages.
   * @param raw - raw value from the transport.
   */
  private receive(raw: unknown): void {
    if (this.disposed) return
    const message = parsePurSyncMessage(raw)
    if (message === undefined || message.path !== this.path) return
    if (message.sourceId === this.sourceId) return
    if (message.kind === 'hello') {
      this.scheduleHelloResponse()
      return
    }
    this.applyRemote(message)
  }

  /**
   * Read the local state if it is worth sending to a newcomer. A tree matching
   * the loaded state and carrying no revision adds nothing over disk, so it is
   * skipped; a tree that differs from the last announcement needs a fresh
   * revision when the answer is sent.
   * @returns the tree, its fingerprint and the revision to reuse when one exists.
   */
  private localStateForHello(): HelloLocal | undefined {
    const elements = this.options.readLocal?.()
    if (elements === undefined) return undefined
    const json = fingerprint(elements)
    if (json === this.lastJson) {
      return this.current.revision > 0 ? { elements, json, revision: this.current.revision } : undefined
    }
    return { elements, json }
  }

  /** Schedule one snapshot answer unless another one is already pending. */
  private scheduleHelloResponse(): void {
    if (this.disposed || this.helloResponse !== null) return
    if (this.localStateForHello() === undefined) return
    const base = Math.max(0, this.options.helloResponseDelayMs ?? DEFAULT_HELLO_RESPONSE_DELAY_MS)
    this.helloResponse = this.schedule(() => {
      this.helloResponse = null
      this.respondToHello()
    }, base + helloJitter(this.sourceId))
  }

  /** Post the current local state as a snapshot answer to a hello. */
  private respondToHello(): void {
    if (this.disposed) return
    const local = this.localStateForHello()
    if (local === undefined) return
    let revision = local.revision
    if (revision === undefined) {
      revision = this.nextRevision()
      this.lastJson = local.json
      this.current = { revision, sourceId: this.sourceId }
    }
    this.post({ kind: 'snapshot', sourceId: this.sourceId, path: this.path, revision, elements: [...local.elements] })
  }

  /**
   * Apply a remote snapshot or write report: newest order wins the local tree,
   * and every write report reaches the version callback. A write report whose
   * elements lost still tells the receiver which version the disk now holds.
   * @param message - validated snapshot or saved message from another pane.
   */
  private applyRemote(message: PurSyncSnapshotMessage | PurSyncSavedMessage): void {
    const incoming: PurSyncOrder = { revision: message.revision, sourceId: message.sourceId }
    const comparison = comparePurSyncOrder(incoming, this.current)
    if (this.helloResponse !== null && this.yieldHelloTo(incoming)) this.cancelHelloResponse()
    this.observedMax = Math.max(this.observedMax, message.revision)
    const applied = comparison > 0
    if (applied) {
      this.current = incoming
      this.lastJson = fingerprint(message.elements)
      this.options.onRemoteSnapshot({
        elements: [...message.elements],
        revision: message.revision,
        sourceId: message.sourceId,
        saved: message.kind === 'saved',
        ...(message.kind === 'saved' && message.mtime !== undefined ? { mtime: message.mtime } : {}),
      })
    }
    if (message.kind === 'saved') {
      this.options.onRemoteSaved?.({
        elements: [...message.elements],
        revision: message.revision,
        sourceId: message.sourceId,
        applied,
        ...(message.mtime !== undefined ? { mtime: message.mtime } : {}),
      })
    }
  }

  /**
   * Whether an incoming peer state makes our pending hello answer redundant. A
   * strictly newer state wins; at the same revision a relay yields to any peer
   * that already answered (both carry the same content), while the pane that
   * owns the revision keeps its answer only when it wins the source-id tie.
   * @param incoming - order of the peer state just received.
   * @returns true when the pending answer should be dropped.
   */
  private yieldHelloTo(incoming: PurSyncOrder): boolean {
    if (incoming.revision > this.current.revision) return true
    if (incoming.revision < this.current.revision) return false
    if (this.current.sourceId === this.sourceId) return incoming.sourceId > this.sourceId
    return true
  }

  /** Claim the next logical revision, above everything observed so far. @returns the revision. */
  private nextRevision(): number {
    const revision = Math.max(this.observedMax, this.current.revision) + 1
    this.observedMax = revision
    return revision
  }

  /** Cancel a pending hello answer, if one is scheduled. */
  private cancelHelloResponse(): void {
    if (this.helloResponse === null) return
    this.cancelSchedule(this.helloResponse)
    this.helloResponse = null
  }

  /**
   * Post one message through the open transport.
   * @param message - the protocol message.
   */
  private post(message: PurSyncMessage): void {
    this.transport?.post(message)
  }
}
