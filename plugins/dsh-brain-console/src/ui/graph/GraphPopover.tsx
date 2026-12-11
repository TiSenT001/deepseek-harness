import type { JSX } from 'react'
/**
 * 图谱工具栏的浮层容器：按钮 + 面板，点外部或 Esc 关闭。
 * 面板用 fixed 定位并按视口夹紧，窄面板里也不会被裁掉。
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'

export interface GraphPopoverProps {
  /** 无障碍名称，也作为默认按钮文字。 */
  label: string
  icon: (props: { size?: number }) => ReactElement | null
  /** 只有图标时不显示文字。 */
  iconOnly?: boolean
  /** 选中项计数徽标。 */
  badge?: number
  /** 面板宽度（像素）。 */
  width?: number
  /** 面板内容。 */
  children: ReactNode
  /** 开合变化回调（用于联动收起搜索结果等）。 */
  onOpenChange?: (open: boolean) => void
}

/**
 * 渲染一个可收纳的工具栏浮层。
 * @param props - 标签、图标与面板内容
 * @returns 按钮与浮层
 */
export function GraphPopover(props: GraphPopoverProps): JSX.Element {
  const { label, icon: Glyph, iconOnly = false, badge, width = 240, children, onOpenChange } = props
  const [open, setOpen] = useState(false)
  /** 相对按钮的左偏移：把面板夹在工具栏内容区内。 */
  const [offset, setOffset] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  const toggle = (next: boolean): void => {
    setOpen(next)
    onOpenChange?.(next)
  }

  useLayoutEffect(() => {
    if (!open) {
      setOffset(null)
      return undefined
    }
    const place = (): void => {
      const root = rootRef.current
      const panel = panelRef.current
      if (root === null || panel === null) return
      const rect = root.getBoundingClientRect()
      const panelWidth = panel.offsetWidth === 0 ? width : panel.offsetWidth
      const bounds = (root.closest('.bc-graph-toolbar') ?? root).getBoundingClientRect()
      const left = Math.min(bounds.right - panelWidth, Math.max(bounds.left, rect.left))
      setOffset(Math.round(left - rect.left))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, width])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event: PointerEvent): void => {
      if (rootRef.current?.contains(event.target as Node) === true) return
      toggle(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        toggle(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
    // toggle 只依赖 setOpen/onOpenChange，二者在组件生命周期内稳定。
  }, [open, onOpenChange])

  return (
    <div className="bc-graph-pop" ref={rootRef}>
      <button
        type="button"
        className="bc-graph-chip bc-graph-chip-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        title={label}
        data-active={open || (badge ?? 0) > 0 || undefined}
        onClick={() => toggle(!open)}
      >
        <Glyph size={13} />
        {!iconOnly && <span>{label}</span>}
        {(badge ?? 0) > 0 && <span className="bc-graph-chip-badge">{badge}</span>}
      </button>
      {open && (
        <div
          className="bc-graph-pop-panel"
          ref={panelRef}
          role="dialog"
          aria-label={label}
          data-positioned={offset !== null}
          style={{ width, left: offset ?? 0 }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
