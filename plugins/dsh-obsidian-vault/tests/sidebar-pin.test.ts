import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createSidebarPinController,
  type SidebarPinController,
  type SidebarPinOpenTab,
  type SidebarPinSchedule,
  type SidebarPinService,
} from '../src/client/sidebar-pin.ts'

const KIND = 'obsidian-vault'
const ADOPTION_ERROR = 'sidebarRight: no session surface is mounted'
const DEFAULT_RETRY = { delayMs: 60, maxAttempts: 4 }

interface Observable<T> {
  getSnapshot(): T
  subscribe(listener: () => void): () => void
  set(next: T): void
  setSilently(next: T): void
  listenerCount(): number
}

/** Minimal snapshot source matching the DSH observable contract. */
function observable<T>(initial: T): Observable<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next) {
      value = next
      for (const listener of [...listeners]) listener()
    },
    setSilently(next) { value = next },
    listenerCount: () => listeners.size,
  }
}

interface ManualScheduler {
  readonly schedule: SidebarPinSchedule
  pending(): number
  delays(): number[]
  runNext(): boolean
}

/** Timer source the tests advance explicitly instead of sleeping. */
function manualScheduler(): ManualScheduler {
  let next = 0
  const timers = new Map<number, { callback: () => void; delayMs: number }>()
  return {
    schedule(callback, delayMs) {
      const id = ++next
      timers.set(id, { callback, delayMs })
      return () => { timers.delete(id) }
    },
    pending: () => timers.size,
    delays: () => [...timers.values()].map(timer => timer.delayMs),
    runNext() {
      const entry = timers.entries().next()
      if (entry.done === true) return false
      const [id, timer] = entry.value
      timers.delete(id)
      timer.callback()
      return true
    },
  }
}

interface Opened {
  readonly session: string | undefined
  readonly kind: string
}

interface Closed {
  readonly sessionId: string
  readonly tabId: string
}

interface HarnessOptions {
  readonly mounted?: string | undefined
  readonly openTabs?: boolean
  readonly retry?: { readonly delayMs: number; readonly maxAttempts: number }
  /** Pre-existing open tabs, as startup discovery reads saved layouts. */
  readonly savedTabs?: readonly SidebarPinOpenTab[]
  /** `'absent'` omits `closeIn`; `'throw'` makes every close reject. */
  readonly closeIn?: 'absent' | 'throw'
}

interface Harness {
  readonly controller: SidebarPinController
  readonly mounted: Observable<string | undefined>
  readonly openTabs: Observable<readonly SidebarPinOpenTab[]>
  readonly scheduler: ManualScheduler
  readonly opened: Opened[]
  readonly closed: Closed[]
  /** Ordered `open:` / `close:` events across the service. */
  readonly events: string[]
  readonly errors: unknown[]
  /**
   * Replace what each `openTab` call does before the default successful
   * adoption publication; throw to simulate a rejected open.
   */
  behave(next: (call: number, session: string | undefined) => void): void
}

