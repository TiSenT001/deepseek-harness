/** Canvas 尺寸同步：CSS 尺寸 × DPR，同时更新视口尺寸。 */
import type { Viewport } from './camera.ts'

/**
 * 把 canvas 的像素尺寸对齐到 CSS 尺寸与设备像素比。
 * @param canvas - 目标画布
 * @param width - CSS 宽度
 * @param height - CSS 高度
 * @param viewRef - 当前视口引用
 * @param dpr - 设备像素比
 */
export function alignCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  viewRef: { current: Viewport },
  dpr = window.devicePixelRatio || 1,
): void {
  viewRef.current = { width, height }
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
}
