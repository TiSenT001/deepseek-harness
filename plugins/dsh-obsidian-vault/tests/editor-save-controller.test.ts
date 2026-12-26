/**
 * Autosave controller: debounce, guarded writes, conflict/overwrite branches,
 * concurrent edits, leave flush, and dispose behavior.
 * @module dsh-obsidian-vault/tests/editor-save-controller
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AUTOSAVE_MS,
  SaveController,
  isConflictError,
  saveErrorMessage,
  type SaveState,
  type SaveTimers,
  type SaveTransport,
} from '../src/client/ui/editor/live/save-controller.ts'

/** Manual scheduler so debounce tests never wait on wall-clock timers. */
class FakeTimers implements SaveTimers {
  readonly handlers = new Map<number, { handler: () => void; delay: number }>()
  private next = 1

  set(handler: () => void, delayMs: number): unknown {
    const id = this.next
    this.next += 1
    this.handlers.set(id, { handler, delay: delayMs })
    return id
  }

  clear(handle: unknown): void {
    this.handlers.delete(handle as number)
  }

  run(): number {
    const entries = [...this.handlers.entries()]
    this.handlers.clear()
    for (const [, entry] of entries) entry.handler()
    return entries.length
  }
}

interface Call {
  readonly path: string
  readonly content: string
  readonly baseMtime: number | undefined
}

/** Scripted transport that records calls and resolves/rejects from a queue. */
class FakeTransport implements SaveTransport {
  readonly calls: Call[] = []
  private readonly outcomes: Array<{ mtime?: number; error?: unknown; gate?: Promise<void> }> = []

  enqueue(outcome: { mtime?: number; error?: unknown; gate?: Promise<void> }): void {
    this.outcomes.push(outcome)
  }

  async save(path: string, content: string, baseMtime: number | undefined): Promise<number> {
    this.calls.push({ path, content, baseMtime })
    const outcome = this.outcomes.shift() ?? { mtime: 100 }
    if (outcome.gate !== undefined) await outcome.gate
    if (outcome.error !== undefined) throw outcome.error
    return outcome.mtime ?? 100
  }
}

function make(initial = 'start', mtime: number | undefined = 10) {
  const timers = new FakeTimers()
  const transport = new FakeTransport()
  const states: SaveState[] = []
  const saved: number[] = []
  const controller = new SaveController({
    path: 'notes/a.md',
    initialText: initial,
    mtime,
    transport,
    timers,
    onState: (state) => { states.push(state) },
    onSaved: (next) => { saved.push(next) },
  })
  return { controller, timers, transport, states, saved }
}

const tick = (): Promise<void> => new Promise(resolve => { setImmediate(resolve) })

test('autosave debounces for 800ms and writes with the base mtime', async () => {
  const { controller, timers, transport, saved } = make()
  transport.enqueue({ mtime: 20 })
  controller.change('edited')
  assert.equal(controller.dirty, true)
  assert.equal(timers.handlers.size, 1)
  assert.equal([...timers.handlers.values()][0]?.delay, AUTOSAVE_MS)
  assert.equal(transport.calls.length, 0)

  timers.run()
  await tick()
  assert.deepEqual(transport.calls, [{ path: 'notes/a.md', content: 'edited', baseMtime: 10 }])
  assert.equal(controller.dirty, false)
  assert.equal(controller.state.kind, 'saved')
  assert.deepEqual(saved, [20])
})

test('returning to the saved text cancels the pending write', () => {
  const { controller, timers, transport } = make()
  controller.change('edited')
  controller.change('start')
  assert.equal(timers.handlers.size, 0)
  assert.equal(controller.dirty, false)
  assert.equal(transport.calls.length, 0)
})

