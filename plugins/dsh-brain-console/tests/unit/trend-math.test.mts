import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clampView } from '../../src/ui/trend/chartMath.ts'

test('clampView 保留合法窗口', () => {
  assert.deepEqual(clampView(2, 6, 10), { start: 2, end: 6 })
})

test('clampView 至少两个点并夹在总数内', () => {
  assert.deepEqual(clampView(0, 0, 10), { start: 0, end: 1 })
  assert.deepEqual(clampView(20, 30, 10), { start: 0, end: 9 })
  assert.deepEqual(clampView(-5, 80, 10), { start: 0, end: 9 })
})

test('clampView 在空数据下不产生负索引', () => {
  assert.deepEqual(clampView(0, 0, 0), { start: 0, end: 1 })
  assert.deepEqual(clampView(3, 5, 1), { start: 0, end: 1 })
})
