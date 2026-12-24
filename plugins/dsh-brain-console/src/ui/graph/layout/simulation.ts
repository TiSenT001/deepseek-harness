/**
 * 三维力导向仿真：一个图一条持续会话，力参数和拖拽只加热不重建。
 *
 * 能量从 1 衰减到 {@link ALPHA_MIN} 后休眠；改力、拖拽会重新注入能量。
 * 坐标由仿真原地维护，渲染层只读，不参与 React 状态。
 */
import type { GraphEdge, GraphNode } from '../api.ts'
import {
  ALPHA_DECAY, ALPHA_MIN, REHEAT_ALPHA, VELOCITY_DECAY,
  AXIS_BLEND, AXIS_SPAN_MULTIPLIER,
  axisValuesOf,
  chargeOf, edgeForceFactors, linkBiasOf, linkStrengthOf, sliderForce, speedCapOf, tickIntervalMs,
  type GraphForces,
} from './forces.ts'
import { collideForce, repelForce, repelForceNaive } from './octree.ts'
import { seedNodes, type LayoutSeed } from './seed.ts'

/** 仿真节点：坐标与速度由 tick 原地改写。 */
export interface SimNode {
  id: string
  label: string
  type: string
  degree: number
  /** 后端掌握度；仅部分类型有值。 */
  mastery: number | null
  /** 后端状态；仅部分类型有值。 */
  state: string | null
  /** 世界单位半径，渲染与命中都用它。 */
  radius: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** 拖拽钉住的位置；非空时忽略力。 */
  fx: number | null
  fy: number | null
  fz: number | null
}

interface Link {
  source: SimNode
  target: SimNode
  /** 端点分摊比例。 */
  bias: number
  /** 滑块前的 d3 强度。 */
  baseStrength: number
  strength: number
  distance: number
  /** 数据驱动需要的边原始字段；力开关切换时重算，不用每次 tick 查表。 */
  readonly weight: number
  readonly tier: string | null | undefined
  readonly relationType: string | null | undefined
}

/** 超过这个节点数改用 Barnes-Hut。 */
const QUADTREE_THRESHOLD = 300

export class Simulation {
  /** 实时节点；tick 原地改写。 */
  readonly nodes: SimNode[]
  /** 当前能量。 */
  alpha = 1

  private readonly links: Link[]
  private readonly byId: Map<string, SimNode>
  private readonly radiusOf: (index: number) => number
  private readonly interval: number
  /** 大图的能量衰减更快：全量图约 70 tick 就停止，避免长时间占满主线程。 */
  private readonly alphaDecay: number
  private forces: GraphForces
  private alphaTarget = 0
  /** 持续动画：开启后 alphaTarget 保持一个小值，布局不冷却。 */
  private readonly persistent: boolean
  /** 大图在 tick 之间插值显示位置，避免 8–12fps 的步进感。 */
  private readonly smoothMotion: boolean
  private readonly smoothFrom: Float32Array | null
  private readonly smoothTo: Float32Array | null
  /** 收敛后仍保留轻微呼吸动画，让画面持续更新。 */
  private readonly ambient: boolean
  /** 每个节点的软模块中心（xyz 连续存储）；null 表示纯力导向。 */
  private readonly attractors: Float64Array | null
  /** 每个节点的目标壳层半径：hub 在内、叶子在外。 */
  private readonly radialTargets: Float64Array
  /** 外层叶子的软边界。 */
  private readonly outerRadius: number
  private centerStrength = 0
  private chargeStrength = 0
  /** 轴投影强度 0…1：0 等于纯力导向，1 表示 X 完全由字段决定。 */
  private axisAmount = 0
  /** 轴投影总跨度（世界单位）。 */
  private axisSpan = 0
  /** 各节点归一化轴坐标 [0,1]，与 nodes 等长。 */
  private axisTargets = new Float64Array(0)
  private lastTick = 0

