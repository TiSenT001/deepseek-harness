import type { JSX } from 'react'
/**
 * 神经全景画布宿主：拥有 WebGL 画布、标签叠加层、帧循环与指针输入。
 * 仿真 tick 与相机动画由同一个循环推进；静止后循环休眠，任何手势再唤醒。
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import type { GraphEdge } from './api.ts'
import type { GraphLayoutApi } from './layout/useLayout.ts'
import { projectPoint } from './orbit.ts'
import {
  masteryText, relationDirected, relationLabel, stateLabel, tierLabel, typeLabel,
} from './theme.ts'
import { labelAlpha, labelTop, layoutLabels, type LabelNode } from './render/labels.ts'
import type { GraphPalette } from './render/palette.ts'
import { attachGraphControls, type HoverTarget } from './render3d/controls.ts'
import { GraphScene3D } from './render3d/scene.ts'
import type { GraphDisplay } from './settings.ts'
import type { OrbitCameraApi } from './useOrbitCamera.ts'

export interface GraphCanvasProps {
  layout: GraphLayoutApi
  camera: OrbitCameraApi
  palette: GraphPalette
  display: GraphDisplay
  edges: readonly GraphEdge[]
  /** 当前筛选下可见的节点 id。 */
  visibleIds: ReadonlySet<string>
  selectedId: string | null
  hint: string
  /** 点击节点（区分于拖拽）。 */
  onActivate: (id: string) => void
  /** 星系标签（仅全部星系模式）；点击标签聚焦星系。 */
  groupLabels?: readonly { name: string; count: number; radius: number; x: number; y: number; z: number }[]
  /** 当前聚焦的星系（高亮标题与圈）。 */
  activeGroup?: string | null
  onGroupActivate?: (name: string) => void
  /** 画布帧循环的唤醒入口，视图层在相机/选中变化后调用。 */
  wakeRef: MutableRefObject<() => void>
}

/**
 * 渲染三维图谱画布与交互层。
 * @param props - 布局、相机、调色板与事件回调
 * @returns 画布容器
 */
