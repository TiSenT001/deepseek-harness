/**
 * 三维轨道相机的动画与跟随：旋转/平移/缩放的目标值在这里阻尼收敛。
 * 不自己跑 rAF，由画布帧循环调用 {@link OrbitCameraApi.step}。
 */
import { useCallback, useRef, useState } from 'react'
import {
  cameraUsable, clampPitch, fitSphere, panBy, zoomAt, zoomRatio,
  type OrbitCamera, type Vec3, type Viewport,
} from './orbit.ts'

/** 每帧向目标值靠近的比例（16.7ms 基准）。 */
const EASE = 0.18
/** 取景时与目标值的收敛阈值（世界单位）。 */
const SETTLE = 0.5

/** 相机句柄。 */
export interface OrbitCameraApi {
  cameraRef: { current: OrbitCamera }
  viewRef: { current: Viewport }
  /** 两位小数的缩放倍率，供工具栏显示。 */
  zoom: number
  /** 推进一帧；返回是否仍在运动（运动期间帧循环不睡）。 */
  step: (deltaMs: number) => boolean
  /** 持续取景，直到仿真冷却且相机到位。 */
  fit: () => void
  /** 跟随某个节点，可同时抬升最小缩放倍率。 */
  focusOn: (id: string, minZoom?: number) => void
  /** 拖拽旋转（像素位移）。 */
  orbit: (dx: number, dy: number) => void
  /** 按屏幕像素平移。 */
  panBy: (dx: number, dy: number) => void
  /** 以屏幕点为中心缩放。 */
  zoomAtPoint: (factor: number, sx: number, sy: number) => void
  /** 以视口中心缩放。 */
  zoomBy: (factor: number) => void
  /** 取消取景与跟随，手动操作优先。 */
  cancelFollow: () => void
  /** 更新画布尺寸（CSS 像素）。 */
  setViewport: (width: number, height: number) => void
}

/**
 * 管理轨道相机。
 * @param positions - 每帧读取的节点坐标（取景用）
 * @param isCooling - 仿真是否仍在运动
 * @param findById - 按 id 读取节点坐标（跟随用）
 * @returns 相机状态与手势动作
 */
