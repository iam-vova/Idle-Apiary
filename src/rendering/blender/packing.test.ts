import { describe, expect, it } from 'vitest'
import { PACK_CLIPS, cellRect, clipFrame, clipSeconds, gatheringState, packingCell, packingSpots } from './packing'

describe('стол упаковки', () => {
  it('ящик при сборе наполняется до двух банок: остальные ставит пасечник', () => {
    expect([0, 0.2, 0.34, 0.5, 0.67, 0.99, 1].map(gatheringState)).toEqual([
      'empty',
      'empty',
      'jars1',
      'jars1',
      'jars2',
      'jars2',
      'jars2',
    ])
  })
  it('клипы и состояния не пересекаются в атласе', () => {
    expect(packingCell({ clip: 'jars', frame: 0 })).toBe(0)
    expect(packingCell({ clip: 'jars', frame: 99 })).toBe(PACK_CLIPS.jars.frames - 1)
    expect(packingCell({ clip: 'wax', frame: 0 })).toBe(PACK_CLIPS.jars.frames)
    expect(packingCell('bare')).toBe(PACK_CLIPS.jars.frames + PACK_CLIPS.wax.frames)
    expect(packingCell('closed')).toBe(95)
    expect(cellRect(13)).toEqual({ sx: 264, sy: 232 })
  })
  it('после жеста «палец вверх» пасечник стоит с поднятой головой', () => {
    const c = PACK_CLIPS.jars
    expect(clipFrame('jars', 0)).toBe(0)
    expect(clipFrame('jars', (c.thumb + 0.5) / 12)).toBe(c.thumb)
    expect(clipFrame('jars', clipSeconds('jars') - 0.05)).toBe(c.thumb)
    expect(clipFrame('jars', clipSeconds('jars') + 10)).toBe(c.stand)
  })
  it('покупатель перед столом, пасечник за ним', () => {
    const s = packingSpots()
    expect(s.keeper.y).toBeGreaterThan(s.table.y)
    expect(s.buyer.y).toBeLessThan(s.table.y)
  })
})

describe('ожидание за столом', () => {
  it('пасечник дышит и покачивается, ячейки ожидания после состояний стола', async () => {
    const { standCells, standSway, packingCell } = await import('./packing')
    expect(standCells('jars').base).toBe(packingCell('closed') + 1)
    expect(standCells('wax').keeper).toBe(packingCell('closed') + 4)
    const a = standSway(0),
      b = standSway(1.6)
    expect(a.sy).toBe(1)
    expect(b.sy).toBeGreaterThan(1.01)
    expect(Math.abs(standSway(1.6).dx)).toBeGreaterThan(0.5)
  })
})
