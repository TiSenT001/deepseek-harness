/**
 * 图谱调色板：画布、连线、标签取自宿主 `--dsw-alias-*` 令牌，缺省回退到深色面板安全色。
 * 节点与关系类型颜色由 `theme.ts` 的固定色阶提供，不随主题变化。
 */

/** 一帧渲染需要的主题颜色。 */
export interface GraphPalette {
  /** 画布底色，用于悬停提示与遮罩。 */
  bg: string
  edgeActive: string
  label: string
  labelActive: string
  ring: string
  nodeActive: string
}

/**
 * 读取当前主题颜色。
 * @returns 调色板快照
 */
export function readPalette(): GraphPalette {
  if (typeof document === 'undefined') {
    return fallbackPalette()
  }
  // 宿主把 `--dsw-alias-*` 定义在 body（暗色是 body[data-ds-dark-theme]），
  // 读 documentElement 取不到令牌，会一直落在回退色上。
  const root = document.body ?? document.documentElement
  const style = getComputedStyle(root)
  const token = (name: string, fallback: string): string => {
    const value = style.getPropertyValue(name).trim()
    return value.length === 0 ? fallback : value
  }
  return {
    bg: token('--dsw-alias-bg-layer-1', '#1b1b20'),
    edgeActive: token('--dsw-static-blue-400', '#4d6bfe'),
    label: token('--dsw-alias-label-secondary', '#b6b6bd'),
    labelActive: token('--dsw-alias-label-primary', '#e8e8ea'),
    ring: token('--dsw-alias-label-primary', '#e8e8ea'),
    nodeActive: token('--dsw-static-blue-500', '#7aa2ff'),
  }
}

/** 无 DOM 环境（测试、预渲染）下的安全色。 */
function fallbackPalette(): GraphPalette {
  return {
    bg: '#1b1b20',
    edgeActive: '#60a5fa',
    label: '#b6b6bd',
    labelActive: '#e8e8ea',
    ring: '#e8e8ea',
    nodeActive: '#3b82f6',
  }
}
