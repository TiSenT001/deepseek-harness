/** 三维布局内核与标签排版的纯函数测试。 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  axisValuesOf,
  clampForces, DEFAULT_FORCES, edgeForceFactors, edgeRelationDistance,
  edgeTierDistance, edgeTierStrength, edgeWeightDistance, edgeWeightStrength,
  FORCE_RANGES, type AxisField,
} from '../../src/ui/graph/layout/forces.ts'
import { collideForce, repelForce } from '../../src/ui/graph/layout/octree.ts'
import { seedNodes } from '../../src/ui/graph/layout/seed.ts'
import { Simulation } from '../../src/ui/graph/layout/simulation.ts'
import { labelAlpha, layoutLabels } from '../../src/ui/graph/render/labels.ts'
import type { GraphEdge, GraphNode } from '../../src/ui/graph/api.ts'

const makeNode = (id: string, degree = 1): GraphNode => ({ id, type: 'concept', label: id, degree })
const makeEdge = (source: string, target: string, weight = 0.5): GraphEdge => ({ source, target, weight })

const diamond = (): { nodes: GraphNode[]; edges: GraphEdge[] } => ({
  nodes: [makeNode('a'), makeNode('b'), makeNode('c'), makeNode('d')],
  edges: [
    makeEdge('a', 'b'),
    makeEdge('b', 'c'),
    makeEdge('c', 'd'),
    makeEdge('d', 'a'),
    makeEdge('a', 'c'),
  ],
})

test('仿真把相连节点在三维里铺开且不产生 NaN', () => {
  const { nodes, edges } = diamond()
  const simulation = new Simulation(nodes, edges, DEFAULT_FORCES)
  simulation.warmup(60)
  for (const node of simulation.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y) && Number.isFinite(node.z), `${node.id} 坐标非法`)
  }
  const [first, second] = simulation.nodes
  assert.ok(first !== undefined && second !== undefined)
  assert.ok(Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z) > 20)
})

test('按时间推进后能量衰减到休眠', () => {
  const { nodes, edges } = diamond()
  const simulation = new Simulation(nodes, edges, DEFAULT_FORCES)
  let now = 0
  let frames = 0
  while (simulation.cooling && frames < 2000) {
    now += 200
    simulation.advance(now)
    frames += 1
  }
  assert.equal(simulation.cooling, false)
  assert.ok(frames < 600)
})

test('钉住的节点锁住三维坐标，松手后交还受力', () => {
  const { nodes, edges } = diamond()
  const simulation = new Simulation(nodes, edges, DEFAULT_FORCES)
  const node = simulation.nodes[0]
  assert.ok(node !== undefined)
  simulation.pin(node.id, 120, -40, 35)
  simulation.step()
  assert.deepEqual([node.x, node.y, node.z], [120, -40, 35])
  simulation.movePin(node.id, 10, 10, 10)
  simulation.step()
  assert.deepEqual([node.x, node.y, node.z], [10, 10, 10])
  simulation.unpin(node.id)
  simulation.step()
  assert.equal(node.fx, null)
  assert.notDeepEqual([node.x, node.y, node.z], [10, 10, 10])
})

test('改力参数只加热，不重建节点实例', () => {
  const { nodes, edges } = diamond()
  const simulation = new Simulation(nodes, edges, DEFAULT_FORCES)
  simulation.warmup(20)
  const reference = simulation.nodes
  simulation.setForces({ ...DEFAULT_FORCES, repel: 16, linkDistance: 320 })
  assert.equal(simulation.nodes, reference)
  assert.ok(simulation.alpha >= 0.3)
})

test('种子沿用上次坐标，新节点贴着邻居落位', () => {
  const { nodes, edges } = diamond()
  const seed = new Map([
    ['a', { x: 30, y: 40, z: 12 }],
    ['b', { x: -30, y: 40, z: -12 }],
  ])
  const seeded = seedNodes(nodes, edges, () => 2, seed)
  assert.deepEqual([seeded[0]?.x, seeded[0]?.y, seeded[0]?.z], [30, 40, 12])
  assert.deepEqual([seeded[1]?.x, seeded[1]?.y, seeded[1]?.z], [-30, 40, -12])
  const fresh = seeded[2]
  assert.ok(fresh !== undefined && Number.isFinite(fresh.x) && Number.isFinite(fresh.y) && Number.isFinite(fresh.z))
})

test('碰撞只改速度且把重叠点沿三维推开', () => {
  const points = [
    { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 },
    { x: 1, y: 0, z: 0, vx: 0, vy: 0, vz: 0 },
  ]
  collideForce(points, () => 10)
  assert.ok(points[0]!.vx < 0)
  assert.ok(points[1]!.vx > 0)
  assert.deepEqual([points[0]!.x, points[1]!.x], [0, 1])
})

test('Barnes-Hut 三维斥力成对对称', () => {
  const points = [
    { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 },
    { x: 100, y: 0, z: 0, vx: 0, vy: 0, vz: 0 },
  ]
  repelForce(points, 1, -1000)
  assert.ok(points[0]!.vx < 0)
  assert.ok(points[1]!.vx > 0)
  assert.ok(Math.abs(points[0]!.vx + points[1]!.vx) < 1e-6)
})

test('标签避让时优先保留悬停节点', () => {
  const nodes = [
    { id: 'a', label: 'alpha', x: 100, y: 100, radius: 6, degree: 5 },
    { id: 'b', label: 'beta', x: 100, y: 100, radius: 6, degree: 4 },
  ]
  const boxes = layoutLabels(nodes, {
    hover: 'b',
    selected: null,
    measure: (text) => text.length * 7,
  })
  assert.equal(boxes.length, 1)
  assert.equal(boxes[0]?.id, 'b')
})

test('缩放很小时标签仍保留可读下限', () => {
  assert.ok(labelAlpha(0.05) >= 0.45)
  assert.equal(labelAlpha(4), 1)
})

test('权重越高，边越强且目标越短', () => {
  assert.ok(edgeWeightStrength(1) > edgeWeightStrength(0))
  assert.ok(edgeWeightDistance(1) < edgeWeightDistance(0))
  assert.ok(edgeWeightStrength(0) >= 0.5 && edgeWeightStrength(1) <= 1.5)
  assert.ok(Number.isFinite(edgeWeightStrength(NaN)))
  assert.ok(Number.isFinite(edgeWeightDistance(-2)))
})

test('层级：core 最紧最强，peripheral 最松最长', () => {
  assert.ok(edgeTierStrength('core') > edgeTierStrength('working'))
  assert.ok(edgeTierStrength('working') > edgeTierStrength('peripheral'))
  assert.ok(edgeTierDistance('core') < edgeTierDistance('working'))
  assert.ok(edgeTierDistance('working') < edgeTierDistance('peripheral'))
  assert.ok(Number.isFinite(edgeTierStrength(null)))
  assert.ok(Number.isFinite(edgeTierDistance(undefined)))
})

test('关系类型：因果/导向链收紧，类比放宽做桥接', () => {
  assert.ok(edgeRelationDistance('CAUSED') < edgeRelationDistance('RELATED_TO'))
  assert.ok(edgeRelationDistance('LEADS_TO') < edgeRelationDistance('RELATED_TO'))
  assert.ok(edgeRelationDistance('ANALOGOUS_TO') > edgeRelationDistance('RELATED_TO'))
  assert.equal(edgeRelationDistance(null), 1)
})

test('数据驱动乘数有界，关闭时回退到中性', () => {
  const on = edgeForceFactors(0.8, 'core', 'CAUSED')
  assert.ok(on.strengthFactor > 1)
  assert.ok(on.distanceFactor < 1)
  const factors = edgeForceFactors(0.5, 'working', 'RELATED_TO')
  assert.ok(factors.strengthFactor > 0 && factors.strengthFactor < 3)
  assert.ok(factors.distanceFactor > 0 && factors.distanceFactor < 3)
})

test('clampForces 保留 dataDriven', () => {
  assert.equal(DEFAULT_FORCES.dataDriven, true)
  assert.equal(clampForces({ ...DEFAULT_FORCES, dataDriven: false }).dataDriven, false)
  assert.equal(clampForces({ ...DEFAULT_FORCES, dataDriven: true }).dataDriven, true)
})

test('关闭数据驱动后仿真仍稳定，重新打开会升温', () => {
  const nodes = [makeNode('a', 1), makeNode('b', 1)]
  const edges: GraphEdge[] = [{ source: 'a', target: 'b', weight: 0.9, tier: 'core', type: 'CAUSED' }]
  const simulation = new Simulation(nodes, edges, { ...DEFAULT_FORCES, dataDriven: false })
  simulation.warmup(40)
  for (const node of simulation.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y) && Number.isFinite(node.z))
  }
  let guard = 0
  while (simulation.cooling && guard < 2000) {
    simulation.step()
    guard += 1
  }
  assert.equal(simulation.cooling, false)
  const alphaBefore = simulation.alpha
  simulation.setForces({ ...DEFAULT_FORCES, dataDriven: true })
  assert.ok(simulation.alpha > alphaBefore)
})

test('axisValuesOf：度数取对数压缩且归一到 [0,1]', () => {
  const nodes = [
    { degree: 0, mastery: null, type: 'concept' },
    { degree: 1, mastery: null, type: 'concept' },
    { degree: 100, mastery: null, type: 'concept' },
  ]
  const values = axisValuesOf(nodes, 'degree')
  assert.equal(values.length, 3)
  assert.equal(values[0]!, 0)
  assert.equal(values[2]!, 1)
  assert.ok(values[1]! > 0 && values[1]! < 1)
})

test('axisValuesOf：掌握度缺失落在中间，有值按 /100 夹进 [0,1]', () => {
  const nodes = [
    { degree: 1, mastery: null, type: 'concept' },
    { degree: 1, mastery: 0, type: 'concept' },
    { degree: 1, mastery: 50, type: 'concept' },
    { degree: 1, mastery: 100, type: 'concept' },
    { degree: 1, mastery: 150, type: 'concept' },
  ]
  const values = axisValuesOf(nodes, 'mastery')
  assert.equal(values[0]!, 0.5)
  assert.equal(values[1]!, 0)
  assert.equal(values[2]!, 0.5)
  assert.equal(values[3]!, 1)
  assert.equal(values[4]!, 1)
})

test('axisValuesOf：类型按字典序稳定铺到 [0,1]，同类型同带', () => {
  const nodes = [
    { degree: 1, mastery: null, type: 'concept' },
    { degree: 1, mastery: null, type: 'source' },
    { degree: 1, mastery: null, type: 'concept' },
  ]
  const values = axisValuesOf(nodes, 'type')
  assert.equal(values[0]!, 0)
  assert.equal(values[0]!, values[2]!)
  assert.equal(values[1]!, 1)
})

test('axisValuesOf：none 全 0.5，度数全 0 时也全 0.5', () => {
  const nodes = [{ degree: 0, mastery: null, type: 'a' }]
  assert.deepEqual([...axisValuesOf(nodes, 'none')], [0.5])
  assert.deepEqual([...axisValuesOf(nodes, 'degree')], [0.5])
})

test('clampForces 校验 axisField / axisStrength 越界值', () => {
  const clamped = clampForces({
    ...DEFAULT_FORCES,
    axisField: 'bogus' as AxisField,
    axisStrength: 5,
  })
  assert.equal(clamped.axisField, DEFAULT_FORCES.axisField)
  assert.equal(clamped.axisStrength, FORCE_RANGES.axisStrength.max)
  const low = clampForces({ ...DEFAULT_FORCES, axisStrength: -1 })
  assert.equal(low.axisStrength, FORCE_RANGES.axisStrength.min)
})

test('开启方向轴后，高度数节点沿 X 被拉向正方向', () => {
  const nodes = [
    ...['l1', 'l2', 'l3'].map((id) => ({ id, type: 'concept', label: id, degree: 1 })),
    ...['h1', 'h2', 'h3'].map((id) => ({ id, type: 'concept', label: id, degree: 30 })),
  ]
  const simulation = new Simulation(
    nodes,
    [],
    { ...DEFAULT_FORCES, center: 0, repel: 1, axisField: 'degree', axisStrength: 1 },
  )
  let guard = 0
  while (simulation.cooling && guard < 4000) {
    simulation.step()
    guard += 1
  }
  const byId = new Map(simulation.nodes.map((node) => [node.id, node]))
  const mean = (ids: string[]): number =>
    ids.reduce((sum, id) => sum + (byId.get(id)?.x ?? 0), 0) / ids.length
  assert.ok(
    mean(['h1', 'h2', 'h3']) - mean(['l1', 'l2', 'l3']) > 100,
    '高度数组 X 均值应明显大于低度数',
  )
})