/** Build a controller over a controllable mounted source and open-tab inventory. */
function harness(options: HarnessOptions = {}): Harness {
  const mounted = observable<string | undefined>(options.mounted)
  const openTabs = observable<readonly SidebarPinOpenTab[]>(options.savedTabs ?? [])
  const scheduler = manualScheduler()
  const opened: Opened[] = []
  const closed: Closed[] = []
  const events: string[] = []
  const errors: unknown[] = []
  let calls = 0
  let tabCounter = 0
  let behavior: ((call: number, session: string | undefined) => void) | undefined
  const closeIn = options.closeIn === 'absent'
    ? undefined
    : (sessionId: string, tabId: string): void => {
        const entry = openTabs.getSnapshot().find(tab => tab.sessionId === sessionId && tab.tabId === tabId)
        closed.push({ sessionId, tabId })
        events.push(`close:${sessionId}:${tabId}`)
        if (options.closeIn === 'throw') throw new Error('close failed')
        if (entry !== undefined) openTabs.set(openTabs.getSnapshot().filter(tab => tab !== entry))
      }
  const service: SidebarPinService = {
    mounted,
    ...(options.openTabs === false ? {} : { openTabs }),
    ...(closeIn === undefined ? {} : { closeIn }),
    openTab(kind) {
      calls += 1
      const session = mounted.getSnapshot()
      opened.push({ session, kind })
      events.push(`open:${session ?? 'none'}:${kind}`)
      behavior?.(calls, session)
      if (session === undefined) return
      // A successful open commits the tab and publishes the inventory, like adoption does.
      // A page already present in the Session is revealed with its existing identity.
      const existing = openTabs.getSnapshot().find(tab => tab.sessionId === session && tab.kind === kind)
      if (existing !== undefined) return
      tabCounter += 1
      openTabs.set([...openTabs.getSnapshot(), { sessionId: session, tabId: `tab-${tabCounter}`, kind }])
    },
  }
  const controller = createSidebarPinController({
    kind: KIND,
    service,
    retry: options.retry ?? DEFAULT_RETRY,
    schedule: scheduler.schedule,
    onError: (error) => { errors.push(error) },
  })
  return {
    controller,
    mounted,
    openTabs,
    scheduler,
    opened,
    closed,
    events,
    errors,
    behave(next) { behavior = next },
  }
}

test('enabling pins the on-screen Session once and ignores later inventory changes', () => {
  const h = harness({ mounted: 'session-a' })
  h.controller.setEnabled(true)
  assert.deepEqual(h.opened, [{ session: 'session-a', kind: KIND }])
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)

  // The same Session notification and tab closes/collapses are not new visits.
  h.mounted.set('session-a')
  h.openTabs.set([])
  assert.equal(h.opened.length, 1)
  assert.equal(h.closed.length, 0)
  assert.equal(h.scheduler.pending(), 0)

  // Enabling again is idempotent.
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
})

test('retries a missing session surface until adoption succeeds', () => {
  const h = harness({ mounted: 'session-a' })
  h.behave((call) => {
    if (call < 3) throw new Error(ADOPTION_ERROR)
  })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
  assert.equal(h.scheduler.pending(), 1)
  assert.deepEqual(h.scheduler.delays(), [DEFAULT_RETRY.delayMs])

  h.scheduler.runNext()
  assert.equal(h.opened.length, 2)
  assert.equal(h.scheduler.pending(), 1)

  h.scheduler.runNext()
  assert.equal(h.opened.length, 3)
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)

  // Once the pin settled, a manual close does not reopen even though the inventory changed.
  h.openTabs.set([])
  assert.equal(h.opened.length, 3)
  assert.equal(h.closed.length, 0)
})

test('switching conversations closes the departing tab, pins the arrival, and restores the first', () => {
  const h = harness({ mounted: 'session-a' })
  h.controller.setEnabled(true)
  h.mounted.set('session-b')
  h.mounted.set('session-a')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-b', 'session-a'])
  // Each switch closes the departing Session's vault tab before opening the arrival.
  assert.deepEqual(h.closed.map(entry => entry.sessionId), ['session-a', 'session-b'])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-a'])
  assert.equal(h.events[0], 'open:session-a:obsidian-vault')
  assert.equal(h.events[1], `close:session-a:${h.closed[0]!.tabId}`)
  assert.equal(h.events[2], 'open:session-b:obsidian-vault')
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)
})

test('a visit start closes other Sessions\' matching tabs, never the current Session or other kinds', () => {
  const h = harness({
    mounted: 'session-a',
    savedTabs: [
      { sessionId: 'session-a', tabId: 'current-tab', kind: KIND },
      { sessionId: 'session-c', tabId: 'other-tab', kind: KIND },
      { sessionId: 'session-c', tabId: 'browser-tab', kind: 'browser' },
    ],
  })
  h.controller.setEnabled(true)
  // The current Session's own tab is revealed instead of being closed or duplicated.
  assert.deepEqual(h.opened, [{ session: 'session-a', kind: KIND }])
  assert.deepEqual(h.closed, [{ sessionId: 'session-c', tabId: 'other-tab' }])
  assert.deepEqual(h.events, ['close:session-c:other-tab', 'open:session-a:obsidian-vault'])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => `${tab.sessionId}:${tab.tabId}:${tab.kind}`), [
    'session-a:current-tab:obsidian-vault',
    'session-c:browser-tab:browser',
  ])

  // Arriving at session-b closes only the departing session-a tab.
  h.mounted.set('session-b')
  assert.deepEqual(h.closed, [{ sessionId: 'session-c', tabId: 'other-tab' }, { sessionId: 'session-a', tabId: 'current-tab' }])
  assert.deepEqual(h.events.slice(-2), ['close:session-a:current-tab', 'open:session-b:obsidian-vault'])
  assert.deepEqual(h.openTabs.getSnapshot().filter(tab => tab.kind === KIND).map(tab => tab.sessionId), ['session-b'])
})

