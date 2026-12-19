import { checkInvariants } from '../systems/invariants'
import { bedCapacity, bedPriceOf, CONFIG, VARIETIES, type Config, type Variety } from '../model/config'
import { MELTER_RULES, WAX_GOODS } from '../slice/melter'
import type { GameState } from '../model/state'
import { fillOffers } from '../systems/orders'
import { allSlots } from '../world/slots'

// Формат сохранения ядра: JSON; запись и резерв — в services/storage (createSnapshotPersistence).
// Время не трогаем: lastUpdatedAt лежит в сохранении, догоняет обычный catchUp — без двойного учёта.

export const CURRENT_VERSION = 17

/** Всё, что сохраняется: игра и прогресс подсказок первого входа. */
export interface SaveData {
  state: GameState
  hintsDone: string[]
}

/** Подмножество Storage — тесты подставляют свою реализацию. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Миграции «версия N → N+1». Каждая получает весь файл сохранения и возвращает его в формате N+1. */
const MIGRATIONS: Record<number, (raw: Record<string, any>) => Record<string, unknown>> = {
  // v2: полив цветников
  1: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    if (Array.isArray(state.flowers)) for (const f of state.flowers) if (isObject(f)) f.water ??= 0
    if (isObject(state.stats)) state.stats.flowersWatered ??= 0
    state.saveVersion = 2
    return raw
  },
  // v3: надставки улья
  2: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    if (Array.isArray(state.hives)) for (const h of state.hives) if (isObject(h)) h.level ??= 1
    state.saveVersion = 3
    return raw
  },
  // v4: лента полян с готовыми местами вместо свободной сетки
  3: (raw) => {
    if (!isObject(raw.state)) return raw
    migratePlacesToSlots(raw.state)
    raw.state.saveVersion = 4
    return raw
  },
  // v5: цепочка заданий — начинается с первого, уже сделанное засчитывается сразу
  4: (raw) => {
    if (!isObject(raw.state)) return raw
    raw.state.missionIndex ??= 0
    if (isObject(raw.state.stats)) raw.state.stats.hivesHarvested ??= Number(raw.state.stats.coinsEarned) > 0 ? 1 : 0
    raw.state.saveVersion = 5
    return raw
  },
  // v6: сорта и заказы — всё, что было, — клевер; предложения заказов создаются заново
  5: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    for (const key of ['hives', 'flowers'])
      if (Array.isArray(state[key])) for (const o of state[key]) if (isObject(o)) o.variety ??= 'clover'
    if (isObject(state.stats)) state.stats.ordersShipped ??= 0
    state.orders ??= { offers: [], active: null, seq: 0 }
    if (Array.isArray(state.plots)) fillOffers(state as unknown as GameState)
    state.saveVersion = 6
    return raw
  },
  // 6 → 7: карта из ленты стала крестом вокруг дома — координаты мест другие. Постройки встают на места
  // по порядку (как при переходе на места в v4), пчёлы возвращаются в ульи.
  6: (raw) => {
    if (isObject(raw.state)) {
      migratePlacesToSlots(raw.state)
      raw.state.saveVersion = 7
    }
    return raw
  },
  // v8: смежный сад. Доставляем уже собранный нектар, затем переносим постройки.
  7: (raw) => {
    if (isObject(raw.state)) {
      const state = raw.state
      if (Array.isArray(state.bees) && Array.isArray(state.hives)) {
        for (const bee of state.bees) {
          if (!isObject(bee) || bee.state !== 'Returning' || typeof bee.carryingNectar !== 'number') continue
          const hive = state.hives.find((h: any) => isObject(h) && h.id === bee.hiveId)
          if (hive && typeof hive.nectar === 'number') hive.nectar += bee.carryingNectar
        }
      }
      migratePlacesToSlots(state)
      state.saveVersion = 8
    }
    return raw
  },
  // v9: компактный двор — 3 поляны, 4 места под ульи и 8 под грядки, грядкам — уровень ухода.
  // Что не помещается, продаётся по цене покупки (вместе с надставками), лишние поляны — тоже; пчёлы
  // убранных ульев переселяются в оставшиеся, если есть место, иначе возвращаются деньгами.
  8: (raw) => {
    if (isObject(raw.state)) {
      compactYard(raw.state)
      raw.state.saveVersion = 9
    }
    return raw
  },
  // v10: неспешные пчёлы. За рейс пчела несёт 3 нектара вместо 1, на мёд идёт 10 вместо 5, запасы ульев и
  // цветников вдвое больше. Нектар в ульях и цветниках удваивается (тот же мёд), груз и резервы — под новый рейс.
  9: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    const bees: any[] = Array.isArray(state.bees) ? state.bees.filter(isObject) : []
    for (const bee of bees)
      if (bee.state === 'Returning' && typeof bee.carryingNectar === 'number' && bee.carryingNectar > 0)
        bee.carryingNectar = 3
    const outbound = (bee: any) => bee.state === 'FlyingToFlower' || bee.state === 'Collecting'
    if (Array.isArray(state.hives))
      for (const hive of state.hives) {
        if (!isObject(hive) || typeof hive.nectar !== 'number') continue
        const own = bees.filter((b) => b.hiveId === hive.id)
        const reserved: number = own.reduce(
          (n, b) => n + (outbound(b) ? 3 : b.state === 'Returning' ? Number(b.carryingNectar) || 0 : 0),
          0,
        )
        const cap = CONFIG.hiveLevels[Number(hive.level) - 1]?.nectar ?? CONFIG.hiveLevels[0]!.nectar
        hive.reservedNectar = reserved
        hive.nectar = Math.max(0, Math.min(hive.nectar * 2, cap - reserved))
      }
    if (Array.isArray(state.flowers))
      for (const flower of state.flowers) {
        if (!isObject(flower) || typeof flower.nectar !== 'number') continue
        const reserved = bees.filter((b) => outbound(b) && b.targetFlowerId === flower.id).length * 3
        flower.reservedNectar = reserved
        const full =
          VARIETIES.includes(flower.variety as Variety) && CONFIG.bedLevels[Number(flower.level) - 1]
            ? bedCapacity(CONFIG, flower as any)
            : Infinity
        flower.nectar = Math.max(Math.min(flower.nectar * 2, full), reserved)
      }
    if (isObject(state.stats) && typeof state.stats.nectarDelivered === 'number') state.stats.nectarDelivered *= 2
    state.saveVersion = 10
    return raw
  },
  // v11: колодец (уровень 0 — не построен) и счётчики мёда и заказов по сортам. До этого весь мёд — клеверный.
  10: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    state.wellLevel ??= 0
    if (isObject(state.stats)) {
      state.stats.honeyByVariety ??= { clover: Number(state.stats.honeyProduced) || 0, lavender: 0, buckwheat: 0 }
      state.stats.ordersByVariety ??= { clover: Number(state.stats.ordersShipped) || 0, lavender: 0, buckwheat: 0 }
    }
    state.saveVersion = 11
    return raw
  },
  // v12: прокачка лавки и медогонки. Уже построенные мастерские начинают с базового уровня.
  11: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    for (const key of ['extractor', 'shop']) if (isObject(state[key])) state[key].level ??= 1
    state.saveVersion = 12
    return raw
  },
  // v13: прежняя ступень 3 уже давала автополив, теперь он находится на ступени 5.
  12: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    if (state.wellLevel === 3) state.wellLevel = 5
    state.saveVersion = 13
    return raw
  },
  // v14: акт 2 — за мостом два участка долины, пока закрытые (убраны в v16).
  13: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    const plots = Array.isArray(state.plots) ? state.plots : []
    for (const glade of CONFIG.glades.slice(plots.length)) plots.push({ id: glade.id, unlocked: false })
    state.plots = plots
    if (isObject(state.stats)) state.stats.largestMono ??= 0
    state.saveVersion = 14
    return raw
  },
  // v15: воскоплавка во дворе — цели считают изделия из воска в отправленных заказах.
  14: (raw) => {
    if (!isObject(raw.state)) return raw
    if (isObject(raw.state.stats)) raw.state.stats.waxShipped ??= 0
    raw.state.saveVersion = 15
    return raw
  },
  // v16: долины больше нет — её участки и постройки возвращаются деньгами.
  15: (raw) => {
    if (!isObject(raw.state)) return raw
    removeValley(raw.state)
    raw.state.saveVersion = 16
    return raw
  },
  // v17: у лавки 8 уровней вместо 12 — старые 6–12 сжимаются (6–7 → 6, 8–10 → 7, 11–12 → 8).
  16: (raw) => {
    if (!isObject(raw.state)) return raw
    const shop = raw.state.shop
    if (isObject(shop) && typeof shop.level === 'number' && shop.level > 5)
      shop.level = shop.level <= 7 ? 6 : shop.level <= 10 ? 7 : 8
    raw.state.saveVersion = 17
    return raw
  },
}

