/**
 * 三维画布指针输入：悬停（节点或边）、节点拖拽（钉在面向相机的平面）、
 * 空白拖拽旋转、中键或 Shift 拖拽平移、滚轮以光标为锚点缩放。
 */
import type { GraphEdge } from '../api.ts'
import type { SimNode } from '../layout/simulation.ts'
import {
  projectPoint, screenToPlane, type OrbitCamera, type Vec3, type Viewport,
} from '../orbit.ts'

/** 悬停目标：节点优先，节点未命中时落到边上。 */
export type HoverTarget =
  | { kind: 'node'; node: SimNode }
  | { kind: 'edge'; edge: GraphEdge }

/** 处理器读取的实时状态。 */
export interface ControlsState {
  positions: () => readonly SimNode[]
  /** 当前可见边；用于屏幕空间线段命中。 */
  edges: () => readonly GraphEdge[]
  camera: () => OrbitCamera
  view: () => Viewport
  /** 当前筛选下可见的节点 id；隐藏节点不参与命中。 */
  visible: () => ReadonlySet<string>
  /** 节点半径倍率。 */
  nodeScale: () => number
  /** 星系标签命中；没有命中返回 null。 */
  hitGroup?: (clientX: number, clientY: number) => string | null
}

/** 手势回调。 */
export interface ControlsCallbacks {
  onHover: (target: HoverTarget | null, clientX: number, clientY: number) => void
  onLeave: () => void
  onActivate: (node: SimNode) => void
  /** 点击星系标签。 */
  onGroupActivate?: (name: string) => void
  onDragStart: (id: string) => void
  onDragMove: (point: Vec3) => void
  onDragEnd: () => void
  onOrbit: (dx: number, dy: number) => void
  onPan: (dx: number, dy: number) => void
  onZoom: (factor: number, sx: number, sy: number) => void
  /** 任何手势都要唤醒休眠的帧循环。 */
  onWake: () => void
}

/** 超过这个位移才算拖拽，否则是一次点击。 */
const DRAG_THRESHOLD = 4
/** 节点命中容差（屏幕像素）。 */
const HIT_TOLERANCE = 5
/** 边命中容差（屏幕像素）；比节点更紧，避免空白处到处命中。 */
const EDGE_HIT_TOLERANCE = 4
/** 超过这个边数不做屏幕空间边命中：全量图逐帧投影 2.4 万条边会拖慢悬停。 */
const EDGE_HIT_MAX = 8000

/** 点到线段的屏幕距离。 */
function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const length2 = dx * dx + dy * dy
  if (length2 === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / length2))
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}

/**
 * 绑定指针事件。
 * @param canvas - 画布元素
 * @param state - 实时坐标与相机
 * @param callbacks - 手势回调
 * @returns 解绑函数
 */