test('a Session visit that collapses mid-retry hands the attempt to the next Session', () => {
  const h = harness({ mounted: 'session-a' })
  h.behave((call) => {
    if (call <= 2) throw new Error(ADOPTION_ERROR)
  })
  h.controller.setEnabled(true)
  h.scheduler.runNext()
  assert.equal(h.opened.length, 2)
  assert.equal(h.scheduler.pending(), 1)

  h.mounted.set('session-b')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-a', 'session-b'])
  assert.equal(h.closed.length, 0)
  assert.equal(h.scheduler.pending(), 0)
})

test('enabling without a Session waits for one, and returning after a global panel starts a fresh visit', () => {
  const h = harness({ mounted: undefined })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 0)
  assert.equal(h.mounted.listenerCount(), 1)
  assert.equal(h.openTabs.listenerCount(), 1)

  h.mounted.set('session-a')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a'])
  const pinnedTabId = h.openTabs.getSnapshot()[0]!.tabId

  h.mounted.set(undefined)
  // A global main panel closes the hidden Session's pinned tab and does not reopen it.
  assert.deepEqual(h.closed, [{ sessionId: 'session-a', tabId: pinnedTabId }])
  assert.equal(h.opened.length, 1)
  assert.deepEqual(h.openTabs.getSnapshot(), [])
  assert.equal(h.scheduler.pending(), 0)

  h.mounted.set('session-a')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-a'])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-a'])
  assert.equal(h.errors.length, 0)
})

test('a global panel closes the departing and other Sessions\' tabs and returning rebuilds the visit', () => {
  const h = harness({
    mounted: 'session-a',
    savedTabs: [
      { sessionId: 'session-c', tabId: 'c-tab', kind: KIND },
      { sessionId: 'session-c', tabId: 'c-browser', kind: 'browser' },
    ],
  })
  h.controller.setEnabled(true)
  const pinnedTabId = h.openTabs.getSnapshot().find(tab => tab.sessionId === 'session-a')!.tabId
  assert.deepEqual(h.closed, [{ sessionId: 'session-c', tabId: 'c-tab' }])
  assert.equal(h.opened.length, 1)

  // The main vault panel fills the main column: every pinned tab is closed.
  h.mounted.set(undefined)
  assert.deepEqual(h.closed, [
    { sessionId: 'session-c', tabId: 'c-tab' },
    { sessionId: 'session-a', tabId: pinnedTabId },
  ])
  assert.equal(h.opened.length, 1)
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => `${tab.sessionId}:${tab.kind}`), ['session-c:browser'])
  assert.equal(h.scheduler.pending(), 0)

  // Inventory churn while no Session is on screen does not reopen anything.
  h.openTabs.set([...h.openTabs.getSnapshot()])
  assert.equal(h.opened.length, 1)
  assert.equal(h.scheduler.pending(), 0)

  // Returning to the Conversation is a new visit that opens a fresh tab.
  h.mounted.set('session-a')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-a'])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => `${tab.sessionId}:${tab.kind}`), ['session-c:browser', 'session-a:obsidian-vault'])
  assert.equal(h.events.at(-1), 'open:session-a:obsidian-vault')
  assert.equal(h.errors.length, 0)
})