  /**
   * @param nodes - 参与布局的节点
   * @param edges - 参与布局的边
   * @param forces - 力参数
   * @param seed - 上一次布局坐标
   */
  constructor(
    nodes: readonly GraphNode[],
    edges: readonly GraphEdge[],
    forces: GraphForces,
    seed?: LayoutSeed,
    attractors?: ReadonlyMap<string, { x: number; y: number; z: number }>,
    persistent = false,
    ambient = false,
  ) {
    this.persistent = persistent
    this.ambient = ambient
    this.alphaTarget = persistent ? 0.02 : 0
    this.forces = forces
    const degree = new Map<string, number>()
    for (const edge of edges) {
      degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
    }
    const radialTargets = new Float64Array(nodes.length)
    let outerRadius = 3000
    if (attractors === undefined) {
      const ranked = [...nodes].sort((left, right) => (left.degree ?? 0) - (right.degree ?? 0))
      const rankOf = new Map<string, number>()
      ranked.forEach((node, index) => {
        rankOf.set(node.id, ranked.length <= 1 ? 1 : index / (ranked.length - 1))
      })
      nodes.forEach((node, index) => {
        const rank = rankOf.get(node.id) ?? 0
        radialTargets[index] = 220 + Math.pow(1 - rank, 1.5) * 1700
      })
      outerRadius = 1920
    }
    this.radialTargets = radialTargets
    this.outerRadius = outerRadius
    this.nodes = seedNodes(
      nodes,
      edges,
      (node) => degree.get(node.id) ?? node.degree ?? 0,
      seed,
      attractors,
      attractors === undefined ? this.radialTargets : undefined,
    )
    this.byId = new Map(this.nodes.map((node) => [node.id, node]))
    this.radiusOf = (index) => this.nodes[index]?.radius ?? 0
    this.smoothMotion = this.nodes.length > 2000
    this.smoothFrom = this.smoothMotion ? new Float32Array(this.nodes.length * 3) : null
    this.smoothTo = this.smoothMotion ? new Float32Array(this.nodes.length * 3) : null
    const baseInterval = tickIntervalMs(this.nodes.length)
    // 持续动画不需要 8fps 的完整力计算：大图降到 2–4fps，避免占满主线程。
    this.interval = persistent
      ? Math.max(baseInterval, this.nodes.length > 8000 ? 1000 : this.nodes.length > 3000 ? 500 : baseInterval)
      : baseInterval
    if (attractors === undefined) {
      this.attractors = null
    } else {
      const values = new Float64Array(this.nodes.length * 3)
      for (let index = 0; index < this.nodes.length; index += 1) {
        const center = attractors.get(this.nodes[index]!.id)
        if (center === undefined) continue
        values[index * 3] = center.x
        values[index * 3 + 1] = center.y
        values[index * 3 + 2] = center.z
      }
      this.attractors = values
    }
    this.alphaDecay = this.nodes.length > 5000
      ? 1 - Math.pow(0.001, 1 / 40)
      : this.nodes.length > 2000
        ? 1 - Math.pow(0.001, 1 / 120)
        : ALPHA_DECAY
    this.links = []
    // 全量图的边只取权重最高的一批参与受力：渲染仍保留全部边，
    // 但 2.4 万条边逐 tick 算弹簧会把主线程拖死。
    // 全量图边多，力计算取权重最高的一批；渲染仍保留全部边。
    const forceEdges = edges.length > (persistent ? 3000 : 12000)
      ? [...edges].sort((left, right) => right.weight - left.weight).slice(0, persistent ? 3000 : 8000)
      : edges
    for (const edge of forceEdges) {
      const source = this.byId.get(edge.source)
      const target = this.byId.get(edge.target)
      if (source === undefined || target === undefined || source === target) continue
      this.links.push({
        source,
        target,
        bias: linkBiasOf(source.degree, target.degree),
        baseStrength: linkStrengthOf(source.degree, target.degree),
        strength: 0,
        distance: forces.linkDistance,
        weight: edge.weight,
        tier: edge.tier,
        relationType: edge.type,
      })
    }
    this.applyForces()
  }

  /** 能量未衰减到阈值时为 true（还需要继续 tick）。 */
  get cooling(): boolean {
    return this.alpha >= ALPHA_MIN
  }

  /** 按节流间隔推进一步；返回是否仍在冷却，以及本帧是否真的前进。 */
  advance(now: number): { cooling: boolean; ticked: boolean } {
    if (!this.cooling) {
      if (!this.ambient) return { cooling: false, ticked: false }
      return { cooling: true, ticked: true }
    }
    if (now - this.lastTick < this.interval) {
      this.smooth(now)
      return { cooling: true, ticked: false }
    }
    if (!this.smoothMotion) {
      this.lastTick = now
      this.step()
      return { cooling: this.cooling, ticked: true }
    }
    const from = this.smoothFrom!
    const to = this.smoothTo!
    for (let index = 0; index < this.nodes.length; index += 1) {
      const node = this.nodes[index]!
      from[index * 3] = node.x
      from[index * 3 + 1] = node.y
      from[index * 3 + 2] = node.z
    }
    this.lastTick = now
    this.step()
    if (!this.cooling) {
      if (this.ambient) return { cooling: true, ticked: true }
      return { cooling: false, ticked: true }
    }
    for (let index = 0; index < this.nodes.length; index += 1) {
      const node = this.nodes[index]!
      to[index * 3] = node.x
      to[index * 3 + 1] = node.y
      to[index * 3 + 2] = node.z
      node.x = from[index * 3]!
      node.y = from[index * 3 + 1]!
      node.z = from[index * 3 + 2]!
    }
    // 下一帧再把显示位置往目标插值。
    this.smooth(now)
    return { cooling: true, ticked: true }
  }

