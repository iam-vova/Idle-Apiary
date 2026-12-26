import { drainEvents } from '../game/commands/events'
import { buildBoard, upgradeBoard } from '../game/slice/homestead'
import {
  advanceBlenderProduction,
  buildBlenderBed,
  buildBlenderHive,
  buildBlenderWorkshop,
  buyLavenderSeeds,
  createBlenderProduction,
  purchaseBlenderUpgrade,
  upgradeBlenderMelter,
  upgradeBlenderWell,
  upgradeBlenderWorkshop,
  type BlenderProduction,
} from './blender-production'

/**
 * Читы разработки: хозяйство в начале главы так, будто прошлые главы пройдены, — постройки, уровни и пчёлы,
 * которые требуют их цели (статистика — заказы, мёд, воск — тоже доведена до целей). Монеты — стартовый запас главы.
 */
const COINS = [0, 60, 200, 600, 1500, 3000]

type Step = (s: BlenderProduction) => void
const hive = (s: BlenderProduction, i: number) => s.game.hives[i]!
const bees = (s: BlenderProduction, i: number, n: number) => {
  const h = hive(s, i)
  while (s.game.bees.filter((b) => b.hiveId === h.id).length < n)
    if (!purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: h.id }).ok) break
}
const level = (s: BlenderProduction, i: number, n: number) => {
  while (hive(s, i).level < n) if (!purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: hive(s, i).id }).ok) break
}
const care = (s: BlenderProduction, i: number, n: number) => {
  const bed = () => s.game.flowers[i]!
  while (bed().level < n) if (!purchaseBlenderUpgrade(s, { kind: 'bed', bedId: bed().id }).ok) break
}

/** Итоги глав 1–5 по порядку: что игрок построил к концу каждой. */
const CHAPTER_ENDS: readonly Step[] = [
  // 1 «Первые пчёлы»: улей с пчелой, цветник клевера 2-го уровня, первый мёд
  (s) => {
    buildBlenderHive(s)
    bees(s, 0, 3)
    buildBlenderBed(s)
    care(s, 0, 2)
    s.game.stats.honeyProduced = Math.max(s.game.stats.honeyProduced, 5)
    s.game.stats.hivesHarvested = Math.max(s.game.stats.hivesHarvested, 1)
    s.game.stats.flowersWatered = Math.max(s.game.stats.flowersWatered, 1)
  },
  // 2 «Первые покупатели»: доска, второй улей с двумя пчёлами, первый улей 2-го уровня, выполненный заказ
  (s) => {
    buildBoard(s.homestead)
    level(s, 0, 2)
    buildBlenderHive(s)
    bees(s, 1, 2)
    s.game.stats.ordersShipped = Math.max(s.game.stats.ordersShipped, 1)
  },
  // 3 «Развитое хозяйство»: клевер 3-го уровня, полный улей, оба улья улучшены (один — до 3-го), медогонка
  (s) => {
    care(s, 0, 3)
    bees(s, 0, 6)
    level(s, 0, 3)
    level(s, 1, 2)
    bees(s, 1, 4)
    buildBlenderWorkshop(s, 'extractor')
    const st = s.game.stats
    st.honeyProduced = Math.max(st.honeyProduced, 50)
    st.ordersShipped = Math.max(st.ordersShipped, 3)
    st.largestMono = Math.max(st.largestMono, 9)
  },
  // 4 «Цветущий сад»: лаванда (клумба и улей), вторая клумба клевера, доска 2-го уровня, лавка 5-го, колодец 2-го
  (s) => {
    buyLavenderSeeds(s)
    buildBlenderBed(s, 'lavender')
    buildBlenderHive(s, 'lavender')
    bees(s, 2, 4)
    buildBlenderBed(s)
    upgradeBoard(s.homestead)
    buildBlenderWorkshop(s, 'shop')
    for (let i = 0; i < 4; i++) upgradeBlenderWorkshop(s, 'shop')
    upgradeBlenderWell(s)
    upgradeBlenderWell(s)
    const st = s.game.stats
    st.honeyByVariety.lavender = Math.max(st.honeyByVariety.lavender, 6)
    st.ordersByVariety.lavender = Math.max(st.ordersByVariety.lavender, 1)
  },
  // 5 «Восковая мастерская»: воскоплавка 2-го уровня, медогонка на максимуме, улей 5-го, доска 3-го, 28 изделий
  (s) => {
    upgradeBlenderMelter(s)
    upgradeBlenderMelter(s)
    upgradeBlenderWorkshop(s, 'extractor')
    upgradeBlenderWorkshop(s, 'extractor')
    level(s, 0, 5)
    bees(s, 0, 8)
    upgradeBoard(s.homestead)
    s.game.stats.waxShipped = Math.max(s.game.stats.waxShipped, 28)
  },
]

/** Новое хозяйство в начале главы chapter (1 — вторая глава, 5 — шестая). */
export function chapterPreset(chapter: number): BlenderProduction {
  const s = createBlenderProduction(true)
  s.game.coins = 10_000_000
  for (const end of CHAPTER_ENDS.slice(0, chapter)) {
    end(s)
    // пасечник ставит доску и разносит работы, ульи успевают наработать мёд
    for (let t = 0; t < 30; t++) advanceBlenderProduction(s, 1000)
  }
  s.game.coins = COINS[chapter] ?? 0
  drainEvents(s.game)
  return s
}
