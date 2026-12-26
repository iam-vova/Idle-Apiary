import { createMelter } from '../game/slice/melter'
import { describe, expect, it } from 'vitest'
import { purchaseBee } from '../game/commands/commands'
import { CONFIG } from '../game/model/config'
import { checkInvariants } from '../game/systems/invariants'
import { FESTIVAL, buildFestival, startFestival } from '../game/slice/homestead'
import { slotOf } from '../game/world/slots'
import { buildOptions } from './blender-build'
import {
  advanceBlenderProduction,
  buildBlenderBed,
  buildBlenderHive,
  buildBlenderWorkshop,
  buyBuckwheatSeeds,
  buyLavenderSeeds,
  createBlenderProduction,
} from './blender-production'
import { decodeFarm, encodeFarm } from './blender-save'

const progress = { questIndex: 0, largestOrder: 0, guideHidden: false, playing: true }

/** Хозяйство к началу главы 5: клевер, лаванда, монеты на стройку. */
function chapterFive() {
  const s = createBlenderProduction()
  s.game.coins = 5000
  s.homestead.board = true
  buyLavenderSeeds(s)
  buildBlenderHive(s, 'clover')
  buildBlenderBed(s, 'lavender')
  buildBlenderHive(s, 'lavender')
  return s
}

describe('глава 6 «Медовый фестиваль»', () => {
  it('гречиха открывается семенами и стоит на своих местах, медогонка и лавка — на своих', () => {
    const s = chapterFive()
    expect(buildBlenderBed(s, 'buckwheat').ok).toBe(false)
    expect(buyBuckwheatSeeds(s).ok).toBe(true)
    expect(buildBlenderBed(s, 'buckwheat').ok).toBe(true)
    expect(buildBlenderBed(s, 'buckwheat').ok).toBe(true)
    expect(buildBlenderHive(s, 'buckwheat').ok).toBe(true)
    expect(buildBlenderWorkshop(s, 'extractor').ok).toBe(true)
    expect(buildBlenderWorkshop(s, 'shop').ok).toBe(true)
    const g = s.game
    expect(g.flowers.filter((f) => f.variety === 'buckwheat').map((f) => slotOf(f)?.id)).toEqual(['g2:f1', 'g2:f2'])
    expect(slotOf(g.hives.find((h) => h.variety === 'buckwheat')!)?.id).toBe('g2:h1')
    expect([slotOf(g.extractor!)?.id, slotOf(g.shop!)?.id]).toEqual(['g0:x1', 'g0:s1'])
    const buckwheat = g.hives.find((h) => h.variety === 'buckwheat')!
    for (let i = 0; i < 3; i++) purchaseBee(g, buckwheat.id)
    advanceBlenderProduction(s, 120_000)
    expect(g.stats.honeyByVariety.buckwheat).toBeGreaterThan(0)
    expect(checkInvariants(g)).toEqual([])
    expect(decodeFarm(encodeFarm(s, progress))).toMatchObject({ ok: true })
  })
  it('площадка открывается после целей главы, праздничный набор собирается и завершает игру', () => {
    const s = chapterFive()
    buyBuckwheatSeeds(s)
    buildBlenderBed(s, 'buckwheat')
    buildBlenderHive(s, 'buckwheat')
    buildBlenderWorkshop(s, 'shop')
    for (const hive of s.game.hives) for (let i = 0; i < 4; i++) purchaseBee(s.game, hive.id)
    const festival = (goalsDone: boolean) => buildOptions(s, 5, goalsDone).find((o) => o.kind === 'festival')!
    expect(festival(false).locked).toBeTruthy()
    // цели выполнены, но мёда к фестивалю мало: площадка закрыта и купить её нельзя
    s.game.stats.honeyProduced = FESTIVAL.honey - 1
    s.game.coins = FESTIVAL.price
    expect(festival(true).locked).toBeTruthy()
    expect(buildFestival(s.homestead)).toBe(false)
    s.game.stats.honeyProduced = FESTIVAL.honey
    expect(festival(true)).toMatchObject({ price: FESTIVAL.price, locked: undefined })
    expect(startFestival(s.homestead)).toBe(false)
    s.game.coins = FESTIVAL.price + 500
    const coins = s.game.coins
    expect(buildFestival(s.homestead)).toBe(true)
    expect(s.game.coins).toBe(coins - FESTIVAL.price)
    expect(festival(true).price).toBeNull()
    expect(startFestival(s.homestead)).toBe(true)
    expect(s.game.orders.active).toMatchObject({ id: FESTIVAL.orderId, wants: FESTIVAL.steps[0]!.wants, reward: 0 })
    // Сохранение посреди сбора набора читается обратно.
    advanceBlenderProduction(s, 60_000)
    const mid = decodeFarm(encodeFarm(s, progress))
    expect(mid).toMatchObject({ ok: true })
    if (mid.ok) expect(mid.data.session.homestead.festival).toBe('built')
    // Лавка сама кладёт мёд в этап; собран — следующий этап (свечи — со склада воскоплавки), последний — праздник.
    const steps: number[] = []
    for (let i = 0; i < 200 && s.homestead.festival !== 'done'; i++) {
      for (const bed of s.game.flowers) bed.water = CONFIG.waterDuration
      if (!s.game.orders.active) {
        s.game.melter ??= createMelter()
        s.game.melter.stock = { bar: 20, candle: 20 }
        steps.push(s.homestead.festivalStep)
        expect(startFestival(s.homestead)).toBe(true)
      }
      advanceBlenderProduction(s, 30_000)
    }
    expect(steps).toEqual([1, 2])
    expect(s.homestead.festival).toBe('done')
    expect(s.game.orders.active).toBeNull()
    const done = decodeFarm(encodeFarm(s, progress))
    expect(done).toMatchObject({ ok: true })
    if (done.ok) expect(done.data.session.homestead.festival).toBe('done')
  })
  it('старое сохранение посреди праздничного набора продолжает его последним этапом', () => {
    const s = chapterFive()
    buyBuckwheatSeeds(s)
    s.game.coins = FESTIVAL.price
    s.game.stats.honeyProduced = FESTIVAL.honey
    buildFestival(s.homestead)
    s.homestead.festivalStep = FESTIVAL.steps.length - 1
    startFestival(s.homestead)
    const raw = JSON.parse(encodeFarm(s, progress))
    delete raw.homestead.festivalStep
    const restored = decodeFarm(JSON.stringify(raw))
    expect(restored).toMatchObject({ ok: true })
    if (restored.ok) expect(restored.data.session.homestead.festivalStep).toBe(FESTIVAL.steps.length - 1)
  })
  it('старое сохранение без площадки читается: фестиваля ещё нет', () => {
    const s = chapterFive()
    const raw = JSON.parse(encodeFarm(s, progress))
    delete raw.homestead.festival
    const restored = decodeFarm(JSON.stringify(raw))
    expect(restored).toMatchObject({ ok: true })
    if (restored.ok) expect(restored.data.session.homestead.festival).toBe('none')
  })
})
