import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cameraUsable, fitCamera, panBy, screenToWorld, worldToScreen, zoomAt,
} from '../../src/ui/graph/camera.ts'

const view = { width: 100, height: 100 }

test('worldToScreen 与 screenToWorld 互逆', () => {
  const camera = { x: 5, y: -3, zoom: 2 }
  const screen = worldToScreen(camera, 10, 20, view)
  const world = screenToWorld(camera, screen.x, screen.y, view)
  assert.ok(Math.abs(world.x - 10) < 1e-9)
  assert.ok(Math.abs(world.y - 20) < 1e-9)
})

test('panBy 按屏幕像素平移世界中心', () => {
  const next = panBy({ x: 0, y: 0, zoom: 2 }, 10, 0)
  assert.deepEqual(next, { x: -5, y: 0, zoom: 2 })
})

test('zoomAt 保持光标下的世界点不动', () => {
  const camera = { x: 0, y: 0, zoom: 1 }
  const before = screenToWorld(camera, 70, 40, view)
  const zoomed = zoomAt(camera, 70, 40, 2, view)
  const after = screenToWorld(zoomed, 70, 40, view)
  assert.ok(Math.abs(after.x - before.x) < 1e-9)
  assert.ok(Math.abs(after.y - before.y) < 1e-9)
})

test('fitCamera 居中并夹住缩放范围', () => {
  const nodes = [
    { x: 0, y: 0 },
    { x: 100, y: 100 },
  ]
  const camera = fitCamera(nodes, { width: 400, height: 400 }, 50)
  assert.equal(camera.x, 50)
  assert.equal(camera.y, 50)
  assert.ok(camera.zoom >= 0.12 && camera.zoom <= 1.2)
})

test('cameraUsable 拒绝 NaN 与非法缩放', () => {
  assert.equal(cameraUsable({ x: 0, y: 0, zoom: 1 }), true)
  assert.equal(cameraUsable({ x: Number.NaN, y: 0, zoom: 1 }), false)
  assert.equal(cameraUsable({ x: 0, y: 0, zoom: 0 }), false)
})