/** Цены долины (v14–v15): участки, множитель ×5 к постройкам, пчёлам и надставкам. */
const V15 = { gladePrices: { g3: 1500, g4: 5000 } as Record<string, number>, scale: 5, yardHeight: 12 }

function removeValley(state: Record<string, any>) {
  const list = (key: string): Record<string, any>[] => (Array.isArray(state[key]) ? state[key].filter(isObject) : [])
  const inValley = (o: Record<string, any>) => typeof o.y === 'number' && o.y >= V15.yardHeight
  let refund = 0
  const plots = list('plots')
  for (const p of plots) if (p.unlocked === true) refund += V15.gladePrices[p.id] ?? 0
  state.plots = plots.filter((p) => !(p.id in V15.gladePrices))

  const gone = list('hives').filter(inValley)
  const flowersGone = list('flowers').filter(inValley)
  if (!gone.length && !flowersGone.length) {
    if (typeof state.coins === 'number') state.coins += refund
    return
  }
  for (const h of gone)
    refund +=
      V15.scale *
      (CONFIG.prices.hive + CONFIG.prices.hiveUpgrade.slice(0, (h.level ?? 1) - 1).reduce((a, b) => a + b, 0))
  for (const f of flowersGone) {
    const bed = bedPriceOf(CONFIG, (f.variety ?? 'clover') as Variety)
    refund += V15.scale * bed * (1 + CONFIG.prices.bedUpgrade.slice(0, (f.level ?? 1) - 1).reduce((a, b) => a + b, 0))
  }
  const hives = list('hives').filter((h) => !inValley(h))
  state.hives = hives
  state.flowers = list('flowers').filter((f) => !inValley(f))
  // пчёлы ульев долины переселяются во двор, где есть место; остальные — деньгами
  const bees = list('bees')
  const crew = (h: Record<string, any>) => bees.filter((b) => b.hiveId === h.id).length
  const capacity = (h: Record<string, any>) => CONFIG.hiveLevels[(h.level ?? 1) - 1]?.bees ?? CONFIG.hiveLevels[0]!.bees
  state.bees = bees.filter((b) => {
    if (hives.some((h) => h.id === b.hiveId)) return true
    const home = hives.find((h) => crew(h) < capacity(h))
    if (home) {
      b.hiveId = home.id
      return true
    }
    refund += V15.scale * CONFIG.prices.beeBase
    return false
  })
  if (typeof state.coins === 'number') state.coins += refund
  resetFlights(state)
}

