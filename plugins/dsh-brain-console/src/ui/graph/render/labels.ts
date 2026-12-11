/**
 * 标签选择：按度数排序，避开已放置的文字框，悬停/选中节点永远保留。
 * 坐标与半径都是屏幕像素，字体固定 11px，缩放时标签不变形。
 */
import type { SimNode } from '../layout/simulation.ts'

/** 参与排版的节点（屏幕坐标）。 */
export interface LabelNode {
  id: string
  label: string
  x: number
  y: number
  radius: number
  degree: number
}

/** 一个待绘制的标签。 */
export interface LabelBox {
  id: string
  text: string
  x: number
  y: number
}

/** 排版选项。 */
export interface LabelOptions {
  /** 悬停节点 id。 */
  hover: string | null
  /** 选中节点 id。 */
  selected: string | null
  /** 悬停节点的邻居：优先展示它们的名字。 */
  neighbours?: ReadonlySet<string>
  /** 文本宽度测量（绑定当前字体）。 */
  measure: (text: string) => number
}

/** 单个标签碰撞盒的最大宽度（屏幕像素）：标签全文绘制，盒子只用于避让。 */
const MAX_WIDTH = 360
/** 最小宽度，避免短标签互相贴太近。 */
const MIN_WIDTH = 20
/** 标签行高。 */
const LINE_HEIGHT = 14

/** 把链接图节点转成屏幕坐标的标签候选。 */
export function toLabelNode(
  node: SimNode,
  screen: (x: number, y: number) => { x: number; y: number },
  scale: number,
): LabelNode {
  const point = screen(node.x, node.y)
  return {
    id: node.id,
    label: node.label,
    x: point.x,
    y: point.y,
    radius: Math.max(1.6, node.radius * scale),
    degree: node.degree,
  }
}

/**
 * 标签透明度：缩得太小时淡出，但保留一个下限，避免大图完全无字可读。
 * @param zoom - 当前缩放
 * @returns 0…1 的透明度
 */
export function labelAlpha(zoom: number): number {
  const smooth = Math.log2(Math.max(1e-3, zoom)) + 1
  return Math.max(0.45, Math.min(1, smooth))
}

/**
 * 选出当前视野内要画的标签。
 * @param nodes - 屏幕坐标下的节点
 * @param options - 缩放、悬停/选中与测量函数
 * @returns 互不重叠的标签列表
 */
export function layoutLabels(nodes: readonly LabelNode[], options: LabelOptions): readonly LabelBox[] {
  const { hover, selected, neighbours, measure } = options
  if (nodes.length === 0) return []
  const budget = nodes.length > 400 ? 50 : nodes.length > 150 ? 100 : Number.POSITIVE_INFINITY
  const taken: { x1: number; x2: number; y1: number; y2: number }[] = []
  const labels: LabelBox[] = []

  const boxOf = (node: LabelNode, text: string): { x1: number; x2: number; y1: number; y2: number } => {
    const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, measure(text)))
    return {
      x1: node.x - width / 2,
      x2: node.x + width / 2,
      y1: node.y + node.radius + 2,
      y2: node.y + node.radius + 2 + LINE_HEIGHT,
    }
  }
  const place = (node: LabelNode): void => {
    const text = node.label
    taken.push(boxOf(node, text))
    labels.push({ id: node.id, text, x: node.x, y: node.y })
  }

  // 悬停与选中优先占位，即使和别的标签重叠也画。
  for (const id of [selected, hover]) {
    if (id === null) continue
    if (labels.some((label) => label.id === id)) continue
    const node = nodes.find((candidate) => candidate.id === id)
    if (node !== undefined) place(node)
  }

  const focused = neighbours === undefined
    ? [...nodes].sort((left, right) => right.degree - left.degree)
    : [...nodes].sort((left, right) =>
      Number(neighbours.has(right.id)) - Number(neighbours.has(left.id)) || right.degree - left.degree)

  for (const node of focused) {
    if (labels.length >= budget) break
    if (labels.some((label) => label.id === node.id)) continue
    const text = node.label
    const box = boxOf(node, text)
    const overlaps = taken.some((other) =>
      !(box.x2 < other.x1 || box.x1 > other.x2 || box.y2 < other.y1 || box.y1 > other.y2))
    if (overlaps) continue
    taken.push(box)
    labels.push({ id: node.id, text, x: node.x, y: node.y })
  }
  return labels
}

/** 标签文字的屏幕纵坐标（textBaseline='top'）。 */
export function labelTop(node: LabelNode): number {
  return node.y + node.radius + 2
}
