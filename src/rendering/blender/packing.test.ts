import { describe, expect, it } from 'vitest'
import {
  GIVE_CLIP,
  PACK_CLIPS,
  WAIT_CLIP,
  cellRect,
  clipFrame,
  clipSeconds,
  gatheringState,
  giveCell,
  packingCell,
  packingSpots,
  waitAtRest,
  waitCell,
  waitFrame,
} from './packing'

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
  it('клипы, состояния, ожидание и передача идут в атласе друг за другом', () => {
    expect(packingCell({ clip: 'jars', frame: 0 })).toBe(0)
    expect(packingCell({ clip: 'jars', frame: 99 })).toBe(PACK_CLIPS.jars.frames - 1)
    expect(packingCell({ clip: 'wax', frame: 0 })).toBe(PACK_CLIPS.jars.frames)
    expect(packingCell('bare')).toBe(PACK_CLIPS.jars.frames + PACK_CLIPS.wax.frames)
    expect(WAIT_CLIP.start).toBe(packingCell('closed') + 1)
    expect(GIVE_CLIP.start).toBe(WAIT_CLIP.start + WAIT_CLIP.intro + WAIT_CLIP.loop)
    expect(giveCell(99)).toBe(GIVE_CLIP.start + GIVE_CLIP.frames - 1)
    expect(cellRect(13)).toEqual({ sx: 264, sy: 232 })
    expect(clipSeconds('wax')).toBe(4)
    expect(clipFrame('jars', 99)).toBe(39)
  })
  it('ожидание: вступление один раз, потом цикл; передача — только когда руки на ящике', () => {
    const at = (frame: number) => (frame + 0.5) / 12
    expect(waitFrame(at(5))).toBe(5)
    expect(waitFrame(at(12 + 48 + 3))).toBe(15)
    expect(waitCell(at(0))).toBe(WAIT_CLIP.start)
    expect(waitAtRest(at(5))).toBe(false)
    expect(waitAtRest(at(12 + 2))).toBe(true)
    expect(waitAtRest(at(12 + 20))).toBe(false)
    expect(waitAtRest(at(12 + 40))).toBe(true)
  })
  it('покупатель перед столом, пасечник за ним', () => {
    const s = packingSpots()
    expect(s.keeper.y).toBeGreaterThan(s.table.y)
    expect(s.buyer.y).toBeLessThan(s.table.y)
  })
})
