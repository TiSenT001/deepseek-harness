/**
 * 图谱偏好：力参数存本机 localStorage，只影响浏览效果，不写大脑数据。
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
  /** 力导向参数。 */
  forces: GraphForces
  /** 按模块分团；false 时回到单球布局。 */
  cluster: boolean
}

/** 默认偏好。 */
export const DEFAULT_GRAPH_SETTINGS: GraphSettings = {
  forces: DEFAULT_FORCES,
  cluster: true,
}

/** 固定的显示参数：不开放调节，避免工具栏堆开关。 */
export const GRAPH_DISPLAY: GraphDisplay = {
  nodeScale: 1,
  linkOpacity: 0.3,
  textFade: 0,
}

const STORAGE_KEY = 'brain.graph.forces.v1'

/**
 * 读取偏好；损坏或非法值回退默认。
 * @returns 当前偏好
 */
export function loadGraphSettings(): GraphSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<GraphSettings>
      const forces = parsed.forces === undefined
        ? DEFAULT_GRAPH_SETTINGS.forces
        : clampForces({ ...DEFAULT_FORCES, ...parsed.forces })
      const cluster = typeof parsed.cluster === 'boolean' ? parsed.cluster : DEFAULT_GRAPH_SETTINGS.cluster
      return { forces, cluster }
    }
  } catch {
    // localStorage 被禁用或 JSON 损坏：用默认值
  }
  return { forces: { ...DEFAULT_FORCES }, cluster: DEFAULT_GRAPH_SETTINGS.cluster }
}

/**
 * 合并并保存偏好。
 * @param patch - 要更新的字段
 * @returns 保存后的完整偏好
 */
export function saveGraphSettings(patch: Partial<GraphSettings>): GraphSettings {
  const current = loadGraphSettings()
  const next: GraphSettings = {
    forces: clampForces(patch.forces ?? current.forces),
    cluster: patch.cluster ?? current.cluster,
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 隐私模式写不进去：本次会话仍生效
  }
  return next
}
