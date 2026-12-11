import type { JSX } from 'react'
/** 覆盖率进度条（0—100）。 */

export interface CoverageProps {
  /** 覆盖百分比；null 表示未知 */
  percent: number | null
}

/**
 * 渲染覆盖率进度条。
 * @param props - 百分比
 * @returns 进度条元素
 */
export function Coverage({ percent }: CoverageProps): JSX.Element {
  const width = percent === null ? 0 : Math.max(0, Math.min(100, percent))
  return (
    <div className="bc-coverage" role="img" aria-label={`覆盖 ${percent === null ? '未知' : width.toFixed(1) + '%'}`}>
      <div className="bc-coverage-fill" style={{ width: `${width}%` }} />
    </div>
  )
}
