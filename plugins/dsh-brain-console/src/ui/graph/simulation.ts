/**
 * 轻量力导向布局：参数对齐仓库内 Obsidian 图（charge −1000、linkDistance 250、
 * centerStrength 0.1、alphaDecay = 1−0.001^(1/300)、velocityDecay 0.6）。
 * 800 节点内单 tick 控制在几毫秒，主线程分帧跑即可。
 */
import type { GraphEdge, GraphNode } from './api.ts'

/** 布局节点（世界坐标）。 */
export interface LayoutNode {
  id: string
  type: string
  x: number
  y: number
  vx: number
  vy: number
  degree: number
}

/** 布局边（节点下标）。 */
export interface LayoutLink {
  source: number
  target: number
  weight: number
}

const CHARGE = -900
const LINK_DISTANCE = 220
const CENTER_STRENGTH = 0.01
const VELOCITY_DECAY = 0.6
const ALPHA_DECAY = 1 - Math.pow(0.001, 1 / 300)
const MIN_DISTANCE_SQ = 900

/** 初始种子：度数最高的节点居中，其余按黄金角螺旋铺开。 */
function seedPosition(index: number, degree: number, maxDegree: number): { x: number; y: number } {
  if (degree === maxDegree && index === 0) return { x: 0, y: 0 }
  const radius = 45 * Math.sqrt(index + 1)
  const angle = index * 2.399963229728653
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

/** 力导向布局实例。 */
export class ForceLayout {
  readonly nodes: LayoutNode[]
  readonly links: LayoutLink[]
  alpha = 1

  /**
   * 构建布局。
   * @param graphNodes - 节点
   * @param graphEdges - 边
   * @param previous - 已存在节点的坐标（展开时保持稳定）
   */
  constructor(
    graphNodes: GraphNode[],
    graphEdges: GraphEdge[],
    previous: Map<string, { x: number; y: number }> = new Map(),
  ) {
    const maxDegree = Math.max(1, ...graphNodes.map((node) => node.degree))
    const index = new Map<string, number>()
    this.nodes = graphNodes.map((node, position) => {
      index.set(node.id, position)
      const known = previous.get(node.id)
      const seed = seedPosition(position, node.degree, maxDegree)
      return {
        id: node.id,
        type: node.type,
        x: known?.x ?? seed.x,
        y: known?.y ?? seed.y,
        vx: 0,
        vy: 0,
        degree: node.degree,
      }
    })
    this.links = []
    for (const edge of graphEdges) {
      const source = index.get(edge.source)
      const target = index.get(edge.target)
      if (source === undefined || target === undefined || source === target) continue
      this.links.push({ source, target, weight: edge.weight })
    }
  }

  /** 推进一步。 */
  tick(): void {
    const { nodes, links } = this
    const n = nodes.length
    const alpha = this.alpha
    for (let i = 0; i < n; i += 1) {
      const a = nodes[i]
      if (a === undefined) continue
      for (let j = i + 1; j < n; j += 1) {
        const b = nodes[j]
        if (b === undefined) continue
        let dx = a.x - b.x
        let dy = a.y - b.y
        if (dx === 0 && dy === 0) {
          dx = ((i * 13 + j * 7) % 17 - 8) * 0.01
          dy = ((i * 11 + j * 5) % 19 - 9) * 0.01
        }
        const distanceSq = Math.max(dx * dx + dy * dy, MIN_DISTANCE_SQ)
        const strength = (CHARGE * alpha) / distanceSq
        a.vx += dx * strength
        a.vy += dy * strength
        b.vx -= dx * strength
        b.vy -= dy * strength
      }
    }
    for (const link of links) {
      const a = nodes[link.source]
      const b = nodes[link.target]
      if (a === undefined || b === undefined) continue
      let dx = b.x - a.x
      let dy = b.y - a.y
      let distance = Math.sqrt(dx * dx + dy * dy)
      if (distance < 1) {
        dx = 0.01
        dy = 0.01
        distance = Math.SQRT2 * 0.01
      }
      const strength = (0.15 * alpha) / Math.min(a.degree, b.degree, 6)
      const force = ((distance - LINK_DISTANCE) / distance) * strength
      a.vx += dx * force
      a.vy += dy * force
      b.vx -= dx * force
      b.vy -= dy * force
    }
    for (const node of nodes) {
      node.vx += -node.x * CENTER_STRENGTH * alpha
      node.vy += -node.y * CENTER_STRENGTH * alpha
      node.vx = Math.max(-30, Math.min(30, node.vx * VELOCITY_DECAY))
      node.vy = Math.max(-30, Math.min(30, node.vy * VELOCITY_DECAY))
      node.x = Math.max(-5000, Math.min(5000, node.x + node.vx))
      node.y = Math.max(-5000, Math.min(5000, node.y + node.vy))
    }
    // 碰撞：按节点半径推开，防止整团塌缩成一个点
    for (let i = 0; i < n; i += 1) {
      const a = nodes[i]
      if (a === undefined) continue
      const radiusA = Math.max(24, Math.min(3 * Math.sqrt(a.degree + 1), 30) * 1.5)
      for (let j = i + 1; j < n; j += 1) {
        const b = nodes[j]
        if (b === undefined) continue
        const radiusB = Math.max(24, Math.min(3 * Math.sqrt(b.degree + 1), 30) * 1.5)
        const minDistance = radiusA + radiusB
        let dx = b.x - a.x
        let dy = b.y - a.y
        let distance = Math.sqrt(dx * dx + dy * dy)
        if (distance >= minDistance) continue
        if (distance < 0.01) {
          dx = 0.01
          dy = 0.01
          distance = Math.SQRT2 * 0.01
        }
        const push = (minDistance - distance) / distance
        a.x -= dx * push * 0.5
        a.y -= dy * push * 0.5
        b.x += dx * push * 0.5
        b.y += dy * push * 0.5
      }
    }
    this.alpha *= 1 - ALPHA_DECAY
  }

  /** 当前是否还需要继续迭代。 */
  isCooling(): boolean {
    return this.alpha > 0.01
  }

  /** 导出坐标（供展开时复用）。 */
  positions(): Map<string, { x: number; y: number }> {
    return new Map(this.nodes.map((node) => [node.id, { x: node.x, y: node.y }]))
  }
}
