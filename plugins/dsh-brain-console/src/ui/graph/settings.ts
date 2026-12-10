/**
 * 图谱偏好：采样规模、最小权重与力参数，存本机 localStorage。
 * 只影响浏览效果，不写大脑数据。
 */
import { DEFAULT_FORCES, clampForces, type GraphForces } from './layout/forces.ts'

/** 显示参数：与布局力分开，只影响观感。 */
export interface GraphDisplay {
  /** 节点半径倍率。 */
  nodeScale: number
  /** 连线不透明度 0…1。 */
  linkOpacity: number
  /** 标签淡出强度 0…0.9。 */
  textFade: number
}

/** 图谱偏好。 */
export interface GraphSettings {
  /** 采样边上限。 */
  density: number
  /** 只显示权重不低于该值的边。 */
  minWeight: number
  /** 力导向参数。 */
  forces: GraphForces
}

/** 可选的采样边数。 */
export const DENSITY_OPTIONS = [600, 1000, 1500, 2000, 3000] as const

/** 最小权重的滑块范围。 */
export const MIN_WEIGHT_RANGE = { min: 0, max: 1, step: 0.05 } as const

/** 默认偏好。 */
export const DEFAULT_GRAPH_SETTINGS: GraphSettings = {
  density: 1500,
  minWeight: 0.1,
  forces: DEFAULT_FORCES,
}

/** 固定的显示参数：不开放调节，避免工具栏堆开关。 */
export const GRAPH_DISPLAY: GraphDisplay = {
  nodeScale: 1,
  linkOpacity: 0.5,
  textFade: 0,
}

const STORAGE_KEY = 'brain.graph.settings.v1'

/**
 * 读取偏好；损坏或非法值回退默认。
 * @returns 当前偏好
 */
export function loadGraphSettings(): GraphSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<GraphSettings>
      const density = typeof parsed.density === 'number' && (DENSITY_OPTIONS as readonly number[]).includes(parsed.density)
        ? parsed.density
        : DEFAULT_GRAPH_SETTINGS.density
      const minWeight = typeof parsed.minWeight === 'number' && Number.isFinite(parsed.minWeight)
        ? Math.min(1, Math.max(0, parsed.minWeight))
        : DEFAULT_GRAPH_SETTINGS.minWeight
      const forces = parsed.forces === undefined
        ? DEFAULT_GRAPH_SETTINGS.forces
        : clampForces({ ...DEFAULT_FORCES, ...parsed.forces })
      return { density, minWeight, forces }
    }
  } catch {
    // localStorage 被禁用或 JSON 损坏：用默认值
  }
  return { ...DEFAULT_GRAPH_SETTINGS, forces: { ...DEFAULT_FORCES } }
}

/**
 * 合并并保存偏好。
 * @param patch - 要更新的字段
 * @returns 保存后的完整偏好
 */
export function saveGraphSettings(patch: Partial<GraphSettings>): GraphSettings {
  const current = loadGraphSettings()
  const next: GraphSettings = {
    density: patch.density ?? current.density,
    minWeight: patch.minWeight ?? current.minWeight,
    forces: clampForces(patch.forces ?? current.forces),
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 隐私模式写不进去：本次会话仍生效
  }
  return next
}
