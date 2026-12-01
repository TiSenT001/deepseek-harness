/** 图谱相机：世界坐标 ↔ 屏幕坐标，缩放锚定光标。 */

/** 相机状态：世界中心 + 缩放。 */
export interface Camera {
  x: number
  y: number
  zoom: number
}

/** 视口尺寸（CSS 像素）。 */
export interface Viewport {
  width: number
  height: number
}

/** 世界坐标 → 屏幕坐标。 */
export function worldToScreen(camera: Camera, x: number, y: number, view: Viewport): { x: number; y: number } {
  return {
    x: (x - camera.x) * camera.zoom + view.width / 2,
    y: (y - camera.y) * camera.zoom + view.height / 2,
  }
}

/** 屏幕坐标 → 世界坐标。 */
export function screenToWorld(camera: Camera, x: number, y: number, view: Viewport): { x: number; y: number } {
  return {
    x: (x - view.width / 2) / camera.zoom + camera.x,
    y: (y - view.height / 2) / camera.zoom + camera.y,
  }
}

/** 围绕屏幕某点缩放（光标位置保持不动）。 */
export function zoomAt(camera: Camera, sx: number, sy: number, factor: number, view: Viewport): Camera {
  const nextZoom = Math.min(4, Math.max(0.08, camera.zoom * factor))
  const anchor = screenToWorld(camera, sx, sy, view)
  return {
    zoom: nextZoom,
    x: anchor.x - (sx - view.width / 2) / nextZoom,
    y: anchor.y - (sy - view.height / 2) / nextZoom,
  }
}

/** 按屏幕像素平移。 */
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return {
    zoom: camera.zoom,
    x: camera.x - dx / camera.zoom,
    y: camera.y - dy / camera.zoom,
  }
}

/** 按节点包围盒 fit 出初始相机。 */
export function fitCamera(
  nodes: { x: number; y: number }[],
  view: Viewport,
  padding = 70,
): Camera {
  if (nodes.length === 0) return { x: 0, y: 0, zoom: 1 }
  const xs = nodes.map((node) => node.x).sort((a, b) => a - b)
  const ys = nodes.map((node) => node.y).sort((a, b) => a - b)
  const low = Math.floor(xs.length * 0.02)
  const high = Math.max(low, Math.ceil(xs.length * 0.98) - 1)
  const minX = xs[low] ?? -1
  const maxX = xs[high] ?? 1
  const minY = ys[low] ?? -1
  const maxY = ys[high] ?? 1
  const spanX = Math.max(1, maxX - minX)
  const spanY = Math.max(1, maxY - minY)
  const zoom = Math.min(1.2, Math.max(0.12, Math.min(
    (view.width - padding * 2) / spanX,
    (view.height - padding * 2) / spanY,
  )))
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom }
}

/** 相机是否有效（防止 NaN 传入 canvas）。 */
export function cameraUsable(camera: Camera): boolean {
  return Number.isFinite(camera.x) && Number.isFinite(camera.y) && Number.isFinite(camera.zoom) && camera.zoom > 0
}
