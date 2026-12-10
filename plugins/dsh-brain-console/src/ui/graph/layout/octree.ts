/**
 * 三维 Barnes-Hut 八叉树斥力与网格碰撞，语义对齐 d3-force 的 manyBody / collide。
 *
 * 两点都在 `vx` / `vy` / `vz` 上累加速度，不直接改坐标：碰撞在预测位置
 * （x + vx）上评估，避免与连线力互相抢坐标造成图整体塌缩。
 */
import { COLLIDE_STRENGTH, DISTANCE_MIN, THETA } from './forces.ts'

/** 斥力/碰撞能作用的三维点。 */
export interface VelocityNode {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

/** 张开角的平方。 */
const THETA2 = THETA * THETA
/** 最近距离的平方。 */
const DISTANCE_MIN2 = DISTANCE_MIN * DISTANCE_MIN
/** 八叉树最大深度：重合点必须能在有限层停下。 */
const MAX_DEPTH = 28

/** 确定性微扰，取代随机 jiggle；保证返回值非零，避免除零。 */
function jiggle(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  const fraction = value - Math.floor(value) - 0.5
  return fraction === 0 ? 1e-7 : fraction * 1e-6
}

interface Octant {
  x0: number
  y0: number
  z0: number
  x1: number
  y1: number
  z1: number
  /** 叶子里的点下标；分裂后为空。 */
  indices: number[]
  children: Octant[] | null
  /** 子树电荷总量与质心。 */
  value: number
  cx: number
  cy: number
  cz: number
}

function makeOctant(x0: number, y0: number, z0: number, side: number): Octant {
  return {
    x0,
    y0,
    z0,
    x1: x0 + side,
    y1: y0 + side,
    z1: z0 + side,
    indices: [],
    children: null,
    value: 0,
    cx: 0,
    cy: 0,
    cz: 0,
  }
}

/** 每个 tick 重建一次的空间索引。 */
class Octree {
  private readonly root: Octant
  private readonly nodes: readonly VelocityNode[]

  constructor(nodes: readonly VelocityNode[]) {
    this.nodes = nodes
    let minX = Infinity
    let minY = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    let maxZ = -Infinity
    for (const node of nodes) {
      minX = Math.min(minX, node.x)
      minY = Math.min(minY, node.y)
      minZ = Math.min(minZ, node.z)
      maxX = Math.max(maxX, node.x)
      maxY = Math.max(maxY, node.y)
      maxZ = Math.max(maxZ, node.z)
    }
    if (!Number.isFinite(minX)) {
      minX = 0
      minY = 0
      minZ = 0
      maxX = 1
      maxY = 1
      maxZ = 1
    }
    // 立方体边长取 2 的幂，让分裂边界稳定，重合点落在固定卦限。
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1)
    const side = 2 ** Math.ceil(Math.log2(span))
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    const cz = (minZ + maxZ) / 2
    this.root = makeOctant(cx - side / 2, cy - side / 2, cz - side / 2, side)
    for (let index = 0; index < nodes.length; index += 1) this.insert(this.root, index, 0)
  }

  private insert(octant: Octant, index: number, depth: number): void {
    if (octant.children === null && (octant.indices.length === 0 || depth >= MAX_DEPTH)) {
      octant.indices.push(index)
      return
    }
    if (octant.children === null) {
      const side = (octant.x1 - octant.x0) / 2
      const mx = octant.x0 + side
      const my = octant.y0 + side
      const mz = octant.z0 + side
      octant.children = [
        makeOctant(octant.x0, octant.y0, octant.z0, side),
        makeOctant(mx, octant.y0, octant.z0, side),
        makeOctant(octant.x0, my, octant.z0, side),
        makeOctant(mx, my, octant.z0, side),
        makeOctant(octant.x0, octant.y0, mz, side),
        makeOctant(mx, octant.y0, mz, side),
        makeOctant(octant.x0, my, mz, side),
        makeOctant(mx, my, mz, side),
      ]
      const pending = octant.indices
      octant.indices = []
      for (const existing of pending) this.insert(octant, existing, depth)
    }
    const node = this.nodes[index]!
    const mx = (octant.x0 + octant.x1) / 2
    const my = (octant.y0 + octant.y1) / 2
    const mz = (octant.z0 + octant.z1) / 2
    const indexOfChild = (node.x >= mx ? 1 : 0) + (node.y >= my ? 2 : 0) + (node.z >= mz ? 4 : 0)
    this.insert(octant.children[indexOfChild]!, index, depth + 1)
  }

