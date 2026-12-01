/** Canvas 渲染：屏幕空间绘制节点/边/标签（标签 11px 不随缩放变形）。 */
import type { GraphNode } from './api.ts'
import { type Camera, type Viewport, worldToScreen } from './camera.ts'
import type { ForceLayout } from './simulation.ts'

/** 渲染调色板（读 DSH 主题变量）。 */
export interface GraphPalette {
  edge: string
  edgeActive: string
  nodeConcept: string
  nodeNote: string
  nodeCode: string
  nodeOther: string
  label: string
  labelActive: string
  ring: string
}

/** 读取当前主题色，缺省时回退到深色面板的安全色。 */
export function readGraphPalette(): GraphPalette {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string, fallback: string): string => {
    const value = style.getPropertyValue(name).trim()
    return value.length === 0 ? fallback : value
  }
  return {
    edge: token('--dsw-alias-border-l2', '#3a3a42'),
    edgeActive: token('--dsw-alias-brand-primary', '#4d6bfe'),
    nodeConcept: token('--dsw-alias-brand-primary', '#7aa2ff'),
    nodeNote: token('--dsw-alias-label-secondary', '#c8c8d0'),
    nodeCode: token('--dsw-alias-state-success-primary', '#3fb950'),
    nodeOther: token('--dsw-alias-state-warning-primary', '#d29922'),
    label: token('--dsw-alias-label-secondary', '#b6b6bd'),
    labelActive: token('--dsw-alias-label-primary', '#e8e8ea'),
    ring: token('--dsw-alias-label-primary', '#e8e8ea'),
  }
}

/** 节点半径（世界单位），对齐 Obsidian：max(8, min(3√(degree+1), 30))。 */
export function nodeRadius(degree: number): number {
  return Math.max(8, Math.min(3 * Math.sqrt(degree + 1), 30))
}

/** 按节点类型取颜色。 */
export function nodeColor(type: string, palette: GraphPalette): string {
  if (type === 'concept') return palette.nodeConcept
  if (type === 'note') return palette.nodeNote
  if (type === 'code') return palette.nodeCode
  return palette.nodeOther
}

/** 当前缩放和悬停的节点 id 集合。 */
export interface DrawOptions {
  camera: Camera
  view: Viewport
  hoveredId: string | null
  selectedId: string | null
  palette: GraphPalette
  dpr: number
}

/**
 * 把布局画到 canvas。
 * @param canvas - 目标画布
 * @param layout - 力导向布局
 * @param options - 相机、视口、悬停与主题色
 */
export function drawGraph(
  canvas: HTMLCanvasElement,
  layout: ForceLayout,
  options: DrawOptions,
): void {
  const ctx = canvas.getContext('2d')
  if (ctx === null) return
  const { camera, view, hoveredId, selectedId, palette, dpr } = options
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, view.width, view.height)

  const points: { x: number; y: number }[] = []
  for (const node of layout.nodes) {
    points.push(worldToScreen(camera, node.x, node.y, view))
  }

  const hovered = hoveredId === null ? -1 : layout.nodes.findIndex((node) => node.id === hoveredId)
  const selected = selectedId === null ? -1 : layout.nodes.findIndex((node) => node.id === selectedId)
  const hoveredLinks = new Set<number>()
  if (hovered >= 0) {
    layout.links.forEach((link, index) => {
      if (link.source === hovered || link.target === hovered) hoveredLinks.add(index)
    })
  }

  for (const [index, link] of layout.links.entries()) {
    const a = points[link.source]
    const b = points[link.target]
    if (a === undefined || b === undefined) continue
    const active = hoveredLinks.has(index)
    ctx.globalAlpha = active ? 0.9 : Math.min(0.6, 0.12 + link.weight * 0.3)
    ctx.strokeStyle = active ? palette.edgeActive : palette.edge
    ctx.lineWidth = active ? 1.5 : 0.7
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }

  ctx.globalAlpha = 1
  ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const labels: { x: number; y: number; text: string; active: boolean }[] = []
  for (const [index, node] of layout.nodes.entries()) {
    const point = points[index]
    if (point === undefined) continue
    const radius = Math.max(1.5, Math.min(nodeRadius(node.degree) * camera.zoom * 0.3, 9))
    if (point.x < -30 || point.y < -30 || point.x > view.width + 30 || point.y > view.height + 30) continue
    ctx.globalAlpha = 1
    ctx.fillStyle = nodeColor(node.type, palette)
    ctx.beginPath()
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
    ctx.fill()
    if (index === hovered || index === selected) {
      ctx.strokeStyle = index === selected ? palette.nodeConcept : palette.ring
      ctx.lineWidth = index === selected ? 2 : 1.6
      ctx.beginPath()
      ctx.arc(point.x, point.y, radius + (index === selected ? 2 : 0), 0, Math.PI * 2)
      ctx.stroke()
    }
    if (index === hovered || (node.degree >= 18 && camera.zoom >= 0.4)) {
      labels.push({ x: point.x, y: point.y + radius + 3, text: node.id, active: index === hovered })
    }
  }

  const placed: { x1: number; x2: number; y1: number; y2: number }[] = []
  for (const label of labels) {
    const text = label.text.length > 34 ? `${label.text.slice(0, 33)}…` : label.text
    const width = Math.min(text.length, 34) * 6.4 + 8
    const rect = { x1: label.x - width / 2, x2: label.x + width / 2, y1: label.y, y2: label.y + 14 }
    if (!label.active) {
      if (placed.length >= 24) break
      const overlaps = placed.some((other) => !(rect.x2 < other.x1 || rect.x1 > other.x2 || rect.y2 < other.y1 || rect.y1 > other.y2))
      if (overlaps) continue
    }
    placed.push(rect)
    ctx.globalAlpha = label.active ? 1 : 0.75
    ctx.fillStyle = label.active ? palette.labelActive : palette.label
    ctx.fillText(text, label.x, label.y)
  }
  ctx.globalAlpha = 1
}

/** 找屏幕坐标附近最近的节点。 */
export function hitTest(
  layout: ForceLayout,
  camera: Camera,
  view: Viewport,
  sx: number,
  sy: number,
): GraphNode | null {
  let best: GraphNode | null = null
  let bestDistance = Infinity
  for (const node of layout.nodes) {
    const point = worldToScreen(camera, node.x, node.y, view)
    const radius = Math.max(6, nodeRadius(node.degree) * camera.zoom + 4)
    const distance = Math.hypot(point.x - sx, point.y - sy)
    if (distance <= radius && distance < bestDistance) {
      bestDistance = distance
      best = { id: node.id, type: '', label: node.id, degree: node.degree }
    }
  }
  return best
}