test('enabling while a global panel is on screen closes existing vault tabs without opening', () => {
  const h = harness({
    mounted: undefined,
    savedTabs: [
      { sessionId: 'session-a', tabId: 'a-tab', kind: KIND },
      { sessionId: 'session-b', tabId: 'b-tab', kind: KIND },
      { sessionId: 'session-b', tabId: 'b-browser', kind: 'browser' },
    ],
  })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 0)
  assert.deepEqual(h.closed, [
    { sessionId: 'session-a', tabId: 'a-tab' },
    { sessionId: 'session-b', tabId: 'b-tab' },
  ])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => `${tab.sessionId}:${tab.kind}`), ['session-b:browser'])
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)

  h.mounted.set('session-a')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a'])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => `${tab.sessionId}:${tab.kind}`), ['session-b:browser', 'session-a:obsidian-vault'])
})

test('a controller without closeIn tolerates a global panel and rebuilds on return', () => {
  const h = harness({ mounted: 'session-a', closeIn: 'absent' })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-a'])

  h.mounted.set(undefined)
  assert.equal(h.opened.length, 1)
  assert.equal(h.closed.length, 0)
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-a'])
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)

  h.mounted.set('session-a')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-a'])
  // The existing saved tab is revealed instead of duplicated or closed.
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-a'])
  assert.equal(h.closed.length, 0)
  assert.equal(h.errors.length, 0)
})

test('disabling cancels a pending retry, unsubscribes, and re-enabling starts a fresh visit', () => {
  const h = harness({ mounted: 'session-a' })
  let failing = true
  h.behave(() => {
    if (failing) throw new Error(ADOPTION_ERROR)
  })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
  assert.equal(h.scheduler.pending(), 1)

  h.controller.setEnabled(false)
  assert.equal(h.mounted.listenerCount(), 0)
  assert.equal(h.openTabs.listenerCount(), 0)
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.scheduler.runNext(), false)

  h.mounted.set('session-b')
  assert.equal(h.opened.length, 1)

  failing = false
  h.controller.setEnabled(true)
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-b'])
  assert.equal(h.scheduler.pending(), 0)
})

test('dispose clears timers and subscriptions and rejects later changes', () => {
  const h = harness({ mounted: 'session-a' })
  h.behave(() => { throw new Error(ADOPTION_ERROR) })
  h.controller.setEnabled(true)
  assert.equal(h.scheduler.pending(), 1)

  h.controller.dispose()
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.mounted.listenerCount(), 0)
  assert.equal(h.openTabs.listenerCount(), 0)

  h.scheduler.runNext()
  h.mounted.set('session-b')
  h.openTabs.set([{ sessionId: 'session-b', tabId: 'tab-b', kind: KIND }])
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
  assert.equal(h.closed.length, 0)
  assert.equal(h.errors.length, 0)

  h.controller.dispose()
})

test('the retry budget is bounded and a new visit starts a fresh budget', () => {
  const h = harness({ mounted: 'session-a', retry: { delayMs: 25, maxAttempts: 3 } })
  const adoptionError = new Error(ADOPTION_ERROR)
  h.behave(() => { throw adoptionError })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
  assert.equal(h.scheduler.pending(), 1)

  h.scheduler.runNext()
  assert.equal(h.opened.length, 2)
  assert.equal(h.scheduler.pending(), 1)

  h.scheduler.runNext()
  assert.equal(h.opened.length, 3)
  assert.equal(h.scheduler.pending(), 0)
  assert.deepEqual(h.errors, [adoptionError])

  // No further attempts in the settled visit, even when the inventory changes.
  h.openTabs.set([{ sessionId: 'session-a', tabId: 'tab-a', kind: KIND }])
  assert.equal(h.opened.length, 3)

  // Switching Sessions is a new visit with full budget.
  h.mounted.set('session-b')
  assert.equal(h.opened.length, 4)
  assert.equal(h.scheduler.pending(), 1)
})

test('a wiring failure stops immediately and is reported', () => {
  const h = harness({ mounted: 'session-a' })
  const wiringError = new Error('sidebarRight: no tab type is registered as "obsidian-vault"')
  h.behave(() => { throw wiringError })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
  assert.equal(h.scheduler.pending(), 0)
  assert.deepEqual(h.errors, [wiringError])

  h.openTabs.set([{ sessionId: 'session-a', tabId: 'tab-a', kind: KIND }])
  assert.equal(h.opened.length, 1)
})