/** Цены построек и полян до компактного двора (v8) — для честного возврата денег. */
const V8 = { hive: 160, bee: 15, gladePrices: [0, 250, 400, 600, 850], hiveUpgrade: [60, 150] }
/** Двор: три поляны. Старые миграции раскладывают хозяйство по ним. */
const YARD: Config = CONFIG

function compactYard(state: Record<string, any>) {
  const list = (key: string): Record<string, any>[] => (Array.isArray(state[key]) ? state[key].filter(isObject) : [])
  const slotsOf = (kind: string) => allSlots(YARD).filter((s) => s.kind === kind).length
  let refund = 0
  for (const f of list('flowers')) f.level ??= 1

  // поляны сверх трёх — деньгами
  const plots = list('plots')
  plots.forEach((p, i) => {
    if (i >= YARD.glades.length && p.unlocked === true) refund += V8.gladePrices[i] ?? 0
  })
  state.plots = plots.slice(0, YARD.glades.length)

  // ульи: остаются самые развитые (уровень, затем пчёлы)
  const bees = list('bees')
  const crew = (h: Record<string, any>) => bees.filter((b) => b.hiveId === h.id).length
  const hives = list('hives').sort((a, b) => (b.level ?? 1) - (a.level ?? 1) || crew(b) - crew(a))
  const kept = hives.slice(0, slotsOf('hive'))
  for (const h of hives.slice(slotsOf('hive'))) {
    refund += V8.hive + V8.hiveUpgrade.slice(0, (h.level ?? 1) - 1).reduce((a, b) => a + b, 0)
  }
  state.hives = kept
  const capacity = (h: Record<string, any>) => CONFIG.hiveLevels[(h.level ?? 1) - 1]?.bees ?? CONFIG.hiveLevels[0]!.bees
  state.bees = bees.filter((b) => {
    if (kept.some((h) => h.id === b.hiveId)) return true
    const home = kept.find((h) => crew(h) < capacity(h))
    if (home) {
      b.hiveId = home.id
      return true
    }
    refund += V8.bee
    return false
  })

  // грядки: сначала редкие сорта (их семена дороже), потом клевер
  const rank = (f: Record<string, any>) => (f.variety === 'clover' ? 1 : 0)
  const flowers = list('flowers').sort((a, b) => rank(a) - rank(b))
  state.flowers = flowers.slice(0, slotsOf('flower'))
  for (const f of flowers.slice(slotsOf('flower'))) refund += bedPriceOf(CONFIG, (f.variety ?? 'clover') as Variety)

  if (typeof state.coins === 'number') state.coins += refund
  migratePlacesToSlots(state)
}

