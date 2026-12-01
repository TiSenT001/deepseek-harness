import assert from 'node:assert/strict'
import { test } from 'node:test'
import { typeBucket, typeLabel } from '../../src/ui/graph/theme.ts'

test('typeLabel 映射已知类型，未知类型原样返回', () => {
  assert.equal(typeLabel('concept'), '概念')
  assert.equal(typeLabel('note'), '笔记')
  assert.equal(typeLabel('code'), '代码')
  assert.equal(typeLabel('induced'), 'induced')
})

test('typeBucket 把未知类型折进 other', () => {
  assert.equal(typeBucket('concept'), 'concept')
  assert.equal(typeBucket('note'), 'note')
  assert.equal(typeBucket('code'), 'code')
  assert.equal(typeBucket('induced'), 'other')
  assert.equal(typeBucket(''), 'other')
})
