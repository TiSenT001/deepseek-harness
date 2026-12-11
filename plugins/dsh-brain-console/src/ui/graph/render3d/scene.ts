/**
 * 三维场景：节点合批为 `Points`（着色器画圆点并按掌握度画亮核），
 * 边用 `LineSegments2`（屏幕空间粗线）按宽度分桶绘制，方向性关系额外画箭头。
 * 每帧只写动态缓冲，不新建几何体；颜色与宽度按关系类型、权重、层级与悬停状态刷新。
 */
import * as THREE from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import type { GraphEdge } from '../api.ts'
import type { SimNode } from '../layout/simulation.ts'
import {
  FOV_DEG, NEAR, FAR, cameraPosition, forwardOf, pixelScale, upOf,
  type OrbitCamera, type Viewport,
} from '../orbit.ts'
import type { GraphPalette } from '../render/palette.ts'
import type { GraphDisplay } from '../settings.ts'
import { relationColor, relationDirected, typeColor } from '../theme.ts'

/** 一帧实际绘制的数量，供画布 data-* 探针读取。 */
export interface SceneStats {
  nodes: number
  edges: number
}

/** 连线最小/最大屏幕宽度（CSS 像素），按权重插值；深色背景下保持纤细可读。 */
const EDGE_MIN_WIDTH = 0.3
const EDGE_MAX_WIDTH = 0.95
/** 高亮时线宽放大倍数。 */
const EDGE_HIGHLIGHT_SCALE = 1.25
/** `Line2` 只支持单一材质线宽，按目标宽度分桶，每桶一个对象。 */
const EDGE_WIDTH_BUCKETS = 5
/** 分桶覆盖的宽度上限（含高亮放大）。 */
const EDGE_MAX_BUCKET_WIDTH = EDGE_MAX_WIDTH * EDGE_HIGHLIGHT_SCALE
/** 箭头长度与半宽（CSS 像素）。 */
const ARROW_LENGTH = 5
const ARROW_HALF_WIDTH = 2.2

/** 节点着色器：按深度衰减点大小，并按掌握度画亮核。 */
const NODE_VERTEX = `
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
attribute float aMastery;
uniform float uScale;
uniform float uMaxSize;
uniform float uNear;
uniform float uFar;
uniform float uTime;
uniform float uDrift;
varying vec3 vColor;
varying float vAlpha;
varying float vMastery;
vec3 driftOffset(vec3 p) {
  float amp = uDrift * 18.0;
  return vec3(
    sin(uTime * 0.45 + p.y * 0.01 + p.z * 0.013),
    cos(uTime * 0.37 + p.x * 0.011 + p.z * 0.009),
    sin(uTime * 0.52 + p.x * 0.012 + p.y * 0.01)
  ) * amp;
}
void main() {
  vColor = aColor;
  vMastery = aMastery;
  vec3 pos = position + driftOffset(position);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float depth = max(0.1, -mv.z);
  gl_PointSize = clamp(aSize * uScale / depth, 2.0, uMaxSize);
  float fade = mix(0.5, 1.0, clamp((uFar - depth) / max(1.0, uFar - uNear), 0.0, 1.0));
  vAlpha = aAlpha * fade;
  gl_Position = projectionMatrix * mv;
}
`

const NODE_FRAGMENT = `
varying vec3 vColor;
varying float vAlpha;
varying float vMastery;
void main() {
  vec2 offset = gl_PointCoord - vec2(0.5);
  float radius2 = dot(offset, offset);
  if (radius2 > 0.25) discard;
  float edge = smoothstep(0.25, 0.16, radius2);
  vec3 color = vColor;
  if (vMastery >= 0.0) {
    // 亮核半径随掌握度增长：一眼看出概念被掌握到什么程度。
    float coreRadius = mix(0.12, 0.46, clamp(vMastery, 0.0, 1.0));
    float core = 1.0 - smoothstep(coreRadius - 0.03, coreRadius + 0.03, sqrt(radius2));
    color = mix(color, vec3(1.0), core * 0.7);
  }
  gl_FragColor = vec4(color, vAlpha * edge);
}
`

