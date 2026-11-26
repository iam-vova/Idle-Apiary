import { expect, it } from 'vitest'
import { allSlots } from '../../game/world/slots'
import { ANCHORS, PLATE, anchorOf, toScreen, toWorld } from './layout'

it('каждое существующее место имеет отдельный якорь на новой карте', () => {
  for (const slot of allSlots()) {
    expect(ANCHORS[slot.id]).toBeDefined()
    const p = anchorOf(slot.id)
    expect(p.x).toBeGreaterThan(0)
    expect(p.y).toBeGreaterThan(0)
    expect(p.x).toBeLessThan(PLATE.width)
    expect(p.y).toBeLessThan(PLATE.height)
  }
  expect(new Set(Object.values(ANCHORS).map(p => `${p.x},${p.y}`)).size).toBe(Object.keys(ANCHORS).length)
})
it('преобразование указателя сохраняет точку при любом масштабе и сдвиге камеры', () => {
  for (const scale of [.4, .75, 1.25, 2.2]) {
    const p = anchorOf('g0:h1'), view = { x: -620, y: 38, scale }
    const restored = toWorld(toScreen(p, view), view)
    expect(restored.x).toBeCloseTo(p.x)
    expect(restored.y).toBeCloseTo(p.y)
  }
})
