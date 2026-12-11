import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MAX_PITCH, cameraUsable, fitSphere, orbitBy, panBy, projectPoint,
  screenToPlane, zoomAt, zoomRatio, type OrbitCamera,
} from '../../src/ui/graph/orbit.ts'

const view = { width: 200, height: 100 }

const camera = (over: Partial<OrbitCamera> = {}): OrbitCamera => ({
  target: { x: 10, y: -4, z: 3 },
  distance: 500,
  yaw: 0.6,
  pitch: 0.3,
  ...over,
})

test('目标点投影到屏幕中心', () => {
  const current = camera()
  const projected = projectPoint(current, current.target, view)
  assert.ok(projected !== null)
  assert.ok(Math.abs(projected.x - view.width / 2) < 1e-6)
  assert.ok(Math.abs(projected.y - view.height / 2) < 1e-6)
  assert.ok(Math.abs(projected.depth - current.distance) < 1e-6)
})

test('焦平面反投影与投影互逆', () => {
  const current = camera()
  const world = screenToPlane(current, 150, 30, view)
  assert.ok(world !== null)
  const screen = projectPoint(current, world, view)
  assert.ok(screen !== null)
  assert.ok(Math.abs(screen.x - 150) < 1e-6)
  assert.ok(Math.abs(screen.y - 30) < 1e-6)
})

test('以光标为锚点缩放保持焦平面点不动', () => {
  const current = camera()
  const anchor = screenToPlane(current, 150, 30, view)
  assert.ok(anchor !== null)
  const zoomed = zoomAt(current, 2, 150, 30, view)
  assert.ok(zoomed.distance < current.distance)
  const screen = projectPoint(zoomed, anchor, view)
  assert.ok(screen !== null)
  assert.ok(Math.abs(screen.x - 150) < 1e-6)
  assert.ok(Math.abs(screen.y - 30) < 1e-6)
})

test('panBy 把目标点沿相机右方向与上方向移动', () => {
  const flat = camera({ yaw: 0, pitch: 0, target: { x: 0, y: 0, z: 0 } })
  const right = panBy(flat, 10, 0, view)
  assert.ok(right.target.x < 0)
  assert.equal(right.target.y, 0)
  const up = panBy(flat, 0, 10, view)
  assert.ok(up.target.y > 0)
})

test('fitSphere 居中以 98 分位半径取景', () => {
  const points = [
    { x: -100, y: -50, z: -40 },
    { x: 100, y: 50, z: 40 },
    { x: 0, y: 0, z: 0 },
  ]
  const fit = fitSphere(points, view)
  assert.ok(Math.abs(fit.target.x) < 1e-9)
  assert.ok(Math.abs(fit.target.y) < 1e-9)
  assert.ok(Number.isFinite(fit.distance) && fit.distance > 100)
})

test('orbitBy 夹住俯仰角且按 dy 改变俯仰', () => {
  const current = camera({ pitch: 0 })
  const rotated = orbitBy(current, 20, 10)
  assert.ok(rotated.pitch > 0)
  assert.ok(rotated.yaw < current.yaw)
  assert.equal(orbitBy(current, 0, 10000).pitch, MAX_PITCH)
})

test('zoomRatio 与相机距离成反比', () => {
  assert.ok(Math.abs(zoomRatio(camera({ distance: 250 }), 500) - 2) < 1e-9)
  assert.ok(zoomRatio(camera({ distance: 5000 }), 500) < 1)
})

test('cameraUsable 拒绝 NaN 与非法距离', () => {
  assert.equal(cameraUsable(camera()), true)
  assert.equal(cameraUsable(camera({ target: { x: Number.NaN, y: 0, z: 0 } })), false)
  assert.equal(cameraUsable(camera({ distance: 0 })), false)
})
