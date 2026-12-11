/**
 * 力导向参数与换算：沿用 d3-force 语义与 Obsidian 图谱的滑块映射。
 *
 * 滑块是 0…1 的位置值，仿真收到的是换算后的力度；斥力按滑块值的立方放大，
 * 因此默认位置 10 对应 charge ≈ -1000，与参考实现一致。
 */
import { relationKey } from '../theme.ts'

/** 沿轴排列所用的节点字段；'none' 关闭轴投影。 */
export type AxisField = 'none' | 'degree' | 'mastery' | 'type'

/** 方向轴可选字段及菜单标签。 */
export const AXIS_FIELDS: readonly { key: AxisField; label: string }[] = [
  { key: 'none', label: '不排列' },
  { key: 'degree', label: '度数' },
  { key: 'mastery', label: '掌握度' },
  { key: 'type', label: '类型' },
]

/** 一组力参数（滑块位置，不是最终力度）。 */
export interface GraphForces {
  /** 向心力滑块，默认 0.1。 */
  center: number
  /** 斥力滑块 0…20，默认 10。 */
  repel: number
  /** 连线强度滑块 0…1，默认 1。 */
  link: number
  /** 连线静止长度（世界单位），默认 240。 */
  linkDistance: number
  /** 是否按权重、层级、关系类型调节单条边的长度与强度。 */
  dataDriven: boolean
  /** 沿轴排列字段，'none' 关闭。 */
  axisField: AxisField
  /** 轴投影强度 0…1。 */
  axisStrength: number
}

/** 默认力参数。 */
export const DEFAULT_FORCES: GraphForces = {
  center: 0.02,
  repel: 6,
  link: 1,
  linkDistance: 180,
  dataDriven: true,
  axisField: 'none',
  axisStrength: 0.5,
}

/** 轴投影跨度相对连线长度的倍数。 */
export const AXIS_SPAN_MULTIPLIER = 5
/** 轴强度滑块到每 tick 位置插值比例的换算。 */
export const AXIS_BLEND = 0.15

/** 能量低于此值即休眠（d3 alphaMin）。 */
export const ALPHA_MIN = 0.001
/** 每 tick 向目标能量靠近的比例：约 300 tick 冷却。 */
export const ALPHA_DECAY = 1 - Math.pow(0.001, 1 / 300)
/** 每 tick 保留的速度比例（d3 velocityDecay）。 */
export const VELOCITY_DECAY = 0.6
/** 改力或拖拽注入的能量。 */
export const REHEAT_ALPHA = 0.3
/** 斥力最近距离，避免两点重合时除零。 */
export const DISTANCE_MIN = 30
/** Barnes-Hut 张开角。 */
export const THETA = 1.2
/** 碰撞消解比例，只改速度不改坐标。 */
export const COLLIDE_STRENGTH = 0.5
/** 最大斥力下的每 tick 速度上限。 */
export const MAX_SPEED = 60

/** 力参数的可调范围，供滑块与持久化校验共用。 */
export const FORCE_RANGES = {
  center: { min: 0, max: 1, step: 0.02 },
  repel: { min: 1, max: 20, step: 0.5 },
  link: { min: 0.1, max: 2, step: 0.05 },
  linkDistance: { min: 80, max: 480, step: 10 },
  axisStrength: { min: 0, max: 1, step: 0.05 },
} as const

/** 合法的轴字段集合，供校验。 */
const AXIS_FIELD_KEYS = new Set<AxisField>(['none', 'degree', 'mastery', 'type'])

/** Obsidian 的滑块到力度换算 `(0.01^(1-p) - 0.01) / 0.99`。 */
export function sliderForce(position: number): number {
  const clamped = Math.min(1, Math.max(0, position))
  return (Math.pow(0.01, 1 - clamped) - 0.01) / 0.99
}

/** 斥力滑块转电荷大小：默认 10 → 1000。 */
export function chargeOf(repel: number): number {
  return Math.max(0, repel) ** 3
}

/** d3 的连线强度 `1 / min(degSource, degTarget)`。 */
export function linkStrengthOf(sourceDegree: number, targetDegree: number): number {
  return 1 / Math.max(1, Math.min(sourceDegree, targetDegree))
}

/** d3 的连线偏置：端点按度数分摊修正量。 */
export function linkBiasOf(sourceDegree: number, targetDegree: number): number {
  const sum = sourceDegree + targetDegree
  return sum === 0 ? 0.5 : sourceDegree / sum
}

/** 单条边的强度乘数与目标距离乘数，均为有界值，叠在度数强度之上。 */
export interface EdgeForceFactors {
  /** 乘到 `strength` 上。 */
  strengthFactor: number
  /** 乘到全局 `linkDistance` 上。 */
  distanceFactor: number
}

/** 权重 → 强度乘数：权重越高拉得越紧（0.5…1.5）。 */
export function edgeWeightStrength(weight: number): number {
  const w = Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 0
  return 0.5 + w
}

/** 权重 → 距离乘数：权重越高目标越短（1.25…0.65）。 */
export function edgeWeightDistance(weight: number): number {
  const w = Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 0
  return 1.25 - 0.6 * w
}

const TIER_STRENGTH: Readonly<Record<string, number>> = {
  core: 1.15,
  working: 1,
  peripheral: 0.7,
}
const TIER_DISTANCE: Readonly<Record<string, number>> = {
  core: 0.85,
  working: 1,
  peripheral: 1.25,
}

/** 层级 → 强度乘数：主干最紧，外围最松。 */
export function edgeTierStrength(tier: string | null | undefined): number {
  if (tier === null || tier === undefined || tier.length === 0) return 0.9
  return TIER_STRENGTH[tier] ?? 0.9
}