test('a 409 marks the editor conflicted and overwrite saves without a base mtime', async () => {
  const { controller, transport, saved } = make()
  transport.enqueue({ error: { status: 409, message: 'stale' } })
  controller.change('edited')
  const first = await controller.saveNow(false)
  assert.equal(first, false)
  assert.equal(controller.state.kind, 'conflict')
  assert.equal(controller.dirty, true)
  assert.deepEqual(saved, [])
  assert.equal(isConflictError({ status: 409 }), true)
  assert.equal(isConflictError(new Error('x')), false)

  transport.enqueue({ mtime: 30 })
  const overwritten = await controller.saveNow(true)
  assert.equal(overwritten, true)
  assert.equal(controller.state.kind, 'saved')
  assert.equal(transport.calls[1]?.baseMtime, undefined)
  assert.equal(transport.calls[1]?.content, 'edited')
  assert.deepEqual(saved, [30])
})

test('other failures surface an error state and keep the draft dirty', async () => {
  const { controller, transport } = make()
  transport.enqueue({ error: new Error('disk full') })
  controller.change('edited')
  assert.equal(await controller.saveNow(false), false)
  assert.deepEqual(controller.state, { kind: 'error', message: 'disk full' })
  assert.equal(controller.dirty, true)
  assert.equal(saveErrorMessage('text'), 'text')
})

test('edits made during a save are written by a follow-up save with the new mtime', async () => {
  const { controller, timers, transport, states } = make()
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  transport.enqueue({ mtime: 20, gate })
  transport.enqueue({ mtime: 30 })
  controller.change('first')
  const pending = controller.saveNow(false)
  await tick()
  controller.change('second')
  release()
  assert.equal(await pending, true)
  assert.equal(transport.calls.length, 1)
  assert.equal(controller.dirty, true)
  assert.equal(timers.handlers.size, 1)
  assert.equal(states.some(state => state.kind === 'saving'), true)

  timers.run()
  await tick()
  assert.equal(transport.calls.length, 2)
  assert.deepEqual(transport.calls[1], { path: 'notes/a.md', content: 'second', baseMtime: 20 })
  assert.equal(controller.dirty, false)
  assert.equal(controller.state.kind, 'saved')
})

test('saveNow on a clean document does not call the transport', async () => {
  const { controller, transport, states } = make()
  assert.equal(await controller.saveNow(false), true)
  assert.equal(transport.calls.length, 0)
  assert.equal(states[states.length - 1]?.kind, 'idle')
})

test('leaving flushes a dirty document and blocks on conflict', async () => {
  const { controller, transport } = make()
  controller.change('edited')
  transport.enqueue({ error: { status: 409 } })
  assert.equal(await controller.flushOnLeave(), false)
  assert.equal(controller.state.kind, 'conflict')

  transport.enqueue({ mtime: 40 })
  assert.equal(await controller.flushOnLeave(), true)
  assert.equal(controller.dirty, false)
  assert.equal(transport.calls[1]?.content, 'edited')
})

test('dispose clears the timer and writes pending text unconditionally', async () => {
  const { controller, timers, transport } = make()
  controller.change('pending')
  controller.dispose()
  assert.equal(timers.handlers.size, 0)
  await tick()
  assert.deepEqual(transport.calls, [{ path: 'notes/a.md', content: 'pending', baseMtime: undefined }])
  assert.equal(controller.isDisposed, true)
  controller.change('ignored')
  assert.equal(controller.dirty, true)
  assert.equal(transport.calls.length, 1)
})

test('dispose without pending edits writes nothing', async () => {
  const { controller, transport } = make()
  controller.dispose()
  await tick()
  assert.equal(transport.calls.length, 0)
})

test('reload resets the baseline and next write uses the fresh mtime', async () => {
  const { controller, transport } = make()
  controller.change('draft')
  controller.reload('from disk', 55)
  assert.equal(controller.dirty, false)
  assert.equal(controller.state.kind, 'idle')
  controller.change('edited disk')
  transport.enqueue({ mtime: 60 })
  assert.equal(await controller.saveNow(false), true)
  assert.deepEqual(transport.calls[0], { path: 'notes/a.md', content: 'edited disk', baseMtime: 55 })
})

test('a conflicted document does not auto-retry on its own', async () => {
  const { controller, timers, transport } = make()
  controller.change('edited')
  transport.enqueue({ error: { status: 409 } })
  timers.run()
  await tick()
  assert.equal(controller.state.kind, 'conflict')
  assert.equal(timers.handlers.size, 0)
  assert.equal(transport.calls.length, 1)
})
