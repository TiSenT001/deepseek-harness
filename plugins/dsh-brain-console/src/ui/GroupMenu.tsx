import type { JSX } from 'react'
/** 分组「⋯」菜单：把全部启动/重启/停止收进一个溢出菜单。 */
import { useState } from 'react'
import { Button, IconEllipsis, Menu, type SharedMenuEntry } from './primitives.ts'

export interface GroupMenuProps {
  group: string
  running: number
  stopped: number
  busy: string | null
  onStartAll: () => void
  onRestartAll: () => void
  onStopAll: () => void
}

/**
 * 渲染分组操作菜单。
 * @param props - 分组计数与动作
 * @returns 菜单入口（无可执行动作时不渲染）
 */
export function GroupMenu(props: GroupMenuProps): JSX.Element | null {
  const { group, running, stopped, busy, onStartAll, onRestartAll, onStopAll } = props
  const [open, setOpen] = useState(false)

  const items: SharedMenuEntry[] = []
  if (stopped > 0) items.push({ id: 'start', label: `全部启动（${stopped} 个）`, disabled: busy !== null })
  if (running > 0) {
    items.push({ id: 'restart', label: `全部重启（${running} 个）`, disabled: busy !== null })
    items.push({ id: 'stop', label: `全部停止（${running} 个）`, disabled: busy !== null })
  }
  if (items.length === 0) return null

  const select = (id: string): void => {
    setOpen(false)
    if (id === 'start') onStartAll()
    else if (id === 'restart') onRestartAll()
    else if (id === 'stop') onStopAll()
  }

  return (
    <Menu
      open={open}
      anchor={(
        <Button
          size="sm"
          variant="ghost"
          className="bc-icon-btn"
          icon={<IconEllipsis size={16} />}
          aria-label={`${group}分组操作`}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={busy !== null}
          onClick={() => setOpen((value) => !value)}
        />
      )}
      items={items}
      onSelect={select}
      onClose={() => setOpen(false)}
      align="end"
      side="bottom"
      portal
    />
  )
}
