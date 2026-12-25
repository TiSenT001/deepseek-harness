/**
 * Auto-pin state machine for the knowledge-base tab in the DSH right Sidebar.
 *
 * The right Sidebar keeps one layout per Session, and `openTab` rejects until
 * the on-screen Session's store is adopted. This controller pins the tab once
 * per Session visit: opening a Session, or turning the setting on, opens and
 * expands the tab once and closes the same kind's tabs left in other Sessions,
 * so only the active Session keeps a mounted workspace. Leaving for a global
 * main panel closes every Session's tab, and returning rebuilds the visit from
 * shared workspace state; later closes or collapses in the same visit are left
 * alone, and bounded retries cover the adoption gap without leaking timers.
 * @module dsh-obsidian-vault/client/sidebar-pin
 */

/** A readable snapshot source matching the DSH observable contract. */
export interface SidebarPinObservable<T> {
  /** Read the current value. */
  getSnapshot(): T
  /**
   * Listen for changes.
   * @param listener - synchronous invalidation callback.
   * @returns unsubscribe callback.
   */
  subscribe(listener: () => void): () => void
}

/** The open-tab record fields the pin uses to notice adoption. */
export interface SidebarPinOpenTab {
  /** Session owning the tab. */
  readonly sessionId: string
  /** Tab identity within its Session. */
  readonly tabId: string
  /** Registered tab kind. */
  readonly kind: string
}

/** The slice of `ctx.sidebarRight` the pin needs. */
export interface SidebarPinService {
  /** The Session currently on screen, or `undefined` when none is. */
  readonly mounted: SidebarPinObservable<string | undefined>
  /** Open tabs across saved and adopted Sessions; used to retry sooner after adoption. */
  readonly openTabs?: SidebarPinObservable<readonly SidebarPinOpenTab[]>
  /**
   * Open the page type by kind in the on-screen Session, expanding the column.
   * @param kind - registered page kind.
   */
  openTab(kind: string): void
  /**
   * Close one tab of an adopted Session. Not part of `ISidebarRight`; when the
   * controller does not expose it, other Sessions' tabs are left in place.
   * @param sessionId - Session owning the tab.
   * @param tabId - tab to close.
   */
  closeIn?(sessionId: string, tabId: string): void
}

/** Delay one retry and return its cancel function. */
export type SidebarPinSchedule = (callback: () => void, delayMs: number) => () => void

/** Bounded retry policy for one Session visit. */
export interface SidebarPinRetry {
  /** Delay from one failed attempt to the next. */
  readonly delayMs: number
  /** Total attempts in one visit, including the first. */
  readonly maxAttempts: number
}

/** Construction inputs for {@link createSidebarPinController}. */
export interface SidebarPinOptions {
  /** Registered page kind to pin. */
  readonly kind: string
  /** Right Sidebar operations. */
  readonly service: SidebarPinService
  /** Bounded retry policy. */
  readonly retry: SidebarPinRetry
  /** Scheduler for retries; defaults to `setTimeout`. */
  readonly schedule?: SidebarPinSchedule
  /** Reports the final open failure of a visit. */
  readonly onError?: (error: unknown) => void
}

/** Lifecycle face of the auto-pin state machine. */
export interface SidebarPinController {
  /**
   * Start or stop automatic opening. Repeating the current state is a no-op;
   * enabling after disabling starts a fresh visit for the on-screen Session.
   * @param enabled - whether the plugin setting allows the tab in the sidebar.
   */
  setEnabled(enabled: boolean): void
  /** Cancel pending work and release every subscription; idempotent. */
  dispose(): void
}

/** The `ISidebarRight` error thrown while the on-screen Session's store is not adopted yet. */
const ADOPTION_PENDING_MESSAGE = 'no session surface is mounted'

/**
 * Whether `openTab` rejected only because the Session's right-Sidebar store is not adopted yet.
 * @param error - rejection from the Sidebar service.
 * @returns `true` for the transient adoption gap; `false` for a wiring failure.
 */
function isAdoptionPending(error: unknown): boolean {
  return error instanceof Error && error.message.includes(ADOPTION_PENDING_MESSAGE)
}

/** Schedule with host timers. */
const defaultSchedule: SidebarPinSchedule = (callback, delayMs) => {
  const timer = globalThis.setTimeout(callback, delayMs)
  return () => { globalThis.clearTimeout(timer) }
}

