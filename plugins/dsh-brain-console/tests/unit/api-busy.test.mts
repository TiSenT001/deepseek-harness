import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACTION_LABEL, busyActionOf } from '../../src/api.ts'

test('busyActionOf 只解析单元自身的启停动作', () => {
  assert.equal(busyActionOf('brain_server:start', 'brain_server'), 'start')
  assert.equal(busyActionOf('brain_server:stop', 'brain_server'), 'stop')
  assert.equal(busyActionOf('brain_server:restart', 'brain_server'), 'restart')
  assert.equal(busyActionOf('brain_server:restart', 'mcp_server'), null)
  assert.equal(busyActionOf('brain_server:enabled', 'brain_server'), null)
  assert.equal(busyActionOf(null, 'brain_server'), null)
})

test('ACTION_LABEL 覆盖三种单元动作', () => {
  assert.deepEqual(ACTION_LABEL, { start: '启动', stop: '停止', restart: '重启' })
})
