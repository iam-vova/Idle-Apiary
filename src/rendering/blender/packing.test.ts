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
  waitCell,
  waitFrame,
  waveDone,
  waveReady,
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
  it('ожидание: вступление, потом спокойно руками на ящике (без взмахов); машет один раз — подошедшему покупателю', () => {
    const at = (frame: number) => (frame + 0.5) / 12
    expect(waitFrame(at(5))).toBe(5)
    expect(waitCell(at(0))).toBe(WAIT_CLIP.start)
    // сколько ни жди — только кадры с руками на ящике
    const [from, to] = WAIT_CLIP.rest
    for (let f = 12; f < 12 + 200; f++) {
      const u = waitFrame(at(f)) - 12
      expect(u >= from || u < to).toBe(true)
    }
    // начать взмах можно лишь у его начала, чтобы поза не прыгнула
    const ready = Array.from({ length: 80 }, (_, f) => f + 12).filter((f) => waveReady(at(f)))
    expect(ready.length).toBeGreaterThan(0)
    for (const f of ready) expect(waitFrame(at(f)) - 12).toBeGreaterThanOrEqual(to - 3)
    // взмах идёт от rest[1] до rest[0] один раз и кончается руками на ящике
    expect(waitFrame(at(100), 0) - 12).toBe(to)
    expect(waitFrame(at(100), 99) - 12).toBe(from)
    expect(waveDone((from - to - 1) / 12)).toBe(false)
    expect(waveDone((from - to) / 12)).toBe(true)
  })
  it('покупатель перед столом, пасечник за ним', () => {
    const s = packingSpots()
    expect(s.keeper.y).toBeGreaterThan(s.table.y)
    expect(s.buyer.y).toBeLessThan(s.table.y)
  })
})