/**
 * Разметка мест может меняться между версиями (например, места сдвинули на доли клетки). Постройка, стоящая
 * не точно на месте, переезжает на ближайшее свободное место своего типа на открытой поляне. Если что-то
 * переехало, пчёлы возвращаются в улей без нектара: их перелёты считались от старых координат.
 */
function snapToLayout(state: Record<string, any>) {
  const open = new Set(
    (Array.isArray(state.plots) ? state.plots : []).filter((p: any) => isObject(p) && p.unlocked).map((p: any) => p.id),
  )
  const slots = allSlots(CONFIG).filter((s) => open.has(s.plot))
  const groups: [string, Record<string, any>[]][] = [
    ['hive', Array.isArray(state.hives) ? state.hives.filter(isObject) : []],
    ['flower', Array.isArray(state.flowers) ? state.flowers.filter(isObject) : []],
    ['extractor', isObject(state.extractor) ? [state.extractor] : []],
    ['shop', isObject(state.shop) ? [state.shop] : []],
  ]
  let moved = false
  for (const [kind, objects] of groups) {
    const free = slots.filter((s) => s.kind === kind && !objects.some((o) => o.x === s.x && o.y === s.y))
    for (const o of objects) {
      if (slots.some((s) => s.kind === kind && s.x === o.x && s.y === o.y)) continue
      let best = -1
      free.forEach((s, i) => {
        if (best < 0 || Math.hypot(s.x - o.x, s.y - o.y) < Math.hypot(free[best]!.x - o.x, free[best]!.y - o.y))
          best = i
      })
      if (best < 0) continue
      const [slot] = free.splice(best, 1)
      o.x = slot!.x
      o.y = slot!.y
      moved = true
    }
  }
  if (moved) resetFlights(state)
}

function resetFlights(state: Record<string, any>) {
  const list = (key: string): Record<string, any>[] => (Array.isArray(state[key]) ? state[key].filter(isObject) : [])
  for (const b of list('bees'))
    Object.assign(b, {
      state: 'Idle',
      targetFlowerId: null,
      progress: 0,
      carryingNectar: 0,
      legFrom: null,
      idleCarry: 0,
    })
  for (const h of list('hives')) h.reservedNectar = 0
  for (const f of list('flowers')) Object.assign(f, { reservedNectar: 0, reservedSlots: 0 })
}