test('an admission inventory change nudges the pending attempt before its timer', () => {
  const h = harness({ mounted: 'session-a' })
  let first = true
  h.behave(() => {
    if (first) {
      first = false
      throw new Error(ADOPTION_ERROR)
    }
  })
  h.controller.setEnabled(true)
  assert.equal(h.opened.length, 1)
  assert.equal(h.scheduler.pending(), 1)

  // The Session's store adopted and published its saved tab before the retry timer fired.
  h.openTabs.set([{ sessionId: 'session-a', tabId: 'saved-a', kind: KIND }])
  assert.equal(h.opened.length, 2)
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)
  assert.equal(h.closed.length, 0)
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.tabId), ['saved-a'])
})

test('a stale retry timer after an unnotified Session change settles the new visit', () => {
  const h = harness({ mounted: 'session-a' })
  let first = true
  h.behave(() => {
    if (first) {
      first = false
      throw new Error(ADOPTION_ERROR)
    }
  })
  h.controller.setEnabled(true)
  assert.equal(h.scheduler.pending(), 1)

  h.mounted.setSilently('session-b')
  h.scheduler.runNext()
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-b'])
  assert.equal(h.scheduler.pending(), 0)
})

test('a mounted change during an open is handled after the open returns', () => {
  const h = harness({ mounted: 'session-a' })
  let switched = false
  h.behave(() => {
    if (!switched) {
      switched = true
      h.mounted.set('session-b')
    }
  })
  h.controller.setEnabled(true)
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-b'])
  // The arriving Session's visit closes the tab session-a had just opened.
  assert.deepEqual(h.closed.map(entry => entry.sessionId), ['session-a'])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-b'])
  assert.equal(h.scheduler.pending(), 0)
})

test('a service without an open-tab inventory still retries on timers', () => {
  const h = harness({ mounted: 'session-a', openTabs: false })
  let first = true
  h.behave(() => {
    if (first) {
      first = false
      throw new Error(ADOPTION_ERROR)
    }
  })
  h.controller.setEnabled(true)
  assert.equal(h.scheduler.pending(), 1)
  h.scheduler.runNext()
  assert.equal(h.opened.length, 2)
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)
  assert.equal(h.closed.length, 0)
})

test('a controller without closeIn still pins and leaves old Sessions untouched', () => {
  const h = harness({ mounted: 'session-a', closeIn: 'absent' })
  h.controller.setEnabled(true)
  h.mounted.set('session-b')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-b'])
  assert.equal(h.closed.length, 0)
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-a', 'session-b'])
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)
})

test('a throwing closeIn does not block the arriving Session\'s pin', () => {
  const h = harness({ mounted: 'session-a', closeIn: 'throw' })
  h.controller.setEnabled(true)
  h.mounted.set('session-b')
  assert.deepEqual(h.opened.map(entry => entry.session), ['session-a', 'session-b'])
  assert.deepEqual(h.closed, [{ sessionId: 'session-a', tabId: 'tab-1' }])
  assert.deepEqual(h.openTabs.getSnapshot().map(tab => tab.sessionId), ['session-a', 'session-b'])
  assert.equal(h.scheduler.pending(), 0)
  assert.equal(h.errors.length, 0)
})

test('a manually closed tab does not reopen and does not trigger cleanup of other Sessions', () => {
  const h = harness({
    mounted: 'session-a',
    savedTabs: [{ sessionId: 'session-c', tabId: 'other-tab', kind: KIND }],
  })
  h.controller.setEnabled(true)
  assert.deepEqual(h.closed, [{ sessionId: 'session-c', tabId: 'other-tab' }])
  assert.equal(h.opened.length, 1)

  // The user closes the current Session's tab: the inventory drops it, but the visit is settled.
  h.openTabs.set([])
  assert.equal(h.opened.length, 1)
  assert.equal(h.closed.length, 1)
  assert.equal(h.scheduler.pending(), 0)
})
