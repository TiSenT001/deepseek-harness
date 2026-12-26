/**
 * Debounced autosave, guarded mtime writes, conflict classification, and leave
 * flushing for the document editor. The controller owns no DOM and takes its
 * transport and timers by injection, so conflict, autosave, and dispose rules
 * are unit-tested directly with a fake scheduler.
 * @module dsh-obsidian-vault/client/ui/editor/live/save-controller
 */

/** Quiet period after the last keystroke before an autosave runs. */
export const AUTOSAVE_MS = 800

/** Save state shown in the editor's status bar and conflict banner. */
export type SaveState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'error'; readonly message: string }

/** Transport that writes one note with its expected modification time. */
export interface SaveTransport {
  /**
   * @param path - vault-relative note path.
   * @param content - complete note text.
   * @param baseMtime - expected mtime, or undefined to overwrite unconditionally.
   * @returns the new modification time, when the host reports one.
   */
  save(path: string, content: string, baseMtime: number | undefined): Promise<number>
}

/** Injectable timer pair used by the autosave debounce. */
export interface SaveTimers {
  set(handler: () => void, delayMs: number): unknown
  clear(handle: unknown): void
}

/** Options for {@link SaveController}. */
export interface SaveControllerOptions {
  readonly path: string
  readonly initialText: string
  readonly mtime: number | undefined
  readonly transport: SaveTransport
  readonly delayMs?: number
  readonly timers?: SaveTimers
  /** Called whenever the save state or dirty flag changes. */
  readonly onState?: (state: SaveState, dirty: boolean) => void
  /** Called after a write succeeds, with the fresh mtime. */
  readonly onSaved?: (mtime: number) => void
}

const DEFAULT_TIMERS: SaveTimers = {
  set: (handler, delayMs) => globalThis.setTimeout(handler, delayMs),
  clear: (handle) => { globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>) },
}

/** True when a save failed because the file changed on disk since it was read. */
export function isConflictError(cause: unknown): boolean {
  return typeof cause === 'object' && cause !== null
    && 'status' in cause && (cause as { status?: unknown }).status === 409
}

/** Human-readable text for a failed write. */
export function saveErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * Track one note's unsaved text and persist it on a debounce, on demand, or
 * when the editor is left.
 */
export class SaveController {
  private readonly path: string
  private readonly transport: SaveTransport
  private readonly delayMs: number
  private readonly timers: SaveTimers
  private readonly onState: SaveControllerOptions['onState']
  private readonly onSaved: SaveControllerOptions['onSaved']
  private saved: string
  private latest: string
  private baseMtime: number | undefined
  private current: SaveState = { kind: 'idle' }
  private timer: unknown
  private timerSet = false
  private inflight: Promise<boolean> | undefined
  private disposed = false

  /**
   * @param options - path, initial text, mtime, transport, timers, and callbacks.
   */
  constructor(options: SaveControllerOptions) {
    this.path = options.path
    this.saved = options.initialText
    this.latest = options.initialText
    this.baseMtime = options.mtime
    this.transport = options.transport
    this.delayMs = options.delayMs ?? AUTOSAVE_MS
    this.timers = options.timers ?? DEFAULT_TIMERS
    this.onState = options.onState
    this.onSaved = options.onSaved
  }

  /** True while the editor holds text not yet written. */
  get dirty(): boolean {
    return this.latest !== this.saved
  }

  /** Current save state. */
  get state(): SaveState {
    return this.current
  }

  /** True after the editor component disposed this controller. */
  get isDisposed(): boolean {
    return this.disposed
  }

  /**
   * Record new editor text and schedule a debounced save.
   * @param text - full document text after a change.
   */
  change(text: string): void {
    if (this.disposed) return
    this.latest = text
    if (text === this.saved) {
      this.cancelTimer()
      this.emit()
      return
    }
    this.emit()
    this.schedule()
  }

  /**
   * Save the latest text. Joins an in-flight write and retries once when the
   * document changed while that write was running.
   * @param force - overwrite without the mtime guard (conflict "overwrite").
   * @returns true when the document is clean afterwards; false on conflict or error.
   */
  async saveNow(force = false): Promise<boolean> {
    if (this.disposed) return this.latest === this.saved
    if (this.inflight !== undefined) {
      const result = await this.inflight
      if (!result) return false
      if (this.latest === this.saved) return true
      return this.saveNow(force)
    }
    if (!force && this.latest === this.saved) {
      this.cancelTimer()
      this.emit({ kind: 'idle' })
      return true
    }
    this.cancelTimer()
    const content = this.latest
    const promise = (async (): Promise<boolean> => {
      this.emit({ kind: 'saving' })
      try {
        const next = await this.transport.save(this.path, content, force ? undefined : this.baseMtime)
        this.saved = content
        this.baseMtime = next
        this.emit(this.latest === content ? { kind: 'saved' } : { kind: 'idle' })
        this.onSaved?.(next)
        return true
      } catch (cause) {
        if (isConflictError(cause)) {
          this.emit({ kind: 'conflict' })
          return false
        }
        this.emit({ kind: 'error', message: saveErrorMessage(cause) })
        return false
      }
    })()
    this.inflight = promise
    try {
      return await promise
    } finally {
      if (this.inflight === promise) this.inflight = undefined
      if (!this.disposed && this.latest !== this.saved && this.current.kind !== 'conflict' && this.current.kind !== 'error') {
        this.schedule()
      }
    }
  }

  /**
   * Save before leaving the editor for another view; a conflict keeps the
   * editor open instead of silently overwriting the external change.
   * @returns true when leaving is safe.
   */
  async flushOnLeave(): Promise<boolean> {
    if (this.disposed) return true
    if (this.latest === this.saved) return true
    return this.saveNow(false)
  }

  /**
   * Replace the tracked text with a freshly loaded file (conflict reload).
   * @param text - file content read from disk.
   * @param mtime - its modification time.
   */
  reload(text: string, mtime: number | undefined): void {
    this.cancelTimer()
    this.saved = text
    this.latest = text
    this.baseMtime = mtime
    this.emit({ kind: 'idle' })
  }

  /**
   * Stop timers and best-effort flush pending text when the editor unmounts.
   * The final write is unconditional, matching the source editor's leave flush.
   */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.cancelTimer()
    if (this.latest !== this.saved) {
      void this.transport.save(this.path, this.latest, undefined).catch(() => undefined)
    }
  }

  /** Schedule the next autosave tick. */
  private schedule(): void {
    this.cancelTimer()
    if (this.disposed) return
    this.timerSet = true
    this.timer = this.timers.set(() => {
      this.timerSet = false
      this.timer = undefined
      if (this.disposed) return
      if (this.latest === this.saved) {
        this.emit()
        return
      }
      if (this.inflight !== undefined) return
      void this.saveNow(false)
    }, this.delayMs)
  }

  /** Cancel a pending autosave tick. */
  private cancelTimer(): void {
    if (!this.timerSet) return
    this.timerSet = false
    this.timers.clear(this.timer)
    this.timer = undefined
  }

  /** Publish a state change, or re-publish when only the dirty flag moved. */
  private emit(next?: SaveState): void {
    if (next !== undefined) this.current = next
    this.onState?.(this.current, this.dirty)
  }
}
