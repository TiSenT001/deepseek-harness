/**
 * 三维轨道相机：目标点 + 球坐标 + 透视投影。全部是纯函数，方便单测。
 *
 * 相机始终看向 `target`，位置由 `distance` 与 `yaw` / `pitch` 决定；
 * 屏幕投影按垂直视场角换算，缩放锚定光标所在焦平面。
 */

/** 三维点。 */
export interface Vec3 {
  x: number
  y: number
  z: number
}

/** 轨道相机状态。 */
export interface OrbitCamera {
  target: Vec3
  /** 相机到目标点的距离（世界单位）。 */
  distance: number
  /** 水平角（弧度），绕 Y 轴。 */
  yaw: number
  /** 俯仰角（弧度），正值表示相机在上方。 */
  pitch: number
}

/** 视口尺寸（CSS 像素）。 */
export interface Viewport {
  width: number
  height: number
}

/** 投影结果：屏幕坐标、相机空间深度与「每世界单位多少像素」。 */
export interface ScreenPoint {
  x: number
  y: number
  depth: number
  /** 该深度下 1 世界单位对应的屏幕像素。 */
  scale: number
}

/** 垂直视场角（度）。 */
export const FOV_DEG = 50
/** 近裁剪面。 */
export const NEAR = 0.5
/** 远裁剪面。 */
export const FAR = 100000
/** 俯仰上限，避免万向锁。 */
export const MIN_PITCH = -1.45
export const MAX_PITCH = 1.45
/** 相机距离范围。 */
export const MIN_DISTANCE = 8
export const MAX_DISTANCE = 60000
/** 拖拽旋转灵敏度：每像素弧度。 */
const ROTATE_SPEED = 0.005

/** 俯仰角夹取。 */
export function clampPitch(pitch: number): number {
  return Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch))
}

/** 相机世界坐标。 */
export function cameraPosition(camera: OrbitCamera): Vec3 {
  const ring = Math.cos(camera.pitch) * camera.distance
  return {
    x: camera.target.x + ring * Math.sin(camera.yaw),
    y: camera.target.y + Math.sin(camera.pitch) * camera.distance,
    z: camera.target.z + ring * Math.cos(camera.yaw),
  }
}

/** 相机朝向（单位向量）。 */
export function forwardOf(camera: OrbitCamera): Vec3 {
  const ring = Math.cos(camera.pitch)
  return { x: -ring * Math.sin(camera.yaw), y: -Math.sin(camera.pitch), z: -ring * Math.cos(camera.yaw) }
}

/** 相机右方向（单位向量）。 */
export function rightOf(camera: OrbitCamera): Vec3 {
  const forward = forwardOf(camera)
  const length = Math.hypot(forward.z, forward.x) || 1
  return { x: -forward.z / length, y: 0, z: forward.x / length }
}

/** 相机上方向（单位向量）。 */
export function upOf(camera: OrbitCamera): Vec3 {
  const forward = forwardOf(camera)
  const right = rightOf(camera)
  return {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  }
}

/** 视口垂直半高对应的世界尺度换算系数：像素 = 世界尺寸 * scale / depth。 */
export function pixelScale(view: Viewport): number {
  return Math.max(1, view.height) / 2 / Math.tan((FOV_DEG * Math.PI) / 360)
}

/**
 * 世界坐标 → 屏幕坐标。
 * @param camera - 轨道相机
 * @param point - 世界坐标
 * @param view - 视口尺寸
 * @returns 投影结果；在相机背后时返回 null
 */
export function projectPoint(camera: OrbitCamera, point: Vec3, view: Viewport): ScreenPoint | null {
  const eye = cameraPosition(camera)
  const forward = forwardOf(camera)
  const right = rightOf(camera)
  const up = upOf(camera)
  const dx = point.x - eye.x
  const dy = point.y - eye.y
  const dz = point.z - eye.z
  const depth = dx * forward.x + dy * forward.y + dz * forward.z
  if (depth <= NEAR) return null
  const scale = pixelScale(view)
  return {
    x: view.width / 2 + ((dx * right.x + dz * right.z) / depth) * scale,
    y: view.height / 2 - ((dx * up.x + dy * up.y + dz * up.z) / depth) * scale,
    depth,
    scale: scale / depth,
  }
}

/** 屏幕坐标 → 世界射线（起点 + 单位方向）。 */
export function rayOf(
  camera: OrbitCamera,
  sx: number,
  sy: number,
  view: Viewport,
): { origin: Vec3; direction: Vec3 } {
  const forward = forwardOf(camera)
  const right = rightOf(camera)
  const up = upOf(camera)
  const scale = pixelScale(view)
  const u = (sx - view.width / 2) / scale
  const v = -(sy - view.height / 2) / scale
  const direction = {
    x: forward.x + right.x * u + up.x * v,
    y: forward.y + right.y * u + up.y * v,
    z: forward.z + right.z * u + up.z * v,
  }
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1
  return {
    origin: cameraPosition(camera),
    direction: { x: direction.x / length, y: direction.y / length, z: direction.z / length },
  }
}

/**
 * 屏幕坐标与指定平面求交。
 * @param camera - 轨道相机
 * @param sx - 屏幕 X（相对画布）
 * @param sy - 屏幕 Y（相对画布）
 * @param view - 视口尺寸
 * @param point - 平面上的点，默认相机目标点（焦平面）
 * @returns 世界坐标；射线与平面平行时返回 null
 */
