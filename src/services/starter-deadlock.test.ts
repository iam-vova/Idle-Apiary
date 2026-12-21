import { describe, expect, it } from 'vitest'
import { buildBoard, upgradeBoard } from '../game/slice/homestead'
import {
  buildBlenderBed,
  buildBlenderHive,
  createBlenderProduction,
  purchaseBlenderUpgrade,
  type BlenderProduction,
} from './blender-production'

/**
 * Начало кампании: любые покупки в любом порядке без дохода не должны оставить пасеку без улья, пчелы или цветника,
 * когда на недостающее уже не хватает монет (купил улей, пчёл и надставку — на цветник нет).
 */
const actions: ((s: BlenderProduction) => boolean)[] = [
  (s) => buildBlenderHive(s).ok,
  (s) => buildBlenderBed(s).ok,
  (s) => buildBoard(s.homestead),
  (s) => upgradeBoard(s.homestead),
  ...[0, 1].flatMap((i) => [
    (s: BlenderProduction) =>
      !!s.game.hives[i] && purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: s.game.hives[i]!.id }).ok,
    (s: BlenderProduction) =>
      !!s.game.hives[i] && purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: s.game.hives[i]!.id }).ok,
    (s: BlenderProduction) =>
      !!s.game.flowers[i] && purchaseBlenderUpgrade(s, { kind: 'bed', bedId: s.game.flowers[i]!.id }).ok,
  ]),
]
const key = (s: BlenderProduction) =>
  JSON.stringify([
    s.game.coins,
    s.game.hives.map((h) => h.level),
    s.game.bees.length,
    s.game.flowers.map((f) => f.level),
    s.homestead.board,
    s.homestead.boardLevel,
  ])

describe('Начало кампании: без тупика', () => {
  it('когда улей, пчела и цветник есть, запас не нужен — даже если покупка дороже монет', async () => {
    const { starterBlock } = await import('../game/commands/commands')
    const s = createBlenderProduction(true)
    buildBlenderHive(s)
    purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: s.game.hives[0]!.id })
    buildBlenderBed(s)
    expect(starterBlock(s.game, 1e6)).toBeNull()
  })
  it('никакой порядок покупок не оставляет без улья, пчелы или цветника', () => {
    const seen = new Set<string>()
    const stuck: string[] = []
    const walk = (s: BlenderProduction) => {
      const k = key(s)
      if (seen.has(k)) return
      seen.add(k)
      let moved = false
      for (const act of actions) {
        const next = structuredClone(s)
        if (act(next)) {
          moved = true
          walk(next)
        }
      }
      // купить больше нечего: пасека должна производить мёд
      const works = s.game.hives.length > 0 && s.game.bees.length > 0 && s.game.flowers.length > 0
      if (!moved && !works) stuck.push(k)
    }
    walk(createBlenderProduction(true))
    expect(seen.size).toBeGreaterThan(3)
    expect(stuck).toEqual([])
  })
})
