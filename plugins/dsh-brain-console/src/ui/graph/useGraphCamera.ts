/** 图谱相机状态：refs、缩放标签与常用取景动作；用户操作后停止自动 fit。 */
import { useCallback, useRef, useState, type MutableRefObject } from 'react'
import { cameraUsable, fitCamera, panBy, zoomAt, type Camera, type Viewport } from './camera.ts'

/** 相机 API。 */
export interface GraphCameraApi {
  cameraRef: MutableRefObject<Camera>
  viewRef: MutableRefObject<Viewport>
  /** 用户是否手动缩放/平移过；为 true 时布局循环不再自动 fit */
  userRef: MutableRefObject<boolean>
  zoomLabel: number
  update: (next: Camera, user?: boolean) => void
  /** 按节点包围盒取景（不标记为用户操作） */
  fit: (nodes: { x: number; y: number }[]) => void
  /** 重置到 fit，并恢复自动取景 */
  reset: (nodes: { x: number; y: number }[]) => void
  zoomBy: (factor: number) => void
  pan: (dx: number, dy: number) => void
  zoomAtPoint: (x: number, y: number, factor: number) => void
}

/**
 * 管理图谱相机。
 * @param draw - 相机变化后的重绘回调（通过 ref 转发，避免循环依赖）
 * @returns 相机状态与动作
 */
export function useGraphCamera(draw: () => void): GraphCameraApi {
  const cameraRef = useRef<Camera>({ x: 0, y: 0, zoom: 1 })
  const viewRef = useRef<Viewport>({ width: 800, height: 520 })
  const userRef = useRef(false)
  const [zoomLabel, setZoomLabel] = useState(1)

  const update = useCallback((next: Camera, user = false): void => {
    if (!cameraUsable(next)) return
    if (user) userRef.current = true
    cameraRef.current = next
    setZoomLabel(next.zoom)
    draw()
  }, [draw])

  const fit = useCallback((nodes: { x: number; y: number }[]): void => {
    update(fitCamera(nodes, viewRef.current))
  }, [update])

  const reset = useCallback((nodes: { x: number; y: number }[]): void => {
    userRef.current = false
    update(fitCamera(nodes, viewRef.current))
  }, [update])

  const zoomBy = useCallback((factor: number): void => {
    update(zoomAt(cameraRef.current, viewRef.current.width / 2, viewRef.current.height / 2, factor, viewRef.current), true)
  }, [update])

  const pan = useCallback((dx: number, dy: number): void => {
    update(panBy(cameraRef.current, dx, dy), true)
  }, [update])

  const zoomAtPoint = useCallback((x: number, y: number, factor: number): void => {
    update(zoomAt(cameraRef.current, x, y, factor, viewRef.current), true)
  }, [update])

  return { cameraRef, viewRef, userRef, zoomLabel, update, fit, reset, zoomBy, pan, zoomAtPoint }
}
