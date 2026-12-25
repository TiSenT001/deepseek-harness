/**
 * Windows window-pin helper: platform gating, script generation, JSON result
 * parsing, and failure reporting around the PowerShell runner.
 * @module dsh-obsidian-vault/tests/pur-window-topmost
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  parseWindowPinOutput,
  setForegroundWindowTopmost,
  windowPinScript,
} from '../src/vault/window-topmost.ts'

test('non-Windows platforms report unsupported without spawning a helper', async () => {
  let called = false
  const result = await setForegroundWindowTopmost(true, {
    platform: 'linux',
    run: async () => {
      called = true
      return { code: 0, stdout: '', stderr: '' }
    },
  })
  assert.equal(result.ok, false)
  if (!result.ok) assert.equal(result.reason, 'unsupported')
  assert.equal(called, false)
})

test('the Windows helper embeds the desired state and expected title and reports its result', async () => {
  const title = '测试 "Pinned".PurStudio'
  let script = ''
  const result = await setForegroundWindowTopmost(true, {
    platform: 'win32',
    expectedTitle: title,
    run: async (written) => {
      script = written
      return {
        code: 0,
        stdout: '{"ok":true,"pinned":true,"title":"测试 - Google Chrome"}\n',
        stderr: '',
      }
    },
  })
  assert.deepEqual(result, { ok: true, pinned: true, title: '测试 - Google Chrome' })
  assert.ok(script.includes(Buffer.from(title, 'utf8').toString('base64')))
  assert.match(script, /\$target = \[IntPtr\]\(-1\)/)
  assert.match(windowPinScript(false, ''), /\$target = \[IntPtr\]\(-2\)/)
  assert.match(script, /SetWindowPos/)
})

test('helper failures keep their reason, and malformed output falls back to stderr', async () => {
  const mismatch = await setForegroundWindowTopmost(true, {
    platform: 'win32',
    run: async () => ({
      code: 1,
      stdout: '{"ok":false,"reason":"title-mismatch","error":"wrong foreground window"}\n',
      stderr: '',
    }),
  })
  assert.deepEqual(mismatch, { ok: false, reason: 'title-mismatch', error: 'wrong foreground window' })

  const noisy = await setForegroundWindowTopmost(false, {
    platform: 'win32',
    run: async () => ({ code: 1, stdout: '', stderr: 'Access denied' }),
  })
  assert.equal(noisy.ok, false)
  if (!noisy.ok) {
    assert.equal(noisy.reason, 'os-error')
    assert.match(noisy.error, /Access denied/)
  }

  const thrown = await setForegroundWindowTopmost(true, {
    platform: 'win32',
    run: async () => { throw new Error('spawn failed') },
  })
  assert.equal(thrown.ok, false)
  if (!thrown.ok) assert.match(thrown.error, /spawn failed/)
})

test('parseWindowPinOutput ignores unrelated lines and rejects invalid payloads', () => {
  assert.deepEqual(parseWindowPinOutput('warning\n{"ok":true,"pinned":false,"title":"A"}\n'), { ok: true, pinned: false, title: 'A' })
  assert.equal(parseWindowPinOutput('{"ok":true,"pinned":"yes"}'), undefined)
  assert.equal(parseWindowPinOutput('{"ok":false,"reason":"unknown","error":"x"}'), undefined)
  assert.equal(parseWindowPinOutput('not json'), undefined)
  assert.equal(parseWindowPinOutput('{"ok":false,"reason":"no-window","error":"none"}')?.ok, false)
})