  /** 在 tick 之间把显示位置从 from 插值到 to；钉住的节点直接贴指针。 */
  private smooth(now: number): void {
    if (!this.smoothMotion) return
    const from = this.smoothFrom!
    const to = this.smoothTo!
    if (to[0] === 0 && to[1] === 0 && to[2] === 0 && this.lastTick === 0) return
    const t = Math.min(1, Math.max(0, (now - this.lastTick) / this.interval))
    for (let index = 0; index < this.nodes.length; index += 1) {
      const node = this.nodes[index]!
      const base = index * 3
      if (node.fx !== null && node.fx !== undefined) {
        node.x = node.fx
        node.y = node.fy ?? node.y
        node.z = node.fz ?? node.z
        continue
      }
      node.x = from[base]! + (to[base]! - from[base]!) * t
      node.y = from[base + 1]! + (to[base + 1]! - from[base + 1]!) * t
      node.z = from[base + 2]! + (to[base + 2]! - from[base + 2]!) * t
    }
  }

  /** 同步跑若干步，首屏先铺开再画，避免从种子球闪一下。 */
  warmup(ticks: number): void {
    for (let index = 0; index < ticks && this.cooling; index += 1) this.step()
  }

  /** 推进一步：先累加速度，再按预测位置消解碰撞，最后积分。 */
  step(): void {
    this.alpha += (this.alphaTarget - this.alpha) * this.alphaDecay
    const alpha = this.alpha
    const nodes = this.nodes

    if (this.attractors !== null) {
      // 软模块引力：很弱，只维持大块结构，不阻止跨模块边把图连成一体。
      const pull = 0.012 * alpha
      for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index]!
        const base = index * 3
        node.vx += (this.attractors[base]! - node.x) * pull
        node.vy += (this.attractors[base + 1]! - node.y) * pull
        node.vz += (this.attractors[base + 2]! - node.z) * pull
      }
    }

    // 核心-外围分层：仅在没有星系中心时启用。
    if (this.attractors === null) {
      const radialPull = 0.045 * alpha
      for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index]!
        const radius = Math.hypot(node.x, node.y, node.z)
        if (radius < 1) continue
        const delta = (this.radialTargets[index]! - radius) * radialPull
        node.vx += (node.x / radius) * delta
        node.vy += (node.y / radius) * delta
        node.vz += (node.z / radius) * delta
      }
    }

    if (this.centerStrength !== 0) {
      for (const node of nodes) {
        node.vx -= node.x * this.centerStrength * alpha
        node.vy -= node.y * this.centerStrength * alpha
        node.vz -= node.z * this.centerStrength * alpha
      }
    }

    for (const link of this.links) {
      const source = link.source
      const target = link.target
      const x = target.x + target.vx - source.x - source.vx
      const y = target.y + target.vy - source.y - source.vy
      const z = target.z + target.vz - source.z - source.vz
      const length = Math.sqrt(x * x + y * y + z * z)
      if (length === 0) continue
      const pull = ((length - link.distance) / length) * alpha * link.strength
      // 轴投影越强，链接在 X 方向的回拉越弱：X 逐步交给字段投影，Y/Z 仍由链接聚类。
      const fx = x * pull * (1 - this.axisAmount)
      const fy = y * pull
      const fz = z * pull
      target.vx -= fx * link.bias
      target.vy -= fy * link.bias
      target.vz -= fz * link.bias
      source.vx += fx * (1 - link.bias)
      source.vy += fy * (1 - link.bias)
      source.vz += fz * (1 - link.bias)
    }

    if (this.chargeStrength !== 0) {
      if (nodes.length > QUADTREE_THRESHOLD) repelForce(nodes, alpha, this.chargeStrength)
      else repelForceNaive(nodes, alpha, this.chargeStrength)
    }

    // 全量图关闭碰撞消解：1.4 万节点的网格碰撞比斥力本身还贵，视觉上球面仍分散。
    if (nodes.length <= 4000) collideForce(nodes, this.radiusOf)

    const cap = speedCapOf(this.forces.repel)
    const axisAmount = this.axisAmount
    for (const node of nodes) {
      // 轴投影越强，越削弱 X 方向的速度：让 X 逐步让位给字段投影，不影响速度上限。
      if (axisAmount > 0 && node.fx === null) node.vx *= 1 - axisAmount
      const speed = Math.sqrt(node.vx * node.vx + node.vy * node.vy + node.vz * node.vz)
      if (speed > cap) {
        const scale = cap / speed
        node.vx *= scale
        node.vy *= scale
        node.vz *= scale
      }
      if (node.fx === null) {
        node.vx *= VELOCITY_DECAY
        node.x += node.vx
      } else {
        node.x = node.fx
        node.vx = 0
      }
      if (node.fy === null) {
        node.vy *= VELOCITY_DECAY
        node.y += node.vy
      } else {
        node.y = node.fy
        node.vy = 0
      }
      if (node.fz === null) {
        node.vz *= VELOCITY_DECAY
        node.z += node.vz
      } else {
        node.z = node.fz
        node.vz = 0
      }
    }

    // 极少数无链接节点会被斥力甩到主簇外，形成悬空的“扁平长边”。
    // 以平均半径为软边界把远端节点拉回，避免边飞成一圈薄片。
    // 固定软边界：外层半径，避免拖拽把图越撑越大。
    if (nodes.length > 0) {
      const limit = this.outerRadius * 1.25
      for (const node of nodes) {
        const radius = Math.hypot(node.x, node.y, node.z)
        if (radius <= limit) continue
        const scale = limit / radius
        node.x *= scale
        node.y *= scale
        node.z *= scale
        node.vx *= 0.2
        node.vy *= 0.2
        node.vz *= 0.2
      }
    }

    // 轴投影：把 X 朝字段目标插值，强度由 axisAmount 控制；拖拽钉住的节点不动。
    // 跨度取当前 Y/Z 范围，保证投影后布局仍各向同性，不会被相机压成瘦条。
    if (this.axisAmount > 0) {
      let minY = Infinity
      let maxY = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (const node of nodes) {
        if (node.y < minY) minY = node.y
        if (node.y > maxY) maxY = node.y
        if (node.z < minZ) minZ = node.z
        if (node.z > maxZ) maxZ = node.z
      }
      const span = Math.max(maxY - minY, maxZ - minZ, this.axisSpan)
      const targets = this.axisTargets
      const blend = this.axisAmount * AXIS_BLEND
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]!
        if (node.fx !== null) continue
        const targetX = (targets[i]! - 0.5) * span
        node.x += (targetX - node.x) * blend
      }
    }
  }

  /** 改力参数：不重建，只热更新并重新升温。 */
  setForces(forces: GraphForces): void {
    this.forces = forces
    this.applyForces()
    this.alpha = Math.max(this.alpha, REHEAT_ALPHA)
    this.lastTick = 0
  }

  /**
   * 钉住节点并保持高温，供拖拽使用。
   * @param id - 节点 id
   * @param x - 钉住的世界坐标 X
   * @param y - 钉住的世界坐标 Y
   * @param z - 钉住的世界坐标 Z
   */
  pin(id: string, x: number, y: number, z: number): void {
    const node = this.byId.get(id)
    if (node === undefined) return
    node.fx = x
    node.fy = y
    node.fz = z
    this.alpha = Math.max(this.alpha, REHEAT_ALPHA)
    this.alphaTarget = REHEAT_ALPHA
  }

  /** 跟随指针移动钉住的节点。 */
  movePin(id: string, x: number, y: number, z: number): void {
    const node = this.byId.get(id)
    if (node === undefined) return
    node.fx = x
    node.fy = y
    node.fz = z
  }

  /** 松手：交还受力，能量自然冷却。 */
  unpin(id: string): void {
    const node = this.byId.get(id)
    if (node === undefined) return
    node.fx = null
    node.fy = null
    node.fz = null
    this.alphaTarget = this.persistent ? 0.02 : 0
  }

  /** 当前坐标表，供下一次重建复用。 */
  positions(): LayoutSeed {
    return new Map(this.nodes.map((node) => [node.id, { x: node.x, y: node.y, z: node.z }]))
  }

  private applyForces(): void {
    this.centerStrength = this.forces.center === 0 ? 0 : sliderForce(this.forces.center)
    this.chargeStrength = this.forces.repel === 0 ? 0 : -chargeOf(this.forces.repel)
    this.axisAmount = this.forces.axisField === 'none' ? 0 : this.forces.axisStrength
    this.axisSpan = this.forces.linkDistance * AXIS_SPAN_MULTIPLIER
    this.axisTargets = axisValuesOf(this.nodes, this.forces.axisField)
    const linkForce = this.forces.link === 0 ? 0 : sliderForce(this.forces.link)
    const dataDriven = this.forces.dataDriven !== false
    for (const link of this.links) {
      const factors = dataDriven
        ? edgeForceFactors(link.weight, link.tier, link.relationType)
        : { strengthFactor: 1, distanceFactor: 1 }
      link.strength = link.baseStrength * linkForce * factors.strengthFactor
      link.distance = this.forces.linkDistance * factors.distanceFactor
    }
  }
}