export function attachGraphControls(
  canvas: HTMLCanvasElement,
  state: ControlsState,
  callbacks: ControlsCallbacks,
): () => void {
  let hoveringKey: string | null = null
  let pending: SimNode | null = null
  let dragging: SimNode | null = null
  let dragMoved = false
  let rotating: { x: number; y: number } | null = null
  let panning: { x: number; y: number } | null = null
  let downAt: { x: number; y: number } | null = null
  /** 拖拽平面：过节点当前位置、法线朝向相机。 */
  let dragPlane: Vec3 | null = null
  /** 节点 id → 坐标；只在布局数组换引用时重建。 */
  let cachedPositions: readonly SimNode[] | null = null
  let cachedById = new Map<string, SimNode>()

  const nodeMap = (): Map<string, SimNode> => {
    const positions = state.positions()
    if (positions !== cachedPositions) {
      cachedPositions = positions
      cachedById = new Map(positions.map((node) => [node.id, node]))
    }
    return cachedById
  }

  const local = (event: { clientX: number; clientY: number }): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const pickNode = (clientX: number, clientY: number): SimNode | null => {
    const camera = state.camera()
    const view = state.view()
    const point = local({ clientX, clientY })
    const scale = state.nodeScale()
    const visible = state.visible()
    let best: SimNode | null = null
    let bestDistance = Infinity
    for (const node of state.positions()) {
      if (!visible.has(node.id)) continue
      const projected = projectPoint(camera, node, view)
      if (projected === null) continue
      const distance = Math.hypot(projected.x - point.x, projected.y - point.y)
      const reach = Math.max(node.radius * scale * projected.scale, 4) + HIT_TOLERANCE
      if (distance <= reach && distance < bestDistance) {
        bestDistance = distance
        best = node
      }
    }
    return best
  }

  /** 节点未命中时，按屏幕空间点到线段的距离找最近的边。 */
  const pickEdge = (clientX: number, clientY: number): GraphEdge | null => {
    const edges = state.edges()
    if (edges.length > EDGE_HIT_MAX) return null
    const camera = state.camera()
    const view = state.view()
    const point = local({ clientX, clientY })
    const visible = state.visible()
    const byId = nodeMap()
    let best: GraphEdge | null = null
    let bestDistance = EDGE_HIT_TOLERANCE
    for (const edge of state.edges()) {
      if (!visible.has(edge.source) || !visible.has(edge.target)) continue
      const from = byId.get(edge.source)
      const to = byId.get(edge.target)
      if (from === undefined || to === undefined) continue
      const a = projectPoint(camera, from, view)
      const b = projectPoint(camera, to, view)
      if (a === null || b === null) continue
      const distance = distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y)
      if (distance < bestDistance) {
        bestDistance = distance
        best = edge
      }
    }
    return best
  }

  /** 悬停目标的稳定键：只在目标真的变化时回调。 */
  const keyOf = (node: SimNode | null, edge: GraphEdge | null): string | null => {
    if (node !== null) return `node:${node.id}`
    if (edge !== null) return `edge:${edge.source}>${edge.target}:${edge.type ?? ''}`
    return null
  }

  const movedBeyondThreshold = (event: PointerEvent): boolean =>
    downAt !== null && Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > DRAG_THRESHOLD

  const onPointerMove = (event: PointerEvent): void => {
    if (dragging !== null) {
      const point = local(event)
      const world = dragPlane === null
        ? null
        : screenToPlane(state.camera(), point.x, point.y, state.view(), dragPlane)
      if (world !== null) callbacks.onDragMove(world)
      callbacks.onWake()
      return
    }
    if (rotating !== null) {
      const dx = event.clientX - rotating.x
      const dy = event.clientY - rotating.y
      rotating = { x: event.clientX, y: event.clientY }
      callbacks.onOrbit(dx, dy)
      callbacks.onWake()
      return
    }
    if (panning !== null) {
      const dx = event.clientX - panning.x
      const dy = event.clientY - panning.y
      panning = { x: event.clientX, y: event.clientY }
      callbacks.onPan(dx, dy)
      callbacks.onWake()
      return
    }
    if (pending !== null && movedBeyondThreshold(event)) {
      dragging = pending
      dragMoved = true
      dragPlane = { x: pending.x, y: pending.y, z: pending.z }
      callbacks.onDragStart(pending.id)
      canvas.style.cursor = 'grabbing'
      return
    }
    const node = pickNode(event.clientX, event.clientY)
    const edge = node === null ? pickEdge(event.clientX, event.clientY) : null
    const key = keyOf(node, edge)
    if (key !== hoveringKey) {
      hoveringKey = key
      callbacks.onHover(
        node !== null
          ? { kind: 'node', node }
          : edge !== null ? { kind: 'edge', edge } : null,
        event.clientX,
        event.clientY,
      )
      callbacks.onWake()
    }
    canvas.style.cursor = node === null && edge === null ? 'grab' : 'pointer'
  }

  const onPointerDown = (event: PointerEvent): void => {
    downAt = { x: event.clientX, y: event.clientY }
    dragMoved = false
    canvas.setPointerCapture(event.pointerId)
    if (event.button === 1 || (event.button === 0 && event.shiftKey)) {
      panning = { x: event.clientX, y: event.clientY }
      canvas.style.cursor = 'grabbing'
      callbacks.onWake()
      return
    }
    if (event.button !== 0) return
    const node = pickNode(event.clientX, event.clientY)
    if (node !== null) {
      pending = node
      return
    }
    rotating = { x: event.clientX, y: event.clientY }
    canvas.style.cursor = 'grabbing'
    callbacks.onWake()
  }

  const onPointerUp = (event: PointerEvent): void => {
    const clicked = pending
    const wasDragging = dragging
    const wasOrbit = rotating
    pending = null
    dragging = null
    dragPlane = null
    rotating = null
    panning = null
    downAt = null
    canvas.style.cursor = 'grab'
    if (wasDragging !== null) {
      callbacks.onDragEnd()
      if (!dragMoved) callbacks.onActivate(wasDragging)
    } else if (clicked !== null && !dragMoved) {
      callbacks.onActivate(clicked)
    } else if (!dragMoved && callbacks.onGroupActivate !== undefined) {
      const group = state.hitGroup?.(event.clientX, event.clientY) ?? null
      if (group !== null) callbacks.onGroupActivate(group)
    }
    dragMoved = false
    if (wasOrbit !== null) callbacks.onWake()
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  }

  const onPointerLeave = (): void => {
    if (dragging !== null) callbacks.onDragEnd()
    pending = null
    dragging = null
    dragPlane = null
    rotating = null
    panning = null
    downAt = null
    hoveringKey = null
    canvas.style.cursor = 'grab'
    callbacks.onLeave()
    callbacks.onWake()
  }

  /** 浏览器接管手势（触摸滚动等）：与离开画布同样收尾。 */
  const onPointerCancel = (): void => {
    dragMoved = false
    onPointerLeave()
  }

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    const point = local(event)
    callbacks.onZoom(event.deltaY < 0 ? 1.12 : 1 / 1.12, point.x, point.y)
    callbacks.onWake()
  }

  const onContextMenu = (event: Event): void => {
    event.preventDefault()
  }

  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerCancel)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('contextmenu', onContextMenu)
  return () => {
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointercancel', onPointerCancel)
    canvas.removeEventListener('pointerleave', onPointerLeave)
    canvas.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('contextmenu', onContextMenu)
  }
}