  /** 后序遍历：父节点看到的子树电荷已经算好。 */
  visitAfter(callback: (octant: Octant) => void): void {
    const walk = (octant: Octant): void => {
      if (octant.children !== null) for (const child of octant.children) walk(child)
      callback(octant)
    }
    walk(this.root)
  }

  /** 前序遍历：回到 true 表示整棵子树已被聚合成一个电荷。 */
  visit(callback: (octant: Octant) => boolean): void {
    const walk = (octant: Octant): void => {
      if (callback(octant)) return
      if (octant.children !== null) for (const child of octant.children) walk(child)
    }
    walk(this.root)
  }
}

/**
 * 用 Barnes-Hut 近似计算三维斥力并写进速度。
 * @param nodes - 参与斥力的点
 * @param alpha - 当前能量
 * @param strength - 每点电荷（负值表示排斥）
 */
export function repelForce(nodes: VelocityNode[], alpha: number, strength: number): void {
  if (nodes.length === 0) return
  const tree = new Octree(nodes)
  tree.visitAfter((octant) => {
    let value = octant.indices.length * strength
    let weightX = 0
    let weightY = 0
    let weightZ = 0
    for (const index of octant.indices) {
      const node = nodes[index]!
      weightX += node.x * strength
      weightY += node.y * strength
      weightZ += node.z * strength
    }
    if (octant.children !== null) {
      for (const child of octant.children) {
        if (child.value === 0) continue
        value += child.value
        weightX += child.cx * child.value
        weightY += child.cy * child.value
        weightZ += child.cz * child.value
      }
    }
    octant.value = value
    if (value !== 0) {
      octant.cx = weightX / value
      octant.cy = weightY / value
      octant.cz = weightZ / value
    }
  })
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]!
    tree.visit((octant) => {
      if (octant.value === 0) return true
      let x = octant.cx - node.x
      let y = octant.cy - node.y
      let z = octant.cz - node.z
      const width = octant.x1 - octant.x0
      let distance2 = x * x + y * y + z * z
      if (octant.children !== null) {
        if (width * width * THETA2 < distance2) {
          if (x === 0) {
            x = jiggle(index)
            distance2 += x * x
          }
          if (y === 0) {
            y = jiggle(index + 0.5)
            distance2 += y * y
          }
          if (z === 0) {
            z = jiggle(index + 0.25)
            distance2 += z * z
          }
          if (distance2 < DISTANCE_MIN2) distance2 = Math.sqrt(DISTANCE_MIN2 * distance2)
          node.vx += (x * octant.value * alpha) / distance2
          node.vy += (y * octant.value * alpha) / distance2
          node.vz += (z * octant.value * alpha) / distance2
          return true
        }
        return false
      }
      for (const other of octant.indices) {
        if (other === index) continue
        const point = nodes[other]!
        x = point.x - node.x
        y = point.y - node.y
        z = point.z - node.z
        if (x === 0) x = jiggle(index)
        if (y === 0) y = jiggle(other)
        if (z === 0) z = jiggle(index + other)
        distance2 = x * x + y * y + z * z
        if (distance2 < DISTANCE_MIN2) distance2 = Math.sqrt(DISTANCE_MIN2 * distance2)
        node.vx += (x * strength * alpha) / distance2
        node.vy += (y * strength * alpha) / distance2
        node.vz += (z * strength * alpha) / distance2
      }
      return true
    })
  }
}

/**
 * 精确成对斥力：小图省掉建树开销，也用作 Barnes-Hut 的对照实现。
 * @param nodes - 参与斥力的点
 * @param alpha - 当前能量
 * @param strength - 每点电荷（负值表示排斥）
 */
