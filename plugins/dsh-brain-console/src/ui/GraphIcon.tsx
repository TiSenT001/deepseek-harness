import type { JSX } from 'react'
/**
 * 图谱入口图标：三个节点两两连线；规格与 SettingsIcon 一致（24 viewBox、stroke 1.7）。
 * @param props - 逻辑尺寸，默认 16
 * @returns 图标元素
 */
export function GraphIcon({ size = 16 }: { size?: number }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="6" cy="6" r="2.4" />
      <circle cx="18" cy="12" r="2.4" />
      <circle cx="6" cy="18" r="2.4" />
      <path d="M8.1 7.2 15.9 10.8M8.1 16.8 15.9 13.2M6 8.4v7.2" />
    </svg>
  )
}
