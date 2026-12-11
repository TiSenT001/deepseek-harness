import type { JSX } from 'react'
/**
 * 设置页的一个分组容器：标题 + 说明 + 内容；可选折叠并记住状态。
 */
import { useState, type ReactNode } from 'react'

const STORAGE_KEY = 'brain.settings.collapsed.v1'

/** 读取折叠状态表（标题 → 是否折叠）。 */
function readStored(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw === null ? null : JSON.parse(raw) as unknown
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, boolean> : {}
  } catch {
    return {}
  }
}

/** 写入折叠状态。 */
function writeStored(value: Record<string, boolean>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // 隐私模式下写入失败不影响本次使用
  }
}

export interface SettingsSectionProps {
  /** 分组标题 */
  title: string
  /** 一句话说明 */
  description?: ReactNode
  /** 分组内容 */
  children: ReactNode
  /** 允许折叠（标题行变成开关） */
  collapsible?: boolean
  /** 首次打开时默认折叠 */
  defaultCollapsed?: boolean
}

/**
 * 渲染设置分组。
 * @param props - 标题、说明、内容与折叠配置
 * @returns 分组元素
 */
export function SettingsSection({
  title, description, children, collapsible = false, defaultCollapsed = false,
}: SettingsSectionProps): JSX.Element {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (!collapsible) return false
    const stored = readStored()[title]
    return stored ?? defaultCollapsed
  })

  const toggle = (): void => {
    const next = !collapsed
    setCollapsed(next)
    writeStored({ ...readStored(), [title]: next })
  }

  const body = (
    <>
      {description !== undefined && <p>{description}</p>}
      {children}
    </>
  )

  if (!collapsible) {
    return (
      <section className="bc-settings-group">
        <h3>{title}</h3>
        {body}
      </section>
    )
  }

  return (
    <section className="bc-settings-group" data-collapsible="true">
      <button
        type="button"
        className="bc-settings-collapse"
        aria-expanded={!collapsed}
        onClick={toggle}
      >
        <span className="bc-settings-caret" data-collapsed={collapsed || undefined}>▾</span>
        <h3>{title}</h3>
      </button>
      <div className="bc-settings-body" hidden={collapsed}>{body}</div>
    </section>
  )
}
