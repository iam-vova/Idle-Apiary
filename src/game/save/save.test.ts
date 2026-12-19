import { checkInvariants } from '../systems/invariants'
import { describe, expect, it } from 'vitest'
import { catchUp } from '../systems/clock'
import { placeBuilding, purchaseBee } from '../commands/commands'
import { initializeGame } from '../world/init'
import { allSlots, findSlot } from '../world/slots'
import { parse, serialize } from './save'

const START = 1_790_000_000_000

/** Игра «в процессе»: пчёлы в полёте, резервы заняты, есть постройки. */
function midGame() {
  const state = initializeGame(START)
  state.coins = 1000
  purchaseBee(state, state.hives[0]!.id)
  placeBuilding(state, 'flower', 'g0:f2')
  catchUp(state, START + 12_345)
  return state
}

describe('serialize / parse', () => {
  it('состояние в процессе игры переживает круг без изменений', () => {
    const state = midGame()
    const result = parse(serialize({ state, hintsDone: ['intro'] }))
    expect(result).toEqual({ ok: true, data: { state, hintsDone: ['intro'] } })
  })

  it.each([
    ['не JSON', '{oops'],
    ['нет версии', JSON.stringify({ state: {} })],
    ['версия новее', JSON.stringify({ version: 99, state: {} })],
    ['нет состояния', JSON.stringify({ version: 1 })],
  ])('%s — отказ', (_, raw) => {
    expect(parse(raw).ok).toBe(false)
  })

  it('отказ при испорченных полях и нарушенных резервах', () => {
    const state = midGame()
    const broken = (mutate: (s: Record<string, any>) => void) => {
      const copy = structuredClone(state) as Record<string, any>
      mutate(copy)
      return parse(serialize({ state: copy as never, hintsDone: [] }))
    }
    expect(
      broken((s) => {
        s.coins = 'много'
      }),
    ).toMatchObject({ ok: false, reason: 'bad counters' })
    expect(
      broken((s) => {
        delete s.hives
      }),
    ).toMatchObject({ ok: false, reason: 'bad hives' })
    expect(
      broken((s) => {
        s.bees[0].state = 'Sleeping'
      }),
    ).toMatchObject({ ok: false, reason: 'bad bees' })
    expect(
      broken((s) => {
        s.flowers[0].id = s.hives[0].id
      }),
    ).toMatchObject({ ok: false, reason: 'bad ids' })
    expect(
      broken((s) => {
        s.hives[0].reservedNectar += 1
      }),
    ).toMatchObject({ ok: false })
  })
})

describe('перезагрузка и офлайн', () => {
  const roundTrip = (state: ReturnType<typeof midGame>) => {
    const result = parse(serialize({ state, hintsDone: [] }))
    if (!result.ok) throw new Error('save lost')
    return result.data.state
  }
  it('сохранить → загрузить → догнать 2 часа = непрерывная игра; повторно время не считается', () => {
    const continuous = midGame()
    const restored = roundTrip(midGame())
    catchUp(restored, START + 7200 * 1000)
    catchUp(continuous, START + 7200 * 1000)
    expect(restored).toEqual(continuous)
    expect(catchUp(roundTrip(restored), START + 7200 * 1000)).toBe(0)
  })

  it('постройка на месте и сохранение не теряют ресурсы', () => {
    const state = midGame()
    placeBuilding(state, 'hive', 'g0:h2')
    expect(roundTrip(state)).toEqual(state)
  })
})