export function useOrbitCamera(
  positions: () => readonly Vec3[],
  isCooling: () => boolean,
  findById: (id: string) => Vec3 | undefined,
): OrbitCameraApi {
  const cameraRef = useRef<OrbitCamera>({
    target: { x: 0, y: 0, z: 0 },
    distance: 1200,
    yaw: 0.62,
    pitch: 0.34,
  })
  const viewRef = useRef<Viewport>({ width: 800, height: 520 })
  const targetRef = useRef<Vec3>({ x: 0, y: 0, z: 0 })
  const distanceRef = useRef(1200)
  const yawRef = useRef(0.62)
  const pitchRef = useRef(0.34)
  /** 取景时的距离，作为 1× 缩放基准。 */
  const referenceRef = useRef(1200)
  const fitRef = useRef(false)
  /** 正在跟随的节点 id 与最小缩放倍率。 */
  const followRef = useRef<{ id: string; minZoom: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const zoomLabelRef = useRef(1)

  const publishZoom = useCallback((camera: OrbitCamera): void => {
    const rounded = Math.round(zoomRatio(camera, referenceRef.current) * 100) / 100
    if (rounded !== zoomLabelRef.current) {
      zoomLabelRef.current = rounded
      setZoom(rounded)
    }
  }, [])

  const commit = useCallback((camera: OrbitCamera): void => {
    cameraRef.current = camera
    targetRef.current = camera.target
    distanceRef.current = camera.distance
    yawRef.current = camera.yaw
    pitchRef.current = camera.pitch
    publishZoom(camera)
  }, [publishZoom])

  const cancelFollow = useCallback((): void => {
    fitRef.current = false
    followRef.current = null
  }, [])

  const fit = useCallback((): void => {
    fitRef.current = true
    followRef.current = null
  }, [])

  const focusOn = useCallback((id: string, minZoom = 0): void => {
    fitRef.current = false
    followRef.current = { id, minZoom }
    const point = findById(id)
    if (point !== undefined) targetRef.current = { x: point.x, y: point.y, z: point.z }
    if (minZoom > 0) {
      distanceRef.current = Math.min(distanceRef.current, referenceRef.current / minZoom)
    }
  }, [findById])

  const orbit = useCallback((dx: number, dy: number): void => {
    fitRef.current = false
    followRef.current = null
    yawRef.current -= dx * 0.005
    pitchRef.current = clampPitch(pitchRef.current + dy * 0.005)
  }, [])

  const panByScreen = useCallback((dx: number, dy: number): void => {
    fitRef.current = false
    followRef.current = null
    const camera: OrbitCamera = {
      target: targetRef.current,
      distance: distanceRef.current,
      yaw: yawRef.current,
      pitch: pitchRef.current,
    }
    const next = panBy(camera, dx, dy, viewRef.current)
    targetRef.current = next.target
    // 平移直接落到当前相机，拖拽才跟手。
    cameraRef.current = next
  }, [])

  const zoomAtPoint = useCallback((factor: number, sx: number, sy: number): void => {
    fitRef.current = false
    followRef.current = null
    const next = zoomAt(cameraRef.current, factor, sx, sy, viewRef.current)
    if (!cameraUsable(next)) return
    commit(next)
  }, [commit])

  const zoomBy = useCallback((factor: number): void => {
    const view = viewRef.current
    zoomAtPoint(factor, view.width / 2, view.height / 2)
  }, [zoomAtPoint])

  const setViewport = useCallback((width: number, height: number): void => {
    viewRef.current = { width, height }
  }, [])

  const step = useCallback((deltaMs: number): boolean => {
    const view = viewRef.current
    if (fitRef.current) {
      const points = positions()
      if (points.length > 0) {
        const sphere = fitSphere(points, view)
        targetRef.current = sphere.target
        distanceRef.current = sphere.distance
        referenceRef.current = sphere.distance
      }
      if (!isCooling()) fitRef.current = false
    }
    const follow = followRef.current
    if (follow !== null) {
      const point = findById(follow.id)
      if (point === undefined) {
        followRef.current = null
      } else {
        targetRef.current = { x: point.x, y: point.y, z: point.z }
        if (follow.minZoom > 0) {
          distanceRef.current = Math.min(distanceRef.current, referenceRef.current / follow.minZoom)
        }
        if (!isCooling()) followRef.current = null
      }
    }

    const current = cameraRef.current
    const ease = Math.min(1, 1 - Math.pow(1 - EASE, Math.min(64, Math.max(1, deltaMs)) / 16.7))
    const target = targetRef.current
    const next: OrbitCamera = {
      target: {
        x: current.target.x + (target.x - current.target.x) * ease,
        y: current.target.y + (target.y - current.target.y) * ease,
        z: current.target.z + (target.z - current.target.z) * ease,
      },
      distance: current.distance + (distanceRef.current - current.distance) * ease,
      yaw: current.yaw + (yawRef.current - current.yaw) * ease,
      pitch: clampPitch(current.pitch + (pitchRef.current - current.pitch) * ease),
    }
    const moved = Math.abs(next.target.x - current.target.x) > 1e-4
      || Math.abs(next.target.y - current.target.y) > 1e-4
      || Math.abs(next.target.z - current.target.z) > 1e-4
      || Math.abs(next.distance - current.distance) > 1e-3
      || Math.abs(next.yaw - current.yaw) > 1e-5
      || Math.abs(next.pitch - current.pitch) > 1e-5
    if (moved) {
      cameraRef.current = next
      publishZoom(next)
    }
    const settling = fitRef.current
      || followRef.current !== null
      || Math.hypot(
        targetRef.current.x - next.target.x,
        targetRef.current.y - next.target.y,
        targetRef.current.z - next.target.z,
      ) > SETTLE
      || Math.abs(distanceRef.current - next.distance) > SETTLE
      || Math.abs(yawRef.current - next.yaw) > 1e-4
      || Math.abs(pitchRef.current - next.pitch) > 1e-4
    return moved || settling
  }, [findById, isCooling, positions, publishZoom])

  return {
    cameraRef,
    viewRef,
    zoom,
    step,
    fit,
    focusOn,
    orbit,
    panBy: panByScreen,
    zoomAtPoint,
    zoomBy,
    cancelFollow,
    setViewport,
  }
}