export function repelForceNaive(nodes: VelocityNode[], alpha: number, strength: number): void {
  for (let left = 0; left < nodes.length; left += 1) {
    for (let right = left + 1; right < nodes.length; right += 1) {
      const a = nodes[left]!
      const b = nodes[right]!
      let x = b.x - a.x
      let y = b.y - a.y
      let z = b.z - a.z
      if (x === 0) x = jiggle(left)
      if (y === 0) y = jiggle(right)
      if (z === 0) z = jiggle(left + right)
      let distance2 = x * x + y * y + z * z
      if (distance2 < DISTANCE_MIN2) distance2 = Math.sqrt(DISTANCE_MIN2 * distance2)
      const weight = (strength * alpha) / distance2
      a.vx += x * weight
      a.vy += y * weight
      a.vz += z * weight
      b.vx -= x * weight
      b.vy -= y * weight
      b.vz -= z * weight
    }
  }
}

/**
 * 防止节点球体穿插（d3 forceCollide 的三维版本）：在预测位置用网格找邻居，只改速度。
 * @param nodes - 参与碰撞的点
 * @param radiusOf - 下标 → 世界半径
 * @param strength - 每次消解的重叠比例
 */
export function collideForce(
  nodes: VelocityNode[],
  radiusOf: (index: number) => number,
  strength = COLLIDE_STRENGTH,
): void {
  const count = nodes.length
  if (count === 0) return

  let maxRadius = 0
  const predictedX = new Float64Array(count)
  const predictedY = new Float64Array(count)
  const predictedZ = new Float64Array(count)
  const radii = new Float64Array(count)
  for (let index = 0; index < count; index += 1) {
    const node = nodes[index]!
    predictedX[index] = node.x + node.vx
    predictedY[index] = node.y + node.vy
    predictedZ[index] = node.z + node.vz
    radii[index] = radiusOf(index)
    maxRadius = Math.max(maxRadius, radii[index]!)
  }
  if (maxRadius <= 0) return

  const cell = maxRadius * 2
  const buckets = new Map<number, number[]>()
  const cellX = new Int32Array(count)
  const cellY = new Int32Array(count)
  const cellZ = new Int32Array(count)
  // 整数哈希键：避免每 tick 生成几万个坐标字符串。
  const keyOf = (x: number, y: number, z: number): number =>
    (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0
  for (let index = 0; index < count; index += 1) {
    cellX[index] = Math.floor(predictedX[index]! / cell)
    cellY[index] = Math.floor(predictedY[index]! / cell)
    cellZ[index] = Math.floor(predictedZ[index]! / cell)
    const key = keyOf(cellX[index]!, cellY[index]!, cellZ[index]!)
    const bucket = buckets.get(key)
    if (bucket === undefined) buckets.set(key, [index])
    else bucket.push(index)
  }

  for (let index = 0; index < count; index += 1) {
    const xi = predictedX[index]!
    const yi = predictedY[index]!
    const zi = predictedZ[index]!
    const ri = radii[index]!
    const baseX = cellX[index]!
    const baseY = cellY[index]!
    const baseZ = cellZ[index]!
    const node = nodes[index]!
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        for (let offsetZ = -1; offsetZ <= 1; offsetZ += 1) {
          const bucket = buckets.get(keyOf(baseX + offsetX, baseY + offsetY, baseZ + offsetZ))
          if (bucket === undefined) continue
          for (const other of bucket) {
            if (other <= index) continue
            let x = xi - predictedX[other]!
            let y = yi - predictedY[other]!
            let z = zi - predictedZ[other]!
            if (x === 0) x = jiggle(index)
            if (y === 0) y = jiggle(other)
            if (z === 0) z = jiggle(index + other)
            const reach = ri + radii[other]!
            const distance = Math.sqrt(x * x + y * y + z * z)
            if (distance >= reach) continue
            const shift = ((reach - distance) / distance) * strength * 0.5
            node.vx += x * shift
            node.vy += y * shift
            node.vz += z * shift
            const point = nodes[other]!
            point.vx -= x * shift
            point.vy -= y * shift
            point.vz -= z * shift
          }
        }
      }
    }
  }
}