export function GraphCanvas(props: GraphCanvasProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const labelRef = useRef<HTMLCanvasElement | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const tipRef = useRef<HTMLDivElement | null>(null)
  const tipTitleRef = useRef<HTMLSpanElement | null>(null)
  const tipMetaRef = useRef<HTMLSpanElement | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  /** 当前悬停节点，只在绘制与提示里用，不触发 React 渲染。 */
  const hoverRef = useRef<string | null>(null)
  /** 当前悬停边；与节点互斥，节点命中优先。 */
  const hoveredEdgeRef = useRef<GraphEdge | null>(null)
  const sceneRef = useRef<GraphScene3D | null>(null)
  /** 当前帧星系标签的屏幕命中框。 */
  const groupRectsRef = useRef<{ name: string; x1: number; y1: number; x2: number; y2: number }[]>([])
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const labelCanvas = labelRef.current
    const wrap = wrapRef.current
    if (canvas === null || labelCanvas === null || wrap === null) return
    const labelContext = labelCanvas.getContext('2d')
    if (labelContext === null) return

    let scene: GraphScene3D
    try {
      scene = new GraphScene3D(canvas)
    } catch (error) {
      setFailed(`WebGL 不可用：${error instanceof Error ? error.message : String(error)}`)
      return
    }
    scene.setPalette(propsRef.current.palette)
    sceneRef.current = scene

    let frame = 0
    let running = false
    let dirty = true
    let lastFrame = performance.now()
    let lastLabelDraw = 0
    let lastLabelKey = ''

    const sizeCanvas = (): void => {
      const rect = wrap.getBoundingClientRect()
      const width = Math.max(1, Math.floor(rect.width))
      const height = Math.max(1, Math.floor(rect.height))
      // 高分屏上限 2×，再高只增加像素成本，观感提升有限。
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const view = propsRef.current.camera.viewRef.current
      const aligned = Math.round(view.width) === width
        && Math.round(view.height) === height
        && labelCanvas.width === Math.max(1, Math.round(width * dpr))
        && labelCanvas.height === Math.max(1, Math.round(height * dpr))
      if (aligned) return
      propsRef.current.camera.setViewport(width, height)
      scene.resize(width, height, dpr)
      labelCanvas.width = Math.max(1, Math.round(width * dpr))
      labelCanvas.height = Math.max(1, Math.round(height * dpr))
      dirty = true
    }

    /** 节点或边的完整字段：能取到就一次显示，不省略维度。 */
    const showTip = (target: HoverTarget | null, clientX: number, clientY: number): void => {
      const tip = tipRef.current
      if (tip === null) return
      if (target === null) {
        tip.dataset.visible = 'false'
        return
      }
      const rect = wrap.getBoundingClientRect()
      const title = tipTitleRef.current
      const meta = tipMetaRef.current
      if (target.kind === 'node') {
        const node = target.node
        if (title !== null) title.textContent = node.label
        if (meta !== null) {
          const parts = [`${typeLabel(node.type)} · 度数 ${node.degree}`]
          if (node.mastery !== null) parts.push(`掌握 ${masteryText(node.mastery)}`)
          if (node.state !== null) parts.push(`状态 ${stateLabel(node.state)}`)
          meta.textContent = parts.join(' · ')
        }
      } else {
        const edge = target.edge
        const byId = new Map(propsRef.current.layout.positionsRef.current.map((node) => [node.id, node]))
        const from = byId.get(edge.source)
        const to = byId.get(edge.target)
        const arrow = relationDirected(edge.type) ? '→' : '—'
        if (title !== null) title.textContent = `${from?.label ?? edge.source} ${arrow} ${to?.label ?? edge.target}`
        if (meta !== null) {
          const parts = [relationLabel(edge.type), `权重 ${edge.weight.toFixed(2)}`]
          if (edge.network !== null && edge.network !== undefined && edge.network.length > 0) parts.push(edge.network)
          parts.push(tierLabel(edge.tier))
          if (edge.last_seen !== undefined && edge.last_seen.length > 0) {
            parts.push(`最后 ${edge.last_seen.split('T')[0]}`)
          }
          meta.textContent = parts.join(' · ')
        }
      }
      tip.style.left = `${Math.min(rect.width - 8, Math.max(8, clientX - rect.left))}px`
      tip.style.top = `${Math.min(rect.height - 8, Math.max(8, clientY - rect.top + 16))}px`
      tip.dataset.visible = 'true'
    }

    /** 一跳邻居集合：标签与边高亮共用。 */
    const neighboursOf = (edges: readonly GraphEdge[], id: string | null): Set<string> | null => {
      if (id === null) return null
      const set = new Set<string>([id])
      for (const edge of edges) {
        if (edge.source === id) set.add(edge.target)
        if (edge.target === id) set.add(edge.source)
      }
      return set
    }

    const drawLabels = (width: number, height: number): void => {
      const current = propsRef.current
      const camera = current.camera.cameraRef.current
      const view = current.camera.viewRef.current
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      labelContext.setTransform(dpr, 0, 0, dpr, 0, 0)
      labelContext.clearRect(0, 0, width, height)
      const hoveredId = hoverRef.current
      const selectedId = current.selectedId
      const neighbours = neighboursOf(current.edges, hoveredId)
      const candidates: LabelNode[] = []
      const byId = new Map<string, LabelNode>()
      for (const node of current.layout.positionsRef.current) {
        if (!current.visibleIds.has(node.id)) continue
        // 标签只服务高度数节点/交互节点，避免每帧投影上万叶子拖慢动画。
        if (node.degree < 10
          && node.id !== hoveredId
          && node.id !== selectedId
          && !(neighbours?.has(node.id) ?? false)) continue
        const projected = projectPoint(camera, node, view)
        if (projected === null) continue
        if (projected.x < -300 || projected.x > width + 300 || projected.y < -300 || projected.y > height + 300) continue
        const candidate: LabelNode = {
          id: node.id,
          label: node.label,
          x: projected.x,
          y: projected.y,
          radius: Math.max(2, node.radius * current.display.nodeScale * projected.scale),
          degree: node.degree,
        }
        candidates.push(candidate)
        byId.set(candidate.id, candidate)
      }
      labelContext.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif'
      labelContext.textAlign = 'center'
      labelContext.textBaseline = 'top'
      const labels = layoutLabels(candidates, {
        hover: hoveredId,
        selected: selectedId,
        ...(neighbours === null ? {} : { neighbours }),
        measure: (text) => labelContext.measureText(text).width,
      })
      const alpha = labelAlpha(current.camera.zoom) * (1 - Math.min(0.9, Math.max(0, current.display.textFade)))
      for (const label of labels) {
        const node = byId.get(label.id)
        if (node === undefined) continue
        const active = label.id === hoveredId || label.id === selectedId
        const faded = neighbours !== null && !neighbours.has(label.id)
        labelContext.globalAlpha = active ? 1 : faded ? 0.12 : alpha
        labelContext.fillStyle = active ? current.palette.labelActive : current.palette.label
        labelContext.fillText(label.text, label.x, labelTop(node))
      }
      // 星系标签：画在每团上方，点击可聚焦该星系。
      const groups = current.groupLabels
      if (groups !== undefined && groups.length > 0) {
        labelContext.textAlign = 'center'
        labelContext.textBaseline = 'middle'
        labelContext.lineWidth = 3
        labelContext.strokeStyle = current.palette.bg
        const rects: { name: string; x1: number; y1: number; x2: number; y2: number }[] = []
        for (const group of groups) {
          const projected = projectPoint(camera, group, view)
          if (projected === null) continue
          const active = current.activeGroup === group.name
          const screenRadius = group.radius * projected.scale
          const x = projected.x
          const y = Math.max(16, projected.y - screenRadius - 14)
          if (active) {
            labelContext.globalAlpha = 0.55
            labelContext.beginPath()
            labelContext.arc(projected.x, projected.y, screenRadius + 10, 0, Math.PI * 2)
            labelContext.strokeStyle = current.palette.nodeActive
            labelContext.lineWidth = 1.5
            labelContext.stroke()
            labelContext.lineWidth = 3
            labelContext.strokeStyle = current.palette.bg
          }
          labelContext.font = active
            ? '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif'
            : '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif'
          const text = `${group.name} · ${group.count}`
          labelContext.globalAlpha = active ? 1 : 0.72
          labelContext.strokeText(text, x, y)
          labelContext.fillStyle = active ? current.palette.labelActive : current.palette.label
          labelContext.fillText(text, x, y)
          const half = labelContext.measureText(text).width / 2 + 8
          rects.push({ name: group.name, x1: x - half, y1: y - 12, x2: x + half, y2: y + 12 })
        }
        groupRectsRef.current = rects
      } else {
        groupRectsRef.current = []
      }
      labelContext.globalAlpha = 1
    }

    const draw = (): void => {
      const current = propsRef.current
      const camera = current.camera.cameraRef.current
      const view = current.camera.viewRef.current
      scene.sync(current.layout.positionsRef.current, current.edges, current.visibleIds)
      scene.setDrift(!current.layout.isCooling())
      const stats = scene.render(
        view,
        camera,
        hoverRef.current,
        current.selectedId,
        hoveredEdgeRef.current,
        current.display,
      )
      // 标签层全量投影 1.4 万节点开销大：仿真/旋转期间最多 120ms 重绘一次。
      const labelKey = `${hoverRef.current ?? ''}|${current.selectedId ?? ''}`
      const now = performance.now()
      if (labelKey !== lastLabelKey || now - lastLabelDraw > 120) {
        drawLabels(view.width, view.height)
        lastLabelDraw = now
        lastLabelKey = labelKey
      }
      canvas.dataset.nodes = String(current.visibleIds.size)
      canvas.dataset.edges = String(current.edges.length)
      canvas.dataset.drawnNodes = String(stats.nodes)
      canvas.dataset.drawnEdges = String(stats.edges)
      canvas.dataset.zoom = current.camera.zoom.toFixed(3)
      canvas.dataset.pan = `${Math.round(camera.target.x)},${Math.round(camera.target.y)},${Math.round(camera.target.z)}`
      canvas.dataset.selected = current.selectedId ?? ''
      canvas.dataset.hover = hoverRef.current ?? ''
      canvas.dataset.hoverEdge = hoveredEdgeRef.current === null
        ? ''
        : `${hoveredEdgeRef.current.source}>${hoveredEdgeRef.current.target}`
    }

    const wake = (): void => {
      dirty = true
      if (running) return
      running = true
      lastFrame = performance.now()
      frame = requestAnimationFrame(tick)
    }

    const tick = (now: number): void => {
      const delta = Math.min(64, Math.max(1, now - lastFrame))
      lastFrame = now
      sizeCanvas()
      const current = propsRef.current
      const simulation = current.layout.simRef.current?.advance(now)
        ?? { cooling: false, ticked: false }
      const cameraMoving = current.camera.step(delta)
      if (dirty || simulation.ticked || cameraMoving) {
        dirty = false
        draw()
      }
      if (simulation.cooling || cameraMoving) {
        frame = requestAnimationFrame(tick)
        return
      }
      running = false
    }

    propsRef.current.wakeRef.current = wake

    let draggingId: string | null = null
    const detachInput = attachGraphControls(canvas, {
      positions: () => propsRef.current.layout.positionsRef.current,
      edges: () => propsRef.current.edges,
      camera: () => propsRef.current.camera.cameraRef.current,
      view: () => propsRef.current.camera.viewRef.current,
      visible: () => propsRef.current.visibleIds,
      nodeScale: () => propsRef.current.display.nodeScale,
      hitGroup: (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect()
        const x = clientX - rect.left
        const y = clientY - rect.top
        for (const item of groupRectsRef.current) {
          if (x >= item.x1 && x <= item.x2 && y >= item.y1 && y <= item.y2) return item.name
        }
        return null
      },
    }, {
      onHover: (target, clientX, clientY) => {
        hoverRef.current = target?.kind === 'node' ? target.node.id : null
        hoveredEdgeRef.current = target?.kind === 'edge' ? target.edge : null
        showTip(target, clientX, clientY)
        wake()
      },
      onLeave: () => {
        hoverRef.current = null
        hoveredEdgeRef.current = null
        showTip(null, 0, 0)
        wake()
      },
      onActivate: (node) => {
        propsRef.current.onActivate(node.id)
      },
      ...(propsRef.current.onGroupActivate === undefined
        ? {}
        : {
            onGroupActivate: (name: string) => {
              propsRef.current.onGroupActivate?.(name)
            },
          }),
      onDragStart: (id) => {
        draggingId = id
        propsRef.current.layout.pin(id)
        wake()
      },
      onDragMove: (point) => {
        if (draggingId === null) return
        propsRef.current.layout.movePin(draggingId, point.x, point.y, point.z)
        wake()
      },
      onDragEnd: () => {
        if (draggingId !== null) propsRef.current.layout.unpin(draggingId)
        draggingId = null
        wake()
      },
      onOrbit: (dx, dy) => propsRef.current.camera.orbit(dx, dy),
      onPan: (dx, dy) => propsRef.current.camera.panBy(dx, dy),
      onZoom: (factor, sx, sy) => propsRef.current.camera.zoomAtPoint(factor, sx, sy),
      onWake: wake,
    })

    const onContextLost = (event: Event): void => {
      event.preventDefault()
    }
    canvas.addEventListener('webglcontextlost', onContextLost)

    sizeCanvas()
    const observer = new ResizeObserver(() => {
      sizeCanvas()
      wake()
    })
    observer.observe(wrap)
    wake()

    return () => {
      propsRef.current.wakeRef.current = () => {}
      running = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      detachInput()
      canvas.removeEventListener('webglcontextlost', onContextLost)
      sceneRef.current = null
      scene.dispose()
    }
  }, [])

  // 节点集、选中、主题变化后必须重画一次（循环此时可能已休眠）。
  useEffect(() => {
    props.wakeRef.current()
  }, [props.layout.signature, props.selectedId, props.palette, props.edges, props.visibleIds, props.wakeRef])

  // 调色板变化：重新解析 CSS 颜色（引用比较，不随每帧变化）。
  useEffect(() => {
    sceneRef.current?.setPalette(props.palette)
    props.wakeRef.current()
  }, [props.palette, props.wakeRef])

  return (
    <div className="bc-graph-canvas-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="bc-graph-canvas"
        aria-label="神经图谱画布"
        role="img"
      />
      <canvas ref={labelRef} className="bc-graph-labels" aria-hidden="true" />
      <div className="bc-graph-tooltip" ref={tipRef} data-visible="false" aria-hidden="true">
        <span className="bc-graph-tooltip-title" ref={tipTitleRef} />
        <span className="bc-graph-tooltip-meta" ref={tipMetaRef} />
      </div>
      <div className="bc-graph-hint">{props.hint}</div>
      {failed !== null && <div className="bc-graph-overlay"><span>{failed}</span></div>}
    </div>
  )
}