/**
 * Постройки встают на свободные места своего типа по порядку мест; открыто столько полян, сколько было участков
 * (больше — если постройкам не хватило мест: за землю игрок уже заплатил). Пчёлы возвращаются в улей
 * без нектара — их рейсы считались от старых координат, все резервы снимаются.
 */
function migratePlacesToSlots(state: Record<string, any>) {
  const oldPlots: unknown[] = Array.isArray(state.plots) ? state.plots : []
  let open = Math.max(1, oldPlots.filter((p) => isObject(p) && p.unlocked === true).length)
  const slots = allSlots(YARD)
  const gladeIndex = new Map(YARD.glades.map((g, i) => [g.id, i]))
  const taken = new Set<string>()
  const place = (o: Record<string, any>, kind: string) => {
    for (;;) {
      const slot = slots.find((s) => s.kind === kind && gladeIndex.get(s.plot)! < open && !taken.has(s.id))
      if (slot) {
        taken.add(slot.id)
        o.x = slot.x
        o.y = slot.y
        return
      }
      if (open >= YARD.glades.length) return // мест нет совсем — сохранение не пройдёт проверку
      open++
    }
  }
  const objects = (key: string): Record<string, any>[] => (Array.isArray(state[key]) ? state[key].filter(isObject) : [])
  for (const h of objects('hives')) place(h, 'hive')
  for (const f of objects('flowers')) place(f, 'flower')
  for (const key of ['extractor', 'shop']) if (isObject(state[key])) place(state[key], key)
  state.plots = YARD.glades.map((g, i) => ({ id: g.id, unlocked: i < open }))

  resetFlights(state)
}

export function serialize(data: SaveData): string {
  return JSON.stringify({ version: CURRENT_VERSION, ...data })
}

export type ParseResult = { ok: true; data: SaveData } | { ok: false; reason: string }

export function parse(raw: string | null): ParseResult {
  if (!raw) return { ok: false, reason: 'empty' }
  let json: Record<string, unknown>
  try {
    json = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'not JSON' }
  }
  if (!isObject(json) || typeof json.version !== 'number') return { ok: false, reason: 'no version' }
  if (json.version > CURRENT_VERSION) return { ok: false, reason: `newer version ${json.version}` }

  for (let v = json.version; v < CURRENT_VERSION; v++) {
    const migrate = MIGRATIONS[v]
    if (!migrate) return { ok: false, reason: `no migration from ${v}` }
    json = { ...migrate(json), version: v + 1 }
  }

  if (isObject(json.state)) snapToLayout(json.state)
  const problem = validateState(json.state)
  if (problem) return { ok: false, reason: problem }
  const hintsDone = Array.isArray(json.hintsDone)
    ? json.hintsDone.filter((h): h is string => typeof h === 'string')
    : []
  return { ok: true, data: { state: json.state as GameState, hintsDone } }
}

// ── проверка формы ───────────────────────────────────────────────────────────

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const hasNums = (o: Record<string, unknown>, keys: string[]) => keys.every((k) => isNum(o[k]))
const isGridObject = (o: unknown): o is Record<string, unknown> => isObject(o) && hasNums(o, ['id', 'x', 'y'])
const BEE_STATES = new Set(['Idle', 'FlyingToFlower', 'Collecting', 'Returning'])

