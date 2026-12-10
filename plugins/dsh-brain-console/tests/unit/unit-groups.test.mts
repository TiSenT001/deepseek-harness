import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deriveUnitGroups } from '../../src/hooks/unitGroups.ts'
import { DEFAULT_PREFS } from '../../src/prefs.ts'
import type { Unit } from '../../src/ui/types.ts'

function unit(patch: Partial<Unit> & Pick<Unit, 'name' | 'group'>): Unit {
  return {
    desc: '',
    script: '',
    port: null,
    enabled: true,
    running: false,
    healthy: true,
    state: '已停止',
    started_at: null,
    ...patch,
  }
}

test('deriveUnitGroups 统计运行与异常数量', () => {
  const units = [
    unit({ name: 'brain_server', group: '核心服务', running: true, healthy: true, state: '运行中' }),
    unit({ name: 'mcp_server', group: '核心服务', running: true, healthy: false, state: '异常' }),
    unit({ name: 'vault_watch', group: '守护进程', running: false, state: '已停止' }),
  ]
  const derived = deriveUnitGroups(units, DEFAULT_PREFS)
  assert.equal(derived.running, 2)
  assert.equal(derived.abnormalCount, 1)
})

test('deriveUnitGroups 按偏好顺序排组，新组追加在后', () => {
  const units = [
    unit({ name: 'a', group: '核心服务' }),
    unit({ name: 'b', group: '守护进程' }),
    unit({ name: 'c', group: '插件' }),
  ]
  const prefs = { ...DEFAULT_PREFS, groupOrder: ['插件', '核心服务', '旧组'] }
  const derived = deriveUnitGroups(units, prefs)
  assert.deepEqual(derived.groups, ['插件', '核心服务', '守护进程'])
})

test('deriveUnitGroups 反查依赖者', () => {
  const units = [
    unit({ name: 'brain_server', group: '核心服务', depends: [] }),
    unit({ name: 'mcp_server', group: '核心服务', depends: ['brain_server'] }),
    unit({ name: 'embed_server', group: '核心服务', depends: ['brain_server'] }),
  ]
  const derived = deriveUnitGroups(units, DEFAULT_PREFS)
  assert.deepEqual(derived.dependentsByUnit.brain_server, ['mcp_server', 'embed_server'])
  assert.equal(derived.dependentsByUnit.mcp_server, undefined)
})