/** 箭头着色器：与连线共用深度衰减。 */
const ARROW_VERTEX = `
attribute vec3 aColor;
attribute float aAlpha;
uniform float uNear;
uniform float uFar;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(0.1, -mv.z);
  float fade = mix(0.35, 1.0, clamp((uFar - depth) / max(1.0, uFar - uNear), 0.0, 1.0));
  vAlpha = aAlpha * fade;
  gl_Position = projectionMatrix * mv;
}
`

const ARROW_FRAGMENT = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(vColor, vAlpha);
}
`

/** 一条已解析的可见边：索引、样式与绘制参数。 */
interface EdgePair {
  a: number
  b: number
  edge: GraphEdge
  color: THREE.Color
  directed: boolean
  /** 层级带来的透明度系数。 */
  tierFactor: number
  /** 本帧不透明度（供箭头复用）。 */
  alpha: number
}

/** 一个宽度桶：共享同一材质线宽的一组线段。 */
interface EdgeBucket {
  object: LineSegments2
  geometry: LineSegmentsGeometry
  material: LineMaterial
  positions: Float32Array
  colors: Float32Array
  startAttr: THREE.InterleavedBufferAttribute
  colorAttr: THREE.InterleavedBufferAttribute
  /** 该桶代表的屏幕线宽（CSS 像素）。 */
  width: number
}

export class GraphScene3D {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV_DEG, 1, NEAR, FAR)
  private readonly driftTime = { value: 0 }
  private readonly driftAmount = { value: 0 }
  private readonly nodeGeometry = new THREE.BufferGeometry()
  private readonly arrowGeometry = new THREE.BufferGeometry()
  /** 悬停/选中的光晕：最多两个点，画在节点下面。 */
  private readonly haloGeometry = new THREE.BufferGeometry()
  private readonly nodeMaterial: THREE.ShaderMaterial
  private readonly arrowMaterial: THREE.ShaderMaterial
  private readonly points: THREE.Points
  private readonly arrows: THREE.Mesh
  private readonly halos: THREE.Points
  /** 按宽度分桶的连线对象。 */
  private edgeBuckets: EdgeBucket[] = []
  private nodes: readonly SimNode[] = []
  private edges: readonly GraphEdge[] = []
  private lastVisible: ReadonlySet<string> | null = null
  private indexOf = new Map<string, number>()
  private edgePairs: EdgePair[] = []
  /** 每个箭头对应的边序号。 */
  private arrowPairs: number[] = []
  private masteryMax = 0
  private nodeColor = new Float32Array(0)
  private nodeAlpha = new Float32Array(0)
  private nodeSize = new Float32Array(0)
  private nodeMastery = new Float32Array(0)
  private arrowPosition = new Float32Array(0)
  private arrowColor = new Float32Array(0)
  private arrowAlpha = new Float32Array(0)
  private readonly colors: {
    edgeActive: THREE.Color
    nodeActive: THREE.Color
    ring: THREE.Color
  } = {
    edgeActive: new THREE.Color('#4d6bfe'),
    nodeActive: new THREE.Color('#7aa2ff'),
    ring: new THREE.Color('#e8e8ea'),
  }
  /** 关系类型 → 场景颜色；主题切换不改变关系配色，只缓存解析结果。 */
  private readonly relationColors = new Map<string, THREE.Color>()
  private disposed = false
  /** 当前节点缓冲容量；-1 表示尚未分配。 */
  private nodeCapacity = -1
  /** 边缓冲需要重写：几何重建、节点移动或悬停/主题变化时置位。 */
  private edgeDirty = true
  private lastHoveredId: string | null = null
  private lastHoveredEdge: GraphEdge | null = null
  private lastLinkOpacity = Number.NaN
  /** 上一帧写边缓冲的时刻：仿真期间最多每 140ms 重写一次，避免 2.4 万条边逐帧搬运。 */
  private lastEdgeWrite = 0

  /**
   * @param canvas - 承载 WebGL 的 canvas
   */
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(0x000000, 0)
    // 远景雾把背半球的长边压回底色：边是屏幕空间扁带，没有深度遮挡，
    // 不淡出时前后两层会叠成“扁平薄片”。
    this.scene.fog = new THREE.Fog(0x1b1b20, 1, 2)

    this.nodeMaterial = new THREE.ShaderMaterial({
      vertexShader: NODE_VERTEX,
      fragmentShader: NODE_FRAGMENT,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      uniforms: {
        uScale: { value: 1 },
        uMaxSize: { value: 44 },
        uNear: { value: 1 },
        uFar: { value: 2 },
        uTime: this.driftTime,
        uDrift: this.driftAmount,
      },
    })
    this.arrowMaterial = new THREE.ShaderMaterial({
      vertexShader: ARROW_VERTEX,
      fragmentShader: ARROW_FRAGMENT,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uNear: { value: 1 },
        uFar: { value: 2 },
      },
    })

    this.points = new THREE.Points(this.nodeGeometry, this.nodeMaterial)
    this.points.frustumCulled = false
    this.points.renderOrder = 2
    this.arrows = new THREE.Mesh(this.arrowGeometry, this.arrowMaterial)
    this.arrows.frustumCulled = false
    this.arrows.renderOrder = 0
    this.haloGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    this.haloGeometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(6), 3))
    this.haloGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(2), 1))
    this.haloGeometry.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(2), 1))
    this.halos = new THREE.Points(this.haloGeometry, this.nodeMaterial)
    this.halos.frustumCulled = false
    this.halos.renderOrder = 1
    this.scene.add(this.arrows, this.halos, this.points)
  }

  /**
   * 更新主题色；只在调色板引用变化时调用，避免每帧解析 CSS 颜色。
   * @param palette - 当前主题调色板
   */
  setPalette(palette: GraphPalette): void {
    this.colors.edgeActive.setStyle(palette.edgeActive)
    this.colors.nodeActive.setStyle(palette.nodeActive)
    this.colors.ring.setStyle(palette.ring)
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.setStyle(palette.bg)
    this.edgeDirty = true
  }

  /** 更新画布尺寸与像素比。 */
  resize(width: number, height: number, dpr: number): void {
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false)
    const physicalWidth = Math.max(1, width * dpr)
    const physicalHeight = Math.max(1, height * dpr)
    for (const bucket of this.edgeBuckets) {
      bucket.material.resolution.set(physicalWidth, physicalHeight)
      bucket.material.linewidth = bucket.width * dpr
    }
  }

  /**
   * 同步图数据：节点数量或边集变化时重建缓冲。
   * @param nodes - 全部布局节点（含被筛选隐藏的）
   * @param edges - 当前可见边
   * @param visible - 可见节点 id
   */
  sync(nodes: readonly SimNode[], edges: readonly GraphEdge[], visible: ReadonlySet<string>): void {
    if (nodes !== this.nodes) {
      this.nodes = nodes
      this.indexOf = new Map(nodes.map((node, index) => [node.id, index]))
      // 节点集换了，边索引必须重算（即使数量相同）。
      this.lastVisible = null
      this.masteryMax = 0
      for (const node of nodes) {
        if (typeof node.mastery === 'number' && node.mastery > this.masteryMax) this.masteryMax = node.mastery
      }
    }
    if (nodes.length !== this.nodeCapacity) this.allocateNodes(nodes.length)
    if (edges !== this.edges || visible !== this.lastVisible) {
      this.edges = edges
      this.lastVisible = visible
      this.rebuildEdges(visible)
    }
  }

  /**
   * 绘制一帧。
   * @param view - 视口（CSS 像素）
   * @param camera - 轨道相机
   * @param hoveredId - 悬停节点
   * @param selectedId - 选中节点
   * @param hoveredEdge - 悬停边
   * @param display - 显示参数
   * @returns 实际绘制的节点与边数量
   */
  /** 收敛后由 GPU 顶点着色器做低幅漂移，避免 CPU 逐帧改写坐标。 */
  setDrift(enabled: boolean): void {
    this.driftAmount.value = enabled ? 1 : 0
  }

  render(
    view: Viewport,
    camera: OrbitCamera,
    hoveredId: string | null,
    selectedId: string | null,
    hoveredEdge: GraphEdge | null,
    display: GraphDisplay,
  ): SceneStats {
    if (this.disposed) return { nodes: 0, edges: 0 }
    const nodes = this.nodes
    const indexOf = this.indexOf
    const hoveredIndex = hoveredId === null ? -1 : (indexOf.get(hoveredId) ?? -1)
    const neighbours = hoveredIndex >= 0 ? this.neighboursOf(nodes[hoveredIndex]!.id) : null
    const visible = this.lastVisible ?? new Set<string>()

    const position = this.nodeGeometry.getAttribute('position') as THREE.BufferAttribute
    const positions = position.array as Float32Array
    let drawnNodes = 0
    let moved = false
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index]!
      const base = index * 3
      if (positions[base] !== node.x || positions[base + 1] !== node.y || positions[base + 2] !== node.z) moved = true
      positions[base] = node.x
      positions[base + 1] = node.y
      positions[base + 2] = node.z
      const hidden = !visible.has(node.id)
      if (hidden) {
        this.nodeAlpha[index] = 0
      } else {
        drawnNodes += 1
        const faded = neighbours !== null && !neighbours.has(node.id)
        this.nodeAlpha[index] = faded ? 0.16 : 1
        const active = index === hoveredIndex || node.id === selectedId
        const color = active ? this.colors.nodeActive : this.typeColorOf(node.type)
        this.nodeColor[base] = color.r
        this.nodeColor[base + 1] = color.g
        this.nodeColor[base + 2] = color.b
        this.nodeSize[index] = node.radius * 2 * display.nodeScale
      }
      this.nodeMastery[index] = typeof node.mastery === 'number' && this.masteryMax > 0
        ? Math.min(1, node.mastery / this.masteryMax)
        : -1
    }
    position.needsUpdate = true
    this.uploadNodeAttributes()
    this.updateHalos(hoveredIndex, selectedId, visible, display)

    const dpr = this.renderer.getPixelRatio()
    const eye = cameraPosition(camera)
    const forward = forwardOf(camera)

    // 相机旋转/缩放不影响边的世界坐标，只在几何、坐标或高亮变化时重写缓冲。
    const styleChanged = hoveredId !== this.lastHoveredId
      || hoveredEdge !== this.lastHoveredEdge
      || display.linkOpacity !== this.lastLinkOpacity
    const now = performance.now()
    const edgeWriteDue = now - this.lastEdgeWrite > 140
    if (this.edgeDirty || styleChanged || (moved && edgeWriteDue)) {
      this.writeEdgeBuffers(nodes, neighbours, hoveredEdge, display, dpr)
      this.edgeDirty = false
      this.lastEdgeWrite = now
      this.lastHoveredId = hoveredId
      this.lastHoveredEdge = hoveredEdge
      this.lastLinkOpacity = display.linkOpacity
    }

    this.updateArrows(eye, forward, view, hoveredEdge, neighbours)

    const up = upOf(camera)
    this.camera.position.set(eye.x, eye.y, eye.z)
    this.camera.up.set(up.x, up.y, up.z)
    this.camera.lookAt(camera.target.x, camera.target.y, camera.target.z)
    this.camera.aspect = Math.max(0.1, view.width / Math.max(1, view.height))
    this.camera.fov = FOV_DEG
    this.camera.near = NEAR
    this.camera.far = Math.max(FAR, camera.distance * 4)
    this.camera.updateProjectionMatrix()

    this.nodeMaterial.uniforms.uScale!.value = pixelScale(view) * dpr
    this.nodeMaterial.uniforms.uMaxSize!.value = 44 * dpr
    const near = Math.max(NEAR, camera.distance * 0.15)
    const far = camera.distance * 2.4
    // 景深：前半段保持原色，越靠背半球越接近底色。
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = camera.distance * 0.55
      this.scene.fog.far = camera.distance * 1.55
    }
    this.nodeMaterial.uniforms.uNear!.value = near
    this.nodeMaterial.uniforms.uFar!.value = far
    this.arrowMaterial.uniforms.uNear!.value = near
    this.arrowMaterial.uniforms.uFar!.value = far

    this.driftTime.value = performance.now() / 1000
    this.renderer.render(this.scene, this.camera)
    return { nodes: drawnNodes, edges: this.edgePairs.length }
  }

  /** 释放 WebGL 资源。 */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.nodeGeometry.dispose()
    this.arrowGeometry.dispose()
    this.haloGeometry.dispose()
    this.nodeMaterial.dispose()
    this.arrowMaterial.dispose()
    for (const bucket of this.edgeBuckets) {
      this.scene.remove(bucket.object)
      bucket.geometry.dispose()
      bucket.material.dispose()
    }
    this.edgeBuckets = []
    this.renderer.dispose()
  }

  private allocateNodes(count: number): void {
    this.nodeCapacity = count
    this.nodeColor = new Float32Array(count * 3)
    this.nodeAlpha = new Float32Array(count)
    this.nodeSize = new Float32Array(count)
    this.nodeMastery = new Float32Array(count)
    this.nodeGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage))
    this.nodeGeometry.setAttribute('aColor', new THREE.BufferAttribute(this.nodeColor, 3).setUsage(THREE.DynamicDrawUsage))
    this.nodeGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.nodeAlpha, 1).setUsage(THREE.DynamicDrawUsage))
    this.nodeGeometry.setAttribute('aSize', new THREE.BufferAttribute(this.nodeSize, 1).setUsage(THREE.DynamicDrawUsage))
    this.nodeGeometry.setAttribute('aMastery', new THREE.BufferAttribute(this.nodeMastery, 1).setUsage(THREE.DynamicDrawUsage))
    this.edges = []
    this.lastVisible = null
    this.edgeDirty = true
  }

  private rebuildEdges(visible: ReadonlySet<string>): void {
    this.edgeDirty = true
    this.edgePairs = []
    this.arrowPairs = []
    for (const edge of this.edges) {
      const a = this.indexOf.get(edge.source)
      const b = this.indexOf.get(edge.target)
      if (a === undefined || b === undefined || a === b) continue
      if (!visible.has(edge.source) || !visible.has(edge.target)) continue
      const pairIndex = this.edgePairs.length
      this.edgePairs.push({
        a,
        b,
        edge,
        color: this.relationColorOf(edge),
        directed: relationDirected(edge.type),
        tierFactor: tierFactorOf(edge.tier),
        alpha: 1,
      })
      // Obsidian 风格不画方向箭头；方向在悬停提示与右侧关联边列表里显示。
    }

    // 重建宽度桶：每桶容量按当前边总数预留（最坏情况全部落入同一桶）。
    for (const bucket of this.edgeBuckets) {
      this.scene.remove(bucket.object)
      bucket.geometry.dispose()
      bucket.material.dispose()
    }
    this.edgeBuckets = []
    const capacity = this.edgePairs.length
    const dpr = this.renderer.getPixelRatio()
    for (let i = 0; i < EDGE_WIDTH_BUCKETS; i += 1) {
      const width = EDGE_MIN_WIDTH + (EDGE_MAX_BUCKET_WIDTH - EDGE_MIN_WIDTH) * (i + 0.5) / EDGE_WIDTH_BUCKETS
      this.edgeBuckets.push(this.createEdgeBucket(width, capacity, dpr))
    }

    const arrows = this.arrowPairs.length
    this.arrowPosition = new Float32Array(arrows * 9)
    this.arrowColor = new Float32Array(arrows * 9)
    this.arrowAlpha = new Float32Array(arrows * 3)
    this.arrowGeometry.dispose()
    this.arrowGeometry.setAttribute('position', new THREE.BufferAttribute(this.arrowPosition, 3).setUsage(THREE.DynamicDrawUsage))
    this.arrowGeometry.setAttribute('aColor', new THREE.BufferAttribute(this.arrowColor, 3).setUsage(THREE.DynamicDrawUsage))
    this.arrowGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.arrowAlpha, 1).setUsage(THREE.DynamicDrawUsage))
    this.arrowGeometry.setDrawRange(0, arrows * 3)
  }

  /** 新建一个宽度桶并加入场景。 */
  private createEdgeBucket(width: number, capacity: number, dpr: number): EdgeBucket {
    const geometry = new LineSegmentsGeometry()
    const positions = new Float32Array(capacity * 6)
    const colors = new Float32Array(capacity * 6)
    geometry.setPositions(positions)
    geometry.setColors(colors)
    geometry.instanceCount = 0
    const material = new LineMaterial({
      linewidth: width * dpr,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthTest: true,
      depthWrite: false,
      fog: true,
    })
    material.resolution.set(1, 1)
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.driftTime
      shader.uniforms.uDrift = this.driftAmount
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uDrift;
vec3 driftOffset(vec3 p) {
  float amp = uDrift * 18.0;
  return vec3(
    sin(uTime * 0.45 + p.y * 0.01 + p.z * 0.013),
    cos(uTime * 0.37 + p.x * 0.011 + p.z * 0.009),
    sin(uTime * 0.52 + p.x * 0.012 + p.y * 0.01)
  ) * amp;
}`,
        )
        .replace(
          'vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );',
          'vec3 ds = driftOffset(instanceStart); vec4 start = modelViewMatrix * vec4( instanceStart + ds, 1.0 );',
        )
        .replace(
          'vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );',
          'vec3 de = driftOffset(instanceEnd); vec4 end = modelViewMatrix * vec4( instanceEnd + de, 1.0 );',
        )
    }
    const object = new LineSegments2(geometry, material)
    object.frustumCulled = false
    object.renderOrder = 0
    this.scene.add(object)
    const startAttr = geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute
    const colorAttr = geometry.getAttribute('instanceColorStart') as THREE.InterleavedBufferAttribute
    return { object, geometry, material, positions, colors, startAttr, colorAttr, width }
  }

  /** 把当前帧的边端点、颜色按宽度写回各桶缓冲。 */
  private writeEdgeBuffers(
    nodes: readonly SimNode[],
    neighbours: Set<string> | null,
    hoveredEdge: GraphEdge | null,
    display: GraphDisplay,
    dpr: number,
  ): void {
    const dim = neighbours !== null ? 0.08 : 1
    const linkAlpha = Math.min(1, display.linkOpacity * 2)
    const cursors = new Array<number>(this.edgeBuckets.length)
    for (let i = 0; i < cursors.length; i += 1) cursors[i] = 0
    const pairs = this.edgePairs
    for (let index = 0; index < pairs.length; index += 1) {
      const pair = pairs[index]!
      const from = nodes[pair.a]!
      const to = nodes[pair.b]!
      const highlighted = hoveredEdge === pair.edge
        || (neighbours !== null && neighbours.has(from.id) && neighbours.has(to.id))
      const weight = Math.min(1, Math.max(0, pair.edge.weight))
      const baseWidth = EDGE_MIN_WIDTH + (EDGE_MAX_WIDTH - EDGE_MIN_WIDTH) * Math.pow(weight, 0.7)
      const targetWidth = highlighted ? baseWidth * EDGE_HIGHLIGHT_SCALE : baseWidth
      const bucketIndex = this.bucketIndexOf(targetWidth)
      const bucket = this.edgeBuckets[bucketIndex]!
      const cursor = cursors[bucketIndex]!
      const pBase = cursor * 6
      bucket.positions[pBase] = from.x
      bucket.positions[pBase + 1] = from.y
      bucket.positions[pBase + 2] = from.z
      bucket.positions[pBase + 3] = to.x
      bucket.positions[pBase + 4] = to.y
      bucket.positions[pBase + 5] = to.z
      const source = highlighted ? this.colors.edgeActive : pair.color
      // 深色背景下保留亮度下限，但整体压低：全量边只做背景结构，不抢节点。
      const weightLift = 0.5 + 0.2 * weight
      const tierLift = 0.65 + 0.15 * pair.tierFactor
      const radialFade = highlighted
        ? 1
        : 1 - 0.65 * Math.min(1, (Math.hypot(from.x, from.y, from.z) + Math.hypot(to.x, to.y, to.z)) / 2 / 1920)
      const brightness = highlighted ? 1 : Math.min(1, weightLift * tierLift * radialFade)
      const fade = highlighted ? 1 : dim
      const cBase = cursor * 6
      bucket.colors[cBase] = source.r * brightness * fade
      bucket.colors[cBase + 1] = source.g * brightness * fade
      bucket.colors[cBase + 2] = source.b * brightness * fade
      bucket.colors[cBase + 3] = bucket.colors[cBase]!
      bucket.colors[cBase + 4] = bucket.colors[cBase + 1]!
      bucket.colors[cBase + 5] = bucket.colors[cBase + 2]!
      pair.alpha = highlighted ? 1 : Math.min(1, brightness * linkAlpha)
      cursors[bucketIndex] = cursor + 1
    }
    for (let b = 0; b < this.edgeBuckets.length; b += 1) {
      const bucket = this.edgeBuckets[b]!
      const count = cursors[b]!
      bucket.geometry.instanceCount = count
      bucket.material.opacity = linkAlpha
      bucket.material.linewidth = bucket.width * dpr
      if (count > 0) {
        bucket.startAttr.needsUpdate = true
        bucket.colorAttr.needsUpdate = true
      }
    }
  }

  /** 目标宽度 → 桶序号。 */
  private bucketIndexOf(width: number): number {
    const normalized = (width - EDGE_MIN_WIDTH) / (EDGE_MAX_BUCKET_WIDTH - EDGE_MIN_WIDTH)
    const index = Math.floor(normalized * EDGE_WIDTH_BUCKETS)
    return Math.min(EDGE_WIDTH_BUCKETS - 1, Math.max(0, index))
  }

  private uploadNodeAttributes(): void {
    const color = this.nodeGeometry.getAttribute('aColor') as THREE.BufferAttribute
    const alpha = this.nodeGeometry.getAttribute('aAlpha') as THREE.BufferAttribute
    const size = this.nodeGeometry.getAttribute('aSize') as THREE.BufferAttribute
    const mastery = this.nodeGeometry.getAttribute('aMastery') as THREE.BufferAttribute
    color.needsUpdate = true
    alpha.needsUpdate = true
    size.needsUpdate = true
    mastery.needsUpdate = true
  }

  /** 在所有方向性边的终点前画一个三角箭头，长度按屏幕像素折算到世界单位。 */
  private updateArrows(
    eye: { x: number; y: number; z: number },
    forward: { x: number; y: number; z: number },
    view: Viewport,
    hoveredEdge: GraphEdge | null,
    neighbours: Set<string> | null,
  ): void {
    const position = this.arrowGeometry.getAttribute('position') as THREE.BufferAttribute
    const color = this.arrowGeometry.getAttribute('aColor') as THREE.BufferAttribute
    const alpha = this.arrowGeometry.getAttribute('aAlpha') as THREE.BufferAttribute
    const positions = position.array as Float32Array
    const colors = color.array as Float32Array
    const alphas = alpha.array as Float32Array
    const scale = pixelScale(view)
    const nodes = this.nodes
    for (let slot = 0; slot < this.arrowPairs.length; slot += 1) {
      const pair = this.edgePairs[this.arrowPairs[slot]!]!
      const from = nodes[pair.a]!
      const to = nodes[pair.b]!
      const dx = to.x - from.x
      const dy = to.y - from.y
      const dz = to.z - from.z
      const length = Math.hypot(dx, dy, dz) || 1
      const ux = dx / length
      const uy = dy / length
      const uz = dz / length
      const depth = Math.max(0.1, (to.x - eye.x) * forward.x + (to.y - eye.y) * forward.y + (to.z - eye.z) * forward.z)
      const worldPerPixel = depth / Math.max(1, scale)
      const highlighted = hoveredEdge === pair.edge
        || (neighbours !== null && neighbours.has(from.id) && neighbours.has(to.id))
      const tipDistance = to.radius + 3 * worldPerPixel
      const tipX = to.x - ux * tipDistance
      const tipY = to.y - uy * tipDistance
      const tipZ = to.z - uz * tipDistance
      // 向量大小：箭头长度与宽度随权重缩放，高亮再放大，方向与大小一眼可读。
      const edgeWeight = Math.min(1, Math.max(0, pair.edge.weight))
      const arrowMagnitude = highlighted ? 1.3 : 0.65 + 0.6 * edgeWeight
      const lengthWorld = ARROW_LENGTH * arrowMagnitude * worldPerPixel
      const baseX = tipX - ux * lengthWorld
      const baseY = tipY - uy * lengthWorld
      const baseZ = tipZ - uz * lengthWorld
      // 屏幕朝向的横向轴：边方向与视线方向的叉积；接近平行时退回相机上方向。
      let px = uy * forward.z - uz * forward.y
      let py = uz * forward.x - ux * forward.z
      let pz = ux * forward.y - uy * forward.x
      const perpLength = Math.hypot(px, py, pz)
      if (perpLength < 1e-4) {
        px = 0
        py = 1
        pz = 0
      } else {
        px /= perpLength
        py /= perpLength
        pz /= perpLength
      }
      const halfWidth = ARROW_HALF_WIDTH * arrowMagnitude * worldPerPixel
      const tint = highlighted ? this.colors.edgeActive : pair.color
      const arrowAlpha = Math.min(1, (highlighted ? 1 : pair.alpha) * 1.15)
      const base = slot * 9
      positions[base] = tipX
      positions[base + 1] = tipY
      positions[base + 2] = tipZ
      positions[base + 3] = baseX + px * halfWidth
      positions[base + 4] = baseY + py * halfWidth
      positions[base + 5] = baseZ + pz * halfWidth
      positions[base + 6] = baseX - px * halfWidth
      positions[base + 7] = baseY - py * halfWidth
      positions[base + 8] = baseZ - pz * halfWidth
      for (let corner = 0; corner < 3; corner += 1) {
        colors[base + corner * 3] = tint.r
        colors[base + corner * 3 + 1] = tint.g
        colors[base + corner * 3 + 2] = tint.b
        alphas[slot * 3 + corner] = arrowAlpha
      }
    }
    position.needsUpdate = true
    color.needsUpdate = true
    alpha.needsUpdate = true
  }

  private typeColorOf(type: string): THREE.Color {
    const key = `node:${type}`
    const cached = this.relationColors.get(key)
    if (cached !== undefined) return cached
    const color = new THREE.Color(typeColor(type))
    this.relationColors.set(key, color)
    return color
  }

  private relationColorOf(edge: GraphEdge): THREE.Color {
    const key = `edge:${edge.type ?? ''}`
    const cached = this.relationColors.get(key)
    if (cached !== undefined) return cached
    // Obsidian 风格：关系色保留但大幅去饱和，整体读作灰阶细线。
    const color = new THREE.Color(relationColor(edge.type)).lerp(new THREE.Color('#9aa0aa'), 0.62)
    this.relationColors.set(key, color)
    return color
  }

  /** 更新选中/悬停节点的光晕（画在节点下层，露出一圈描边）。 */
  private updateHalos(
    hoveredIndex: number,
    selectedId: string | null,
    visible: ReadonlySet<string>,
    display: GraphDisplay,
  ): void {
    const selectedIndex = selectedId === null ? -1 : (this.indexOf.get(selectedId) ?? -1)
    const indices = [selectedIndex, hoveredIndex === selectedIndex ? -1 : hoveredIndex]
    const position = this.haloGeometry.getAttribute('position') as THREE.BufferAttribute
    const color = this.haloGeometry.getAttribute('aColor') as THREE.BufferAttribute
    const alpha = this.haloGeometry.getAttribute('aAlpha') as THREE.BufferAttribute
    const size = this.haloGeometry.getAttribute('aSize') as THREE.BufferAttribute
    const positions = position.array as Float32Array
    const colors = color.array as Float32Array
    const alphas = alpha.array as Float32Array
    const sizes = size.array as Float32Array
    for (let slot = 0; slot < 2; slot += 1) {
      const index = indices[slot] ?? -1
      const node = index < 0 ? undefined : this.nodes[index]
      if (node === undefined || !visible.has(node.id)) {
        alphas[slot] = 0
        sizes[slot] = 0
        continue
      }
      positions[slot * 3] = node.x
      positions[slot * 3 + 1] = node.y
      positions[slot * 3 + 2] = node.z
      colors[slot * 3] = this.colors.ring.r
      colors[slot * 3 + 1] = this.colors.ring.g
      colors[slot * 3 + 2] = this.colors.ring.b
      alphas[slot] = 0.85
      sizes[slot] = (node.radius * 2 + 10) * display.nodeScale
    }
    position.needsUpdate = true
    color.needsUpdate = true
    alpha.needsUpdate = true
    size.needsUpdate = true
  }

  /** 悬停节点及其一跳邻居。 */
  private neighboursOf(id: string): Set<string> {
    const set = new Set<string>([id])
    for (const edge of this.edges) {
      if (edge.source === id) set.add(edge.target)
      if (edge.target === id) set.add(edge.source)
    }
    return set
  }
}

/** 层级 → 透明度系数：核心层最实，外围层最淡。 */
function tierFactorOf(tier: string | null | undefined): number {
  if (tier === 'core') return 1
  if (tier === 'working') return 0.75
  if (tier === 'peripheral') return 0.55
  return 0.8
}
