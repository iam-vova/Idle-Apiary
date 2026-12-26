import { describe, expect, it } from 'vitest'
import { FrameInvalidation } from './frame-cache'

describe('static landscape rendering budget', () => {
  it('animates 600 bee frames with one landscape composition and one viewport paint', () => {
    const cache = new FrameInvalidation()
    const frames = Array.from({ length: 600 }, () => cache.plan('hive,flower,water', false, true))
    expect(frames.filter((f) => f.rebuildStatic)).toHaveLength(1)
    expect(frames.filter((f) => f.background)).toHaveLength(1)
    expect(frames.filter((f) => f.actors)).toHaveLength(600)
  })
  it('does no raster work while paused but repaints a seek or a changed bee state once', () => {
    const cache = new FrameInvalidation()
    cache.plan('all', false, false)
    for (let i = 0; i < 600; i++)
      expect(cache.plan('all', false, false)).toEqual({ rebuildStatic: false, background: false, actors: false })
    cache.invalidateActors()
    expect(cache.plan('all', false, false)).toEqual({ rebuildStatic: false, background: false, actors: true })
    expect(cache.plan('all', false, false).actors).toBe(false)
  })
  it('holds actor-only frames without losing a pending repaint or a camera move', () => {
    const cache = new FrameInvalidation()
    cache.plan('all', false, true)
    expect(cache.plan('all', false, true, true).actors).toBe(false)
    cache.invalidateActors()
    expect(cache.plan('all', false, false, true).actors).toBe(false)
    expect(cache.plan('all', false, false)).toEqual({ rebuildStatic: false, background: false, actors: true })
    expect(cache.plan('all', true, true, true)).toEqual({ rebuildStatic: false, background: true, actors: true })
    expect(cache.plan('other', false, true, true).rebuildStatic).toBe(true)
    cache.invalidateView()
    expect(cache.plan('other', false, true, true).background).toBe(true)
  })
  it('pans and zooms a paused scene without recomposing its original layers', () => {
    const cache = new FrameInvalidation()
    cache.plan('all', false, false)
    for (let i = 0; i < 40; i++)
      expect(cache.plan('all', true, false)).toEqual({ rebuildStatic: false, background: true, actors: true })
    expect(cache.plan('all', false, false).actors).toBe(false)
    cache.invalidateView()
    expect(cache.plan('all', false, false)).toEqual({ rebuildStatic: false, background: true, actors: true })
  })
  it('rebuilds after a layer toggle and restores cached rendering immediately', () => {
    const cache = new FrameInvalidation()
    cache.plan('hive,flower,board,water', false, true)
    expect(cache.plan('hive,flower,water', false, true).rebuildStatic).toBe(true)
    expect(cache.plan('hive,flower,water', false, true).rebuildStatic).toBe(false)
    expect(cache.plan('hive,flower', false, true).rebuildStatic).toBe(true)
    expect(cache.plan('hive,flower,board,water', false, false)).toEqual({
      rebuildStatic: true,
      background: true,
      actors: true,
    })
  })
  it('invalidateStatic пересобирает статичный слой при том же ключе', () => {
    const cache = new FrameInvalidation()
    cache.plan('a', false, false)
    expect(cache.plan('a', false, false).rebuildStatic).toBe(false)
    cache.invalidateStatic()
    expect(cache.plan('a', false, false)).toMatchObject({ rebuildStatic: true, background: true, actors: true })
  })
})
