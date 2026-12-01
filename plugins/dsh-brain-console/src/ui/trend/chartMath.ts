/** 趋势图常量与缩放窗口夹取。 */

/** SVG 逻辑宽度。 */
export const CHART_W = 600
/** SVG 逻辑高度。 */
export const CHART_H = 170
/** 上下内边距，给阈值胶囊留空间。 */
export const PAD = 14

/** 可见窗口（索引闭区间）。 */
export interface ViewWindow {
  start: number
  end: number
}

/** 把缩放窗口夹到合法范围；窗口至少 2 个点。 */
export function clampView(start: number, end: number, total: number): ViewWindow {
  const size = Math.max(2, Math.min(total, end - start + 1))
  const safeStart = Math.max(0, Math.min(total - size, start))
  return { start: safeStart, end: safeStart + size - 1 }
}
