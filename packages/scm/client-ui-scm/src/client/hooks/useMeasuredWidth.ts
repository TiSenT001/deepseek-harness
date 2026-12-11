/** Measured width of the branch/commit row. */

import { useCallback, useRef, useState } from 'react'

/** Measured row width and the ref callback that keeps it current. */
export interface MeasuredWidth {
  readonly rowWidth: number
  readonly measureRow: (node: HTMLDivElement | null) => void
}

/**
 * Track the rendered width of the row that hosts the branch pane and graph.
 * @returns the width and the ref callback to attach.
 */
export function useMeasuredWidth(): MeasuredWidth {
  const observer = useRef<ResizeObserver | null>(null)
  const [rowWidth, setRowWidth] = useState(0)
  const measureRow = useCallback((node: HTMLDivElement | null): void => {
    observer.current?.disconnect()
    observer.current = null
    if (node === null) return
    setRowWidth(node.getBoundingClientRect().width)
    const next = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width !== undefined) setRowWidth(width)
    })
    next.observe(node)
    observer.current = next
  }, [])
  return { rowWidth, measureRow }
}
