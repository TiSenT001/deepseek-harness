import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  masteryText, relationColor, relationDirected, relationKey, relationLabel,
  stateLabel, tierLabel, typeColor, typeLabel,
} from '../../src/ui/graph/theme.ts'

test('typeLabel 映射已知类型，未知类型原样返回', () => {
  assert.equal(typeLabel('concept'), '概念')
  assert.equal(typeLabel('note'), '笔记')
  assert.equal(typeLabel('code'), '代码')
  assert.equal(typeLabel('induced'), '归纳')
  assert.equal(typeLabel('custom'), 'custom')
  assert.equal(typeLabel(''), '未知')
})

test('typeColor 覆盖后端的全部节点类型，未知类型有回退色', () => {
  for (const type of [
    'concept', 'note', 'code', 'entity', 'event', 'thought',
    'induced', 'asset', 'identity', 'data', 'dcc', 'exp', 'run',
  ]) {
    assert.match(typeColor(type), /^#[0-9a-f]{6}$/)
  }
  assert.notEqual(typeColor('custom'), typeColor('concept'))
})

test('关系键缺失时按 RELATED_TO，显示与方向按枚举判断', () => {
  assert.equal(relationKey(null), 'RELATED_TO')
  assert.equal(relationKey('related_to'), 'RELATED_TO')
  assert.equal(relationLabel(null), '相关')
  assert.equal(relationLabel('DEPENDS_ON'), '依赖')
  assert.equal(relationColor('CAUSED'), '#f97316')
  assert.equal(relationDirected('DEPENDS_ON'), true)
  assert.equal(relationDirected('CAUSED'), true)
  assert.equal(relationDirected('ANALOGOUS_TO'), false)
  assert.equal(relationDirected(null), false)
})

test('层级、状态与掌握度有可读文本', () => {
  assert.equal(tierLabel('core'), '核心')
  assert.equal(tierLabel(null), '未分层')
  assert.equal(stateLabel('discovered'), '已发现')
  assert.equal(stateLabel('mystery'), 'mystery')
  assert.equal(stateLabel(null), '未标注')
  assert.equal(masteryText(5), '5')
  assert.equal(masteryText(null), '—')
})
