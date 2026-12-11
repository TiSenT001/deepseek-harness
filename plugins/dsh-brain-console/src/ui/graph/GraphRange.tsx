import type { JSX } from 'react'
﻿/** 图谱浮层里的滑杆行：左标签、中滑杆、右数值，三处复用。 */
export interface GraphRangeProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  /** 数值格式化，默认两位小数。 */
  format?: (value: number) => string
}

/**
 * 渲染一行滑杆。
 * @param props - 范围与回调
 * @returns 滑杆行
 */
export function GraphRange({ label, value, min, max, step, onChange, format }: GraphRangeProps): JSX.Element {
  const text = format === undefined ? value.toFixed(2) : format(value)
  return (
    <label className="bc-graph-range">
      <span className="bc-graph-range-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="bc-graph-range-value">{text}</span>
    </label>
  )
}