/** 层级 → 距离乘数：主干最短，外围最长。 */
export function edgeTierDistance(tier: string | null | undefined): number {
  if (tier === null || tier === undefined || tier.length === 0) return 1.1
  return TIER_DISTANCE[tier] ?? 1.1
}

/**
 * 关系类型 → 距离乘数：因果/导向链收紧，类比放宽做跨区桥接。
 * 对称关系与未知关系保持中性。
 */
export function edgeRelationDistance(type: string | null | undefined): number {
  switch (relationKey(type)) {
    case 'LEADS_TO':
    case 'CAUSED':
      return 0.8
    case 'DEPENDS_ON':
      return 0.9
    case 'ANALOGOUS_TO':
      return 1.15
    default:
      return 1
  }
}

/**
 * 合成一条边的强度与距离乘数。
 * @param weight - 边权重
 * @param tier - 边层级
 * @param relationType - 边关系类型
 * @returns 乘到全局力参数上的两个系数
 */
export function edgeForceFactors(
  weight: number,
  tier: string | null | undefined,
  relationType: string | null | undefined,
): EdgeForceFactors {
  return {
    strengthFactor: edgeWeightStrength(weight) * edgeTierStrength(tier),
    distanceFactor: edgeWeightDistance(weight) * edgeTierDistance(tier) * edgeRelationDistance(relationType),
  }
}

/** 每 tick 速度上限：斥力越大允许越快，避免大图瞬移。 */
export function speedCapOf(repel: number): number {
  return MAX_SPEED * Math.pow(Math.max(1, repel) / 20, 0.2)
}

/**
 * 按节点数决定 tick 间隔：大图降帧而不是卡死主线程。
 * @param nodeCount - 当前图节点数
 * @returns 两次 tick 之间的毫秒数
 */
export function tickIntervalMs(nodeCount: number): number {
  if (nodeCount <= 600) return 1000 / 60
  if (nodeCount <= 1500) return 1000 / 40
  if (nodeCount <= 3000) return 1000 / 25
  if (nodeCount <= 8000) return 1000 / 12
  return 1000 / 12
}

/**
 * 把任意来源的力参数夹进合法范围。
 * @param forces - 待校验的力参数
 * @returns 合法的力参数副本
 */
export function clampForces(forces: GraphForces): GraphForces {
  const pick = (value: number, min: number, max: number, fallback: number): number =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
  return {
    center: pick(forces.center, FORCE_RANGES.center.min, FORCE_RANGES.center.max, DEFAULT_FORCES.center),
    repel: pick(forces.repel, FORCE_RANGES.repel.min, FORCE_RANGES.repel.max, DEFAULT_FORCES.repel),
    link: pick(forces.link, FORCE_RANGES.link.min, FORCE_RANGES.link.max, DEFAULT_FORCES.link),
    linkDistance: pick(
      forces.linkDistance,
      FORCE_RANGES.linkDistance.min,
      FORCE_RANGES.linkDistance.max,
      DEFAULT_FORCES.linkDistance,
    ),
    dataDriven: typeof forces.dataDriven === 'boolean' ? forces.dataDriven : DEFAULT_FORCES.dataDriven,
    axisField: AXIS_FIELD_KEYS.has(forces.axisField) ? forces.axisField : DEFAULT_FORCES.axisField,
    axisStrength: pick(
      forces.axisStrength,
      FORCE_RANGES.axisStrength.min,
      FORCE_RANGES.axisStrength.max,
      DEFAULT_FORCES.axisStrength,
    ),
  }
}

/** 计算轴坐标所需的最小节点字段。 */
export interface AxisValueNode {
  degree: number
  mastery: number | null
  type: string
}

/**
 * 把每个节点的选定字段映射到 [0,1] 的归一化轴坐标；'none' 全 0.5（力关闭时不会用到）。
 * 度数取对数压缩长尾，掌握度缺失的节点落在中间，类型按字典序稳定铺到 [0,1]。
 * @param nodes - 仿真节点
 * @param field - 选定字段
 * @returns 与节点等长的归一化值数组
 */
export function axisValuesOf(nodes: readonly AxisValueNode[], field: AxisField): Float64Array<ArrayBuffer> {
  const values = new Float64Array(nodes.length)
  if (field === 'none') {
    values.fill(0.5)
    return values
  }
  if (field === 'degree') {
    let max = 0
    for (const node of nodes) if (node.degree > max) max = node.degree
    if (max <= 0) {
      values.fill(0.5)
      return values
    }
    const norm = Math.log(1 + max)
    for (let i = 0; i < nodes.length; i++) {
      values[i] = Math.log(1 + nodes[i]!.degree) / norm
    }
    return values
  }
  if (field === 'mastery') {
    for (let i = 0; i < nodes.length; i++) {
      const mastery = nodes[i]!.mastery
      values[i] =
        typeof mastery === 'number' && Number.isFinite(mastery)
          ? Math.min(1, Math.max(0, mastery / 100))
          : 0.5
    }
    return values
  }
  // type：去重排序后按序铺到 [0,1]，同一类型落到同一带
  const distinct = [...new Set(nodes.map((node) => node.type))].sort()
  const index = new Map<string, number>()
  distinct.forEach((type, i) => {
    index.set(type, distinct.length > 1 ? i / (distinct.length - 1) : 0.5)
  })
  for (let i = 0; i < nodes.length; i++) {
    values[i] = index.get(nodes[i]!.type) ?? 0.5
  }
  return values
}