/** null — состояние пригодно для игры; иначе — причина. Проверяет форму, затем резервы через checkInvariants. */
export function validateState(s: unknown): string | null {
  if (!isObject(s)) return 'state is not an object'
  if (s.saveVersion !== CURRENT_VERSION) return 'bad saveVersion'
  if (!hasNums(s, ['lastUpdatedAt', 'time', 'nextId', 'coins', 'purchasedBeeCount', 'missionIndex']))
    return 'bad counters'
  if (
    !isObject(s.stats) ||
    !hasNums(s.stats, [
      'nectarDelivered',
      'honeyProduced',
      'coinsEarned',
      'flowersWatered',
      'hivesHarvested',
      'ordersShipped',
      'largestMono',
      'waxShipped',
    ])
  )
    return 'bad stats'
  for (const key of ['honeyByVariety', 'ordersByVariety'])
    if (!isObject(s.stats[key]) || !hasNums(s.stats[key], [...VARIETIES])) return 'bad stats'
  if (
    !Number.isInteger(s.wellLevel) ||
    (s.wellLevel as number) < 0 ||
    (s.wellLevel as number) > CONFIG.wellLevels.length
  )
    return 'bad well'

  const { plots, hives, flowers, bees } = s
  if (
    !Array.isArray(plots) ||
    plots.length !== CONFIG.glades.length ||
    !plots.every((p, i) => isObject(p) && p.id === CONFIG.glades[i]!.id && typeof p.unlocked === 'boolean')
  )
    return 'bad plots'
  if (
    !Array.isArray(hives) ||
    !hives.every(
      (h) =>
        isGridObject(h) &&
        hasNums(h, ['level', 'nectar', 'reservedNectar', 'honey']) &&
        (h.processingProgress === null || isNum(h.processingProgress)),
    )
  )
    return 'bad hives'
  if (
    !Array.isArray(flowers) ||
    !flowers.every(
      (f) => isGridObject(f) && hasNums(f, ['nectar', 'reservedNectar', 'reservedSlots', 'water', 'level']),
    )
  )
    return 'bad flowers'
  if (
    !Array.isArray(bees) ||
    !bees.every(
      (b) =>
        isObject(b) &&
        hasNums(b, ['id', 'hiveId', 'progress', 'carryingNectar', 'idleCarry']) &&
        BEE_STATES.has(b.state as string),
    )
  )
    return 'bad bees'
  for (const key of ['extractor', 'shop'] as const) {
    const building = s[key]
    const max = key === 'extractor' ? CONFIG.extractorLevels.length : CONFIG.shopLevels.length
    if (
      building !== null &&
      (!isGridObject(building) ||
        !hasNums(building, ['level']) ||
        !Number.isInteger(building.level) ||
        (building.level as number) < 1 ||
        (building.level as number) > max)
    )
      return `bad ${key}`
  }
  if (s.melter !== undefined) {
    const m = s.melter
    if (
      !isObject(m) ||
      !hasNums(m, ['level', 'comb', 'wax']) ||
      !Number.isInteger(m.level) ||
      (m.level as number) < 1 ||
      (m.level as number) > MELTER_RULES.price.length ||
      (m.comb as number) < 0 ||
      (m.wax as number) < 0 ||
      !(m.mode === 'bar' || m.mode === 'candle') ||
      !(m.progress === null || isNum(m.progress)) ||
      !isObject(m.stock) ||
      !WAX_GOODS.every(
        (g) =>
          Number.isInteger((m.stock as Record<string, unknown>)[g]) &&
          ((m.stock as Record<string, number>)[g] ?? -1) >= 0,
      )
    )
      return 'bad melter'
  }
  if (![...hives, ...flowers].every((o) => VARIETIES.includes(o.variety))) return 'bad variety'
  const isOrder = (o: unknown) =>
    isObject(o) &&
    hasNums(o, ['id', 'reward']) &&
    typeof o.customer === 'string' &&
    isObject(o.wants) &&
    isObject(o.got)
  const orders = s.orders
  if (
    !isObject(orders) ||
    !isNum(orders.seq) ||
    !Array.isArray(orders.offers) ||
    !orders.offers.every(isOrder) ||
    (orders.active !== null && !isOrder(orders.active))
  )
    return 'bad orders'

  const ids = [...hives, ...flowers, ...bees].map((o) => o.id as number)
  for (const key of ['extractor', 'shop'] as const) if (s[key]) ids.push((s[key] as { id: number }).id)
  if (new Set(ids).size !== ids.length || ids.some((id) => id >= (s.nextId as number))) return 'bad ids'

  const errors = checkInvariants(s as unknown as GameState)
  return errors.length ? `invariants: ${errors[0]}` : null
}