/**
 * Create the automatic pin controller.
 * @param options - kind, Sidebar service, retry policy, scheduler, and error sink.
 * @returns lifecycle controls for the controller.
 */
export function createSidebarPinController(options: SidebarPinOptions): SidebarPinController {
  const { kind, service, retry, schedule = defaultSchedule, onError } = options
  let enabled = false
  let disposed = false
  let unsubscribeMounted: (() => void) | undefined
  let unsubscribeOpenTabs: (() => void) | undefined
  let cancelTimer: (() => void) | undefined
  /** Session whose current visit has already been attempted; a new mounted Session starts a new visit. */
  let visit: string | undefined
  /** Session waiting for a successful attempt; `undefined` once the visit settled. */
  let pending: string | undefined
  /** Attempts made in the current visit. */
  let attempts = 0
  let opening = false
  let mountedQueued = false

  const clearTimer = (): void => {
    cancelTimer?.()
    cancelTimer = undefined
  }

  const settle = (): void => {
    clearTimer()
    pending = undefined
    attempts = 0
  }

  /** Close this kind's tabs in every Session except `keep` (all Sessions when omitted); best effort. */
  const closeSessions = (keep?: string): void => {
    const closeIn = service.closeIn
    if (closeIn === undefined) return
    const tabs = service.openTabs?.getSnapshot()
    if (tabs === undefined) return
    for (const tab of tabs) {
      if (tab.kind !== kind || tab.sessionId === keep) continue
      try {
        closeIn.call(service, tab.sessionId, tab.tabId)
      } catch (closeError) {
        // A failed cleanup must not block the arriving Session's pin.
        void closeError
      }
    }
  }

  const flushMounted = (): void => {
    if (!mountedQueued) return
    mountedQueued = false
    handleMounted()
  }

  const open = (session: string): void => {
    if (disposed || !enabled || pending !== session) return
    attempts += 1
    opening = true
    try {
      service.openTab(kind)
    } catch (error) {
      opening = false
      if (!disposed && enabled && pending === session) {
        if (!isAdoptionPending(error) || attempts >= retry.maxAttempts) {
          settle()
          onError?.(error)
        } else {
          clearTimer()
          cancelTimer = schedule(() => {
            cancelTimer = undefined
            if (disposed || !enabled || pending !== session) return
            if (service.mounted.getSnapshot() !== session) {
              // The timer outlived its visit; settle on whatever is on screen now.
              visit = undefined
              settle()
              handleMounted()
              return
            }
            open(session)
          }, retry.delayMs)
        }
      }
      flushMounted()
      return
    }
    opening = false
    if (pending === session) settle()
    flushMounted()
  }

  const handleMounted = (): void => {
    if (disposed || !enabled) return
    const session = service.mounted.getSnapshot()
    if (session === undefined) {
      // No Session is on screen (a global main panel fills the main column).
      // Close every pinned tab so no hidden workspace outlives the visit and
      // shadows the main panel's shared state; returning starts a new visit.
      settle()
      visit = undefined
      closeSessions()
      return
    }
    if (visit === session) return
    settle()
    visit = session
    closeSessions(session)
    pending = session
    open(session)
  }

  const onMounted = (): void => {
    if (disposed || !enabled) return
    if (opening) {
      mountedQueued = true
      return
    }
    handleMounted()
  }

  const onOpenTabs = (): void => {
    if (disposed || !enabled || opening) return
    const session = pending
    if (session === undefined || service.mounted.getSnapshot() !== session) return
    // Adoption publishes the Session's open tabs; retry now instead of waiting for the timer.
    clearTimer()
    open(session)
  }

  const subscribe = (): void => {
    if (unsubscribeMounted !== undefined) return
    unsubscribeMounted = service.mounted.subscribe(onMounted)
    unsubscribeOpenTabs = service.openTabs?.subscribe(onOpenTabs)
  }

  const unsubscribe = (): void => {
    unsubscribeMounted?.()
    unsubscribeMounted = undefined
    unsubscribeOpenTabs?.()
    unsubscribeOpenTabs = undefined
  }

  const setEnabled = (next: boolean): void => {
    if (disposed || enabled === next) return
    enabled = next
    if (!next) {
      visit = undefined
      settle()
      unsubscribe()
      return
    }
    subscribe()
    handleMounted()
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    enabled = false
    visit = undefined
    settle()
    unsubscribe()
  }

  return { setEnabled, dispose }
}
