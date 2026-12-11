/** One collapsible detail section shared by the panel's tabs. */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { TITLE } from '../styles.ts'
import { readBool, writePref } from '../prefs.ts'

/**
 * One collapsible detail section; uncontrolled open state persists in the browser.
 * @param props - section identity, title, optional disclosure state, header actions, and content.
 * @returns the section.
 */
export function Section({ id, title, open: controlledOpen, onOpenChange, actions, children }: {
  readonly id: string
  readonly title: string
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly actions?: ReactNode
  readonly children: ReactNode
}): ReactNode {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(() => readBool(`dsh.scm.section.${id}`, true))
  const open = controlledOpen ?? uncontrolledOpen
  useEffect(() => {
    if (controlledOpen === undefined) writePref(`dsh.scm.section.${id}`, String(open))
  }, [id, open, controlledOpen])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          onClick={() => {
            if (onOpenChange !== undefined) onOpenChange(!open)
            else setUncontrolledOpen(value => !value)
          }}
          style={{ ...TITLE, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
        >
          {open ? '▾' : '▸'} {title}
        </button>
        <span style={{ flex: 1 }} />
        {actions}
      </div>
      {open ? children : null}
    </div>
  )
}