describe('привязка к разметке мест', () => {
  it('постройка не на своём месте переезжает на ближайшее место своего типа, пчёлы — домой', () => {
    const state = midGame()
    const flower = state.flowers[1]! // стоит на g0:f2
    flower.x = findSlot('g0:f2')!.x - 0.7 // как в сохранении до сдвига мест на доли клетки
    flower.y = findSlot('g0:f2')!.y - 0.1
    const result = parse(serialize({ state, hintsDone: [] }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const loaded = result.data.state
    expect(loaded.flowers[1]).toMatchObject({ x: findSlot('g0:f2')!.x, y: findSlot('g0:f2')!.y })
    expect(loaded.bees.every((b) => b.state === 'Idle')).toBe(true)
  })

  it('постройки на своих местах не трогаются — полёты продолжаются', () => {
    const state = midGame()
    const result = parse(serialize({ state, hintsDone: [] }))
    expect(result.ok && result.data.state).toEqual(state)
  })
})

describe('v7 → v8: цельный сад', () => {
  it('сохраняет постройки, уровни, сорта, запасы и заказ при переносе заполненной пасеки', () => {
    const state = initializeGame(START)
    state.coins = 1_000_000
    // весь двор, как было до акта 2; долина за мостом закрыта
    const yard = (plot: string) => !['g3', 'g4'].includes(plot)
    for (const plot of state.plots) plot.unlocked = yard(plot.id)
    for (const slot of allSlots()) {
      if (slot.id === 'g0:h1' || slot.id === 'g0:f1' || !yard(slot.plot)) continue
      expect(placeBuilding(state, slot.kind, slot.id).ok).toBe(true)
    }
    state.hives[0]!.level = 3
    state.hives[0]!.honey = 23
    state.hives[0]!.nectar = 7
    state.hives[0]!.processingProgress = 2
    const expected = structuredClone(state)
    expected.hives[0]!.nectar = 14 // v10: нектар в улье удваивается — тот же мёд в новых единицах
    // Старые координаты больше не соответствуют новой разметке.
    for (const object of [...state.hives, ...state.flowers, state.shop!, state.extractor!]) {
      object.x += 40
      object.y += 40
    }
    const raw = JSON.stringify({ version: 7, state: { ...state, saveVersion: 7 }, hintsDone: ['intro'] })
    const parsed = parse(raw)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data).toEqual({ state: expected, hintsDone: ['intro'] })
    expect(checkInvariants(parsed.data.state)).toEqual([])
    expect(parse(serialize(parsed.data))).toEqual(parsed)
  })

  it('не теряет собранный нектар у возвращающихся пчёл и снимает резервы', () => {
    const state = initializeGame(START)
    catchUp(state, START + 5000) // вылет в 0.2, 2 с полёта и 2 с сбора — пчёлы уже летят обратно с грузом
    const carrying = state.bees.reduce((sum, b) => sum + b.carryingNectar, 0)
    expect(carrying).toBeGreaterThan(0)
    const before = state.hives[0]!.nectar
    const parsed = parse(JSON.stringify({ version: 7, state: { ...state, saveVersion: 7 } }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.state.hives[0]!.nectar).toBe((before + carrying) * 2) // v10 удваивает нектар
    expect(parsed.data.state.bees.every((b) => b.state === 'Idle')).toBe(true)
    expect(checkInvariants(parsed.data.state)).toEqual([])
    catchUp(parsed.data.state, START + 60_000)
    expect(checkInvariants(parsed.data.state)).toEqual([])
  })
})

describe('v9 → v10: неспешные пчёлы', () => {
  it('нектар удваивается, груз и резервы пересчитываются под рейс по 3, игра идёт дальше', () => {
    const state = initializeGame(START)
    catchUp(state, START + 1000) // обе пчёлы летят к цветнику
    const old = structuredClone(state) as any
    // Так выглядело сохранение v9: по 1 нектару за рейс, улей 30, цветник 18.
    old.saveVersion = 9
    old.hives[0].nectar = 28
    old.hives[0].reservedNectar = 2
    old.flowers[0].nectar = 9
    old.flowers[0].reservedNectar = 2
    old.stats.nectarDelivered = 40
    const parsed = parse(JSON.stringify({ version: 9, state: old }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const loaded = parsed.data.state
    expect(loaded.hives[0]).toMatchObject({ nectar: 54, reservedNectar: 6 }) // 56 не помещается рядом с резервом 6 при пределе 60
    expect(loaded.flowers[0]).toMatchObject({ nectar: 18, reservedNectar: 6 })
    expect(loaded.stats.nectarDelivered).toBe(80)
    expect(checkInvariants(loaded)).toEqual([])
    catchUp(loaded, START + 60_000)
    expect(checkInvariants(loaded)).toEqual([])
  })
})

describe('v15 → v16: долины больше нет', () => {
  it('участки и постройки долины возвращаются деньгами, пчёлы переселяются во двор', () => {
    const state = midGame()
    const raw = JSON.parse(JSON.stringify({ version: 15, state, hintsDone: [] }))
    raw.state.saveVersion = 15
    raw.state.plots.push({ id: 'g3', unlocked: true }, { id: 'g4', unlocked: false })
    const hive = { ...raw.state.hives[0], id: raw.state.nextId++, x: 0.4, y: 12.3, level: 2, honey: 0, nectar: 0 }
    const bed = { ...raw.state.flowers[0], id: raw.state.nextId++, x: 0.4, y: 14.4, variety: 'lavender', level: 1 }
    raw.state.hives.push(hive)
    raw.state.flowers.push(bed)
    raw.state.bees.push({ ...raw.state.bees[0], id: raw.state.nextId++, hiveId: hive.id })
    const coins = raw.state.coins
    const result = parse(JSON.stringify(raw))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const s = result.data.state
    expect(s.plots.map((p) => p.id)).toEqual(['g0', 'g1', 'g2'])
    expect(s.hives.every((h) => h.y < 12) && s.flowers.every((f) => f.y < 12)).toBe(true)
    expect(s.bees.every((b) => s.hives.some((h) => h.id === b.hiveId))).toBe(true)
    // участок 1500 + улей (160 + надставка 60) × 5 + лавандовая грядка × 5
    expect(s.coins).toBeGreaterThan(coins + 1500 + 1100)
    expect(checkInvariants(s)).toEqual([])
  })
})

describe('v16 → v17: у лавки 8 уровней', () => {
  it.each([
    [5, 5],
    [7, 6],
    [10, 7],
    [12, 8],
  ])('уровень %i становится %i', (from, to) => {
    const state = midGame()
    state.coins = 10_000
    const slot = allSlots().find((x) => x.kind === 'shop')!
    expect(placeBuilding(state, 'shop', slot.id).ok).toBe(true)
    state.shop!.level = from
    const raw = { version: 16, state: { ...state, saveVersion: 16 }, hintsDone: [] }
    const result = parse(JSON.stringify(raw))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data.state.shop?.level).toBe(to)
  })
})
