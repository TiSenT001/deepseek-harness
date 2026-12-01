import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aggregateDaily, buildSummary, buildTrendRows, diff, seconds } from '../../src/ui/checkup/format.ts'

test('seconds 格式化毫秒', () => {
  assert.equal(seconds(8900), '8.9s')
  assert.equal(seconds(undefined), '—')
})

test('diff 只对真实变化给出带符号的差值', () => {
  assert.equal(diff(1, 3), '（+2）')
  assert.equal(diff(3, 1), '（-2）')
  assert.equal(diff(2, 2), '')
  assert.equal(diff(null, 2), '')
})

test('aggregateDaily 每天取最后一次并按时间升序', () => {
  const daily = aggregateDaily([
    { at: '2026-12-01 08:00:00', total_tables: 10, orphan: 0, empty: 1, bloated: 2 },
    { at: '2026-12-01 20:00:00', total_tables: 11, orphan: 0, empty: 2, bloated: 2 },
    { at: '2026-12-02 09:00:00', total_tables: 12, orphan: 1, empty: 2, bloated: 3 },
  ])
  assert.deepEqual(daily.map((item) => item.at), ['2026-12-01 20:00:00', '2026-12-02 09:00:00'])
  assert.equal(daily[0]?.total_tables, 11)
})

test('buildTrendRows 用日序列与当前报告值', () => {
  const rows = buildTrendRows(
    [
      { at: '2026-12-01 20:00:00', total_tables: 11, orphan: 0, empty: 2, bloated: 2 },
      { at: '2026-12-02 09:00:00', total_tables: 12, orphan: 0, empty: 3, bloated: 2 },
    ],
    {
      empty_unknown: ['a'],
      orphan_tables: [],
      bloated_tables: [['t', 100000]],
      known_event_driven: 3,
      total_tables: 13,
    },
  )
  assert.equal(rows[0]?.label, '总表')
  assert.deepEqual(rows[0]?.values, [11, 12])
  assert.equal(rows[0]?.current, 13)
  assert.equal(rows[1]?.current, 1)
  assert.equal(rows[2]?.current, 1)
})

test('buildSummary 含总量、耗时与较上次对比', () => {
  const summary = buildSummary({
    ok: true,
    report: {
      empty_unknown: ['empty_table'],
      orphan_tables: ['orphan_table'],
      bloated_tables: [['big_table', 120000]],
      known_event_driven: 2,
      total_tables: 178,
    },
    elapsed_ms: 1000,
    at: '2026-12-02 09:00:00',
    previous: { at: '2026-12-01 20:00:00', total_tables: 177, orphan: 0, empty: 1, bloated: 1 },
  })
  assert.match(summary, /总表：178/)
  assert.match(summary, /孤儿表：1/)
  assert.match(summary, /待核实空表：1（empty_table）/)
  assert.match(summary, /耗时：1\.0s/)
  assert.match(summary, /较上次（2026-12-01 20:00:00）/)
})
