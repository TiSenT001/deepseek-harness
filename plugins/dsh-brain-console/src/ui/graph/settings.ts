/** 图谱偏好：只保留显示参数，避免工具栏堆开关。 */
export interface GraphDisplay {
  /** 节点半径倍率。 */
  nodeScale: number
  /** 连线不透明度 0…1。 */
  linkOpacity: number
  /** 标签淡出强度 0…0.9。 */
  textFade: number
}

/** 固定的显示参数：不开放调节。 */
export const GRAPH_DISPLAY: GraphDisplay = {
  nodeScale: 1,
  linkOpacity: 0.14,
  textFade: 0,
}
