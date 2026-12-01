/** 图谱入口图标：三个节点两两连线。 */
export function GraphIcon(): JSX.Element {
  return (
    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.2 3.5 12.6 8M3.2 12.5 12.6 8M3.2 3.5v9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="3.2" cy="3.5" r="1.7" fill="currentColor" />
      <circle cx="12.8" cy="8" r="1.7" fill="currentColor" />
      <circle cx="3.2" cy="12.5" r="1.7" fill="currentColor" />
    </svg>
  )
}
