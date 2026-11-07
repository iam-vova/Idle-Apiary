import { describe, expect, it } from 'vitest'
import type { Application, Container } from 'pixi.js'
import { createCamera } from './camera'
import { initializeGame } from '../../game/world/init'
import { CONFIG } from '../../game/model/config'

function setup(width: number, height: number) {
  const transform = { scale: 0, x: 0, y: 0 }
  const app = { screen: { width, height }, renderer: { resolution: 1 } } as Application
  const node = {
    scale: { set: (scale: number) => { transform.scale = scale } },
    position: { x: 0, y: 0, set: (x: number, y: number) => { transform.x = x; transform.y = y } },
  } as unknown as Container
  return { camera: createCamera(app, node, 32), transform }
}

describe('обзор сада', () => {
  it.each([[320, 1200], [1092, 848], [1572, 1030]])('двор виден целиком при размере %i×%i', (width, height) => {
    const { camera, transform } = setup(width!, height!)
    camera.apply(initializeGame(0))
    const g = { x: 0, y: 0, w: CONFIG.world.w, h: CONFIG.world.h }
    const { x, y, scale } = transform
    expect(x + g.x * 32 * scale).toBeGreaterThanOrEqual(0)
    expect(y + g.y * 32 * scale).toBeGreaterThanOrEqual(0)
    expect(x + (g.x + g.w) * 32 * scale).toBeLessThanOrEqual(width!)
    expect(y + (g.y + g.h) * 32 * scale).toBeLessThanOrEqual(height!)
  })
})

it('ручное отдаление не превращает пасеку в точку среди леса', () => {
  const { camera, transform } = setup(1900, 1000)
  const state = initializeGame(0)
  for (const count of [1, 2, 5]) {
    state.plots.forEach((p, i) => { p.unlocked = i < count })
    camera.fitAll()
    camera.apply(state)
    const overview = transform.scale
    for (let i = 0; i < 60; i++) {
      camera.zoomAt(0.7, 950, 500)
      camera.apply(state)
    }
    expect(transform.scale).toBeGreaterThanOrEqual(overview)
  }
})