export function screenToPlane(
  camera: OrbitCamera,
  sx: number,
  sy: number,
  view: Viewport,
  point: Vec3 = camera.target,
): Vec3 | null {
  const { origin, direction } = rayOf(camera, sx, sy, view)
  const normal = forwardOf(camera)
  const denominator = normal.x * direction.x + normal.y * direction.y + normal.z * direction.z
  if (Math.abs(denominator) < 1e-6) return null
  const offset = {
    x: point.x - origin.x,
    y: point.y - origin.y,
    z: point.z - origin.z,
  }
  const t = (normal.x * offset.x + normal.y * offset.y + normal.z * offset.z) / denominator
  return {
    x: origin.x + direction.x * t,
    y: origin.y + direction.y * t,
    z: origin.z + direction.z * t,
  }
}

/**
 * 拖拽旋转相机。
 * @param camera - 轨道相机
 * @param dx - 水平位移（像素）
 * @param dy - 垂直位移（像素）
 * @returns 新的相机状态
 */
export function orbitBy(camera: OrbitCamera, dx: number, dy: number): OrbitCamera {
  return {
    ...camera,
    yaw: camera.yaw - dx * ROTATE_SPEED,
    pitch: clampPitch(camera.pitch + dy * ROTATE_SPEED),
  }
}

/**
 * 按屏幕像素平移目标点（相机右手方向跟着鼠标走）。
 * @param camera - 轨道相机
 * @param dx - 水平位移（像素）
 * @param dy - 垂直位移（像素）
 * @param view - 视口尺寸
 * @returns 新的相机状态
 */
export function panBy(camera: OrbitCamera, dx: number, dy: number, view: Viewport): OrbitCamera {
  const wpp = (2 * camera.distance * Math.tan((FOV_DEG * Math.PI) / 360)) / Math.max(1, view.height)
  const right = rightOf(camera)
  const up = upOf(camera)
  const shift = {
    x: (-right.x * dx + up.x * dy) * wpp,
    y: (-right.y * dx + up.y * dy) * wpp,
    z: (-right.z * dx + up.z * dy) * wpp,
  }
  return {
    ...camera,
    target: {
      x: camera.target.x + shift.x,
      y: camera.target.y + shift.y,
      z: camera.target.z + shift.z,
    },
  }
}

/**
 * 以屏幕点为锚点缩放，光标下的焦平面点保持不动。
 * @param camera - 轨道相机
 * @param factor - 缩放倍率（>1 拉近）
 * @param sx - 屏幕 X
 * @param sy - 屏幕 Y
 * @param view - 视口尺寸
 * @returns 新的相机状态
 */
export function zoomAt(camera: OrbitCamera, factor: number, sx: number, sy: number, view: Viewport): OrbitCamera {
  const distance = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, camera.distance / factor))
  const next: OrbitCamera = { ...camera, distance }
  const before = screenToPlane(camera, sx, sy, view)
  if (before === null) return next
  const after = screenToPlane(next, sx, sy, view)
  if (after === null) return next
  return {
    ...next,
    target: {
      x: camera.target.x + (before.x - after.x),
      y: camera.target.y + (before.y - after.y),
      z: camera.target.z + (before.z - after.z),
    },
  }
}

/**
 * 按包围球取景：返回目标点与合适的相机距离（保留当前朝向）。
 * @param points - 参与取景的点
 * @param view - 视口尺寸
 * @param padding - 边距倍率，默认 1.2
 * @returns 目标点与距离
 */
export function fitSphere(
  points: readonly Vec3[],
  view: Viewport,
  padding = 1.2,
): { target: Vec3; distance: number } {
  if (points.length === 0) {
    return { target: { x: 0, y: 0, z: 0 }, distance: 1200 }
  }
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    minZ = Math.min(minZ, point.z)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
    maxZ = Math.max(maxZ, point.z)
  }
  const target = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 }
  const distances: number[] = []
  for (const point of points) {
    distances.push(Math.hypot(point.x - target.x, point.y - target.y, point.z - target.z))
  }
  distances.sort((left, right) => left - right)
  // 极少数离群点不该把视野拉得太远：大图取 98 分位，小图取最大值。
  const index = distances.length > 40
    ? Math.min(distances.length - 1, Math.floor(distances.length * 0.98))
    : distances.length - 1
  const radius = Math.max(1, distances[index] ?? 1)
  const halfFov = (FOV_DEG * Math.PI) / 360
  const aspect = Math.max(0.2, view.width / Math.max(1, view.height))
  const distance = (radius / Math.sin(halfFov)) * padding / Math.min(1, aspect)
  return { target, distance: Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance)) }
}

/** 相机数值有效（防止 NaN 进入渲染）。 */
export function cameraUsable(camera: OrbitCamera): boolean {
  return Number.isFinite(camera.target.x)
    && Number.isFinite(camera.target.y)
    && Number.isFinite(camera.target.z)
    && Number.isFinite(camera.distance)
    && camera.distance > 0
    && Number.isFinite(camera.yaw)
    && Number.isFinite(camera.pitch)
}

/**
 * 缩放倍率：以取景距离为 1×，靠近变大。
 * @param camera - 轨道相机
 * @param reference - 取景时的相机距离
 * @returns 展示用的缩放倍率
 */
export function zoomRatio(camera: OrbitCamera, reference: number): number {
  const base = reference > 0 ? reference : camera.distance
  return Math.min(20, Math.max(0.02, base / Math.max(MIN_DISTANCE, camera.distance)))
}
