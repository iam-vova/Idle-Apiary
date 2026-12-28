import { describe, it, expect, vi } from 'vitest'
import { decodeGlade, gladeStorage } from './glade'
import { chapterPreset } from './chapter-preset'
import { buyTicket, bindGlade, gladeRewards, moveGuest, summon } from '../game/commands/glade'
import {
  drawOdds,
  repeatAmber,
  type Glade,
  GLADE,
  GUESTS,
  STARS,
  blankMarks,
  startGlade,
  guarantees,
  type Guest,
} from '../game/model/glade'
import { slotOf } from '../game/world/slots'
import { workRate, lunarDelivery } from '../game/systems/glade'
import { CONFIG, nectarCapacity, GLADE_RULES as r } from '../game/model/config'
import { tick } from '../game/systems/simulation'
import { catchUp } from '../game/systems/clock'
import * as commands from '../game/commands/commands'
import { checkInvariants } from '../game/systems/invariants'
import { hiveThroughput } from '../view-models/hive-status'
import { parseAtlas, parseSkeleton } from '../rendering/spine/skeleton'
import { beeLookPage, beeLookPages, beeSpine } from '../rendering/spine/assets'
import page from '../assets/spine/glade/glade.atlas?raw'
import companions from '../assets/spine/glade/visitors.json?raw'
import blossom from '../assets/spine/glade/bloom.json?raw'

const memory = () => {
  const items = new Map<string, string>()
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  }
}
const queenProfile = (): Glade => ({ ...startGlade(), wish: 'queen' })
const many = (): Glade => ({ ...queenProfile(), tickets: 150 })
describe('Цветочная поляна · правила призыва', () => {
  it('первый билет бесплатный, второй стоит ровно 100 янтаря', () => {
    const g = queenProfile()
    expect(g.tickets).toBe(1)
    expect(buyTicket({ ...g, amber: 99 })).toBeNull()
    expect(buyTicket({ ...g, amber: 100 })).toMatchObject({ amber: 0, tickets: 2 })
    const result = summon(g, 0.25, 0.01)!
    expect(result.profile.tickets).toBe(0)
    expect(summon(result.profile, 0, 0)).toBeNull()
    expect(summon(g, 1, 0)).toBeNull()
    expect(summon(g, Number.NaN, 0.9)).toBeNull()
    expect(summon(g, 0.1, -0.4)).toBeNull()
    expect(g).toEqual(queenProfile())
  })
  it('базовые шансы 75/22/3 и обе половины 50/50', () => {
    const tally = { 3: 0, 4: 0, 5: 0 }
    for (let i = 0; i < 1000; i++) tally[STARS[summon(queenProfile(), (i + 0.5) / 1000, 0.9)!.prize.kind]]++
    expect(tally).toEqual({ 3: 750, 4: 220, 5: 30 })
    expect(summon(queenProfile(), 0.029, 0.4999)!.prize.kind).toBe('queen')
    expect(summon(queenProfile(), 0.029, 0.5)!.prize.kind).toBe('luna')
  })
  it('4★ на пятом призыве не отменяет естественную 5★', () => {
    const g = { ...many(), sinceEpic: 4, sinceLegend: 4 }
    expect(guarantees(g)).toEqual({ epic: 1, legendary: 6 })
    expect(summon(g, 0.9, 0.1)!.prize.kind).toBe('bolt')
    expect(summon(g, 0.02, 0.1)!.prize.kind).toBe('queen')
  })
  it('первый гарант через 10, затем 20, после Лунной гарантирована королева даже после загрузки', () => {
    let g = many()
    for (let i = 1; i <= 30; i++) {
      const hit = summon(g, 0.99, 0.99)!
      expect(hit.prize.kind).toBe(i === 10 ? 'luna' : i === 30 ? 'queen' : i % 5 === 0 ? 'fairy' : 'blueberry')
      const parsed = decodeGlade(JSON.stringify(hit.profile))
      if (!parsed.ok) throw Error(parsed.reason)
      g = parsed.data
      expect(g.guaranteed).toBe(i >= 10 && i < 30)
    }
    expect(guarantees(g)).toEqual({ epic: 5, legendary: 20 })
  })
  it('ранняя легендарная обнуляет оба счётчика, следующий гарант работает и при раннем выпадении', () => {
    const a = summon({ ...many(), sinceEpic: 3, sinceLegend: 3 }, 0, 0.7)!.profile
    expect(a).toMatchObject({ first: false, guaranteed: true, sinceEpic: 0, sinceLegend: 0 })
    const b = summon(a, 0.01, 0.97)!
    expect(b.prize.kind).toBe('queen')
    expect(b.profile.guaranteed).toBe(false)
  })
  it.each([
    [0.8, 20],
    [0.18, 50],
    [0, 100],
  ] as const)('повторы при значении %s повышают уровень, после пятого дают %s янтаря', (value, refund) => {
    let g = many()
    for (let i = 0; i < 6; i++) {
      const hit = summon({ ...g, sinceEpic: 0, sinceLegend: 0 }, value, 0.1)!
      expect(hit.prize).toMatchObject({ previous: i, level: Math.min(i + 1, 5), refund: i === 5 ? refund : 0 })
      g = hit.profile
    }
    expect(g.amber).toBe(refund)
  })
})
describe('Янтарь за пчелу максимального уровня', () => {
  it.each(GUESTS)('%s повышается до 5, за шестое и седьмое выпадения янтарь сохраняется ровно один раз', (id) => {
    const tier = STARS[id]
    const amount = { 3: 20, 4: 50, 5: 100 }[tier]
    const roll = { 3: 0.7, 4: 0.1, 5: 0.01 }[tier]
    const pool = GUESTS.filter((k) => STARS[k] === tier)
    const pick = tier === 5 ? 0.2 : (pool.indexOf(id) + 0.5) / pool.length
    expect(r.maxLevel).toBe(5)
    expect(r.skills[id]).toHaveLength(r.maxLevel)
    expect(repeatAmber(id, 4)).toBe(0)
    expect(repeatAmber(id, 5)).toBe(amount)
    const store = memory()
    let g: Glade = {
      ...queenProfile(),
      wish: id === 'luna' ? 'luna' : 'queen',
      collection: { [id]: 4 },
      tickets: 3,
      amber: 17,
    }
    for (let i = 0; i < 3; i++) {
      const before = structuredClone(g)
      const hit = commands.summon(g, roll, pick)
      expect(g).toEqual(before)
      if (!hit.ok) throw new Error('Призыв не состоялся')
      const balance = 17 + i * amount
      expect(hit.prize).toMatchObject({
        kind: id,
        level: 5,
        previous: i === 0 ? 4 : 5,
        refund: i === 0 ? 0 : amount,
        amberAfter: balance,
      })
      expect(hit.profile.collection).toEqual({ [id]: 5 })
      expect(gladeStorage(store).write(hit.profile)).toBe(true)
      g = gladeStorage(store).initial
      expect(g).toMatchObject({ amber: balance, tickets: 2 - i, total: i + 1 })
      expect(gladeStorage(store).initial).toEqual(g)
    }
    expect(commands.summon(g, roll, pick).ok).toBe(false)
    expect(g.amber).toBe(17 + 2 * amount)
  })
  it('максимум одной пчелы не влияет на повышение другой той же редкости', () => {
    const g = { ...queenProfile(), collection: { berry: 5, mint: 4 } }
    const hit = summon(g, 0.8, 0.5)!
    expect(hit.profile).toMatchObject({ collection: { berry: 5, mint: 5 }, amber: 0 })
    expect(hit.prize.refund).toBe(0)
  })
  it('максимум у другой легендарной даёт янтарь и сохраняет правило 50/50', () => {
    const g = { ...queenProfile(), tickets: 2, collection: { queen: 5, luna: 5 } }
    const miss = summon(g, 0, 0.8)!
    expect(miss.profile).toMatchObject({ guaranteed: true, amber: 100 })
    const hit = summon(miss.profile, 0, 0.8)!
    expect(hit.prize.kind).toBe('queen')
    expect(hit.profile).toMatchObject({ guaranteed: false, amber: 200 })
  })
})

describe('Награды, переигрывание и защита сохранений', () => {
  it('при загрузке старого прогресса и повторном открытии выдаёт только разницу', () => {
    const m = { orders: 30, steps: 4, finished: false }
    const g = gladeRewards(startGlade(), 'apiary', m, ['honey', 'honey'])
    expect(g).toMatchObject({ orders: 30, tickets: 2, amber: 380 })
    expect(gladeRewards(g, 'apiary', m, ['honey'])).toBe(g)
    expect(gladeRewards(g, 'apiary', blankMarks(), [])).toBe(g)
    const win = gladeRewards(g, 'apiary', { ...m, finished: true, steps: 6 }, ['honey'])
    expect(win).toMatchObject({ tickets: 4, amber: 480 })
    expect(gladeRewards(win, 'apiary', { ...m, finished: true, steps: 6 }, ['honey'])).toBe(win)
  })
  it('заказы копятся между прохождениями, достижения при новой игре повторно не выдаются', () => {
    const g = gladeRewards(startGlade(), 'apiary', { ...blankMarks(), orders: 29 }, ['a'])
    const h = gladeRewards(g, 'apiary', { ...blankMarks(), orders: 1 }, ['a'], true)
    expect(h).toMatchObject({ orders: 30, tickets: 2, amber: 180 })
  })
  it('банка и статуя дают по четыре награды, их отметки хранятся отдельно', () => {
    let g = startGlade()
    for (const story of ['jar', 'statue'] as const) {
      for (let i = 1; i <= 4; i++) g = gladeRewards(g, story, { orders: 0, steps: i, finished: i === 4 }, [])
    }
    expect(g).toMatchObject({ amber: 600, tickets: 5 })
  })
  it('вторая вкладка не перезаписывает приз, резервная копия восстанавливается', () => {
    const store = memory(),
      a = gladeStorage(store),
      b = gladeStorage(store)
    expect(a.write(many())).toBe(true)
    expect(b.write(startGlade())).toBe(false)
    expect(b.blocked).toBe(true)
    const hit = summon(many(), 0.01, 0.7)!.profile
    expect(a.write(hit)).toBe(true)
    expect(gladeStorage(store).initial).toEqual(hit)
    store.setItem('idle-apiary.glade', 'broken')
    expect(gladeStorage(store).initial).toEqual(many())
  })
  it('отклоняет неизвестную версию, отрицательные значения и неверные назначения', () => {
    for (const invalid of [
      { tickets: -1 },
      { collection: { unknown: 2 } },
      { collection: { queen: 6 } },
      { sinceEpic: 5 },
      { sinceLegend: 10 },
      { homes: { ...startGlade().homes, jar: { 'g0:h1': 'berry' } } },
    ]) {
      expect(decodeGlade(JSON.stringify({ ...many(), ...invalid })).ok).toBe(false)
    }
    const store = memory()
    store.setItem('idle-apiary.glade', '{"version":3}')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(gladeStorage(store).blocked).toBe(true)
    } finally {
      warn.mockRestore()
    }
  })
})
function crew(id: Guest) {
  const game = chapterPreset(3).game,
    hive = game.hives[0]!,
    other = game.hives[1]!
  const first = slotOf(hive)!.id,
    second = slotOf(other)!.id
  const g = moveGuest({ ...startGlade(), collection: { [id]: 1 } }, game, 'apiary', first, id)!
  bindGlade(g, game, 'apiary')
  return { game, hive, other, first, second, g }
}
describe('Заселение и работа в ульях', () => {
  it('переносит один вид между ульями и хранит назначение отдельно от партии', () => {
    const { game, hive, other, g, first, second } = crew('berry')
    expect(moveGuest(g, game, 'apiary', first, 'bolt')).toBeNull()
    expect(moveGuest(g, game, 'apiary', 'unknown', 'berry')).toBeNull()
    const old = JSON.stringify(game)
    const moved = moveGuest(g, game, 'apiary', second, 'berry')!
    bindGlade(moved, game, 'apiary')
    expect(hive[GLADE]).toBeUndefined()
    expect(other[GLADE]?.kind).toBe('berry')
    expect(JSON.stringify(game)).toBe(old)
    expect(g.homes.apiary[first]).toBe('berry')
    expect(moved.homes.apiary).toEqual({ [second]: 'berry' })
    bindGlade(moved, game, 'jar')
    expect(other[GLADE]).toBeUndefined()
    expect(moveGuest(moved, game, 'apiary', second, null)!.homes.apiary).toEqual({})
  })
  it('пойманная редкая не становится особой, улей без сборщиц недоступен', () => {
    const { game, hive, g, first } = crew('queen')
    const id = hive[GLADE]!.beeId
    game.rareBees = [{ kind: 'golden', beeId: id, trips: 0 }]
    bindGlade(g, game, 'apiary')
    expect(hive[GLADE]!.beeId).not.toBe(id)
    game.bees = game.bees.filter((b) => b.hiveId !== hive.id || b.id === id)
    bindGlade(g, game, 'apiary')
    expect(hive[GLADE]).toBeUndefined()
    expect(moveGuest(g, game, 'apiary', first, 'queen')).toBeNull()
  })
  it('полёт и сбор учитываются в своих фазах и в прогнозе улья', () => {
    for (const kind of ['berry', 'mint', 'bolt', 'queen'] as const) {
      const { game, hive } = crew(kind)
      const id = hive[GLADE]!.beeId
      expect(workRate({ id, state: 'Returning' }, hive)).toBe({ berry: 1.15, mint: 1, bolt: 1.5, queen: 1.1 }[kind])
      expect(workRate({ id, state: 'Collecting' }, hive)).toBe(kind === 'mint' ? 1.25 : 1)
      expect(workRate({ id: id + 1, state: 'Returning' }, hive)).toBe(kind === 'queen' ? 1.1 : 1)
      const withGuest = hiveThroughput(game, hive).bees
      delete hive[GLADE]
      expect(withGuest).toBeGreaterThan(hiveThroughput(game, hive).bees)
    }
  })
  it('Лунная не залезает в резерв летящих сборщиц', () => {
    const { game, hive } = crew('luna')
    const bee = game.bees.find((b) => b.id === hive[GLADE]!.beeId)!
    bee.carryingNectar = 1
    hive.reservedNectar = 2
    hive.nectar = nectarCapacity(CONFIG, hive) - 3
    const before = game.stats.nectarDelivered
    lunarDelivery(game, hive, bee, CONFIG)
    lunarDelivery(game, hive, bee, CONFIG)
    expect(game.stats.nectarDelivered).toBe(before + 1)
    expect(hive.nectar + hive.reservedNectar).toBe(nectarCapacity(CONFIG, hive))
  })
  it('Фея продлевает полив, Черничка увеличивает восстановление нектара', () => {
    const run = (kind: Guest) => {
      const { game } = crew(kind),
        bed = game.flowers[0]!
      bed.water = 10
      bed.nectar = 0
      tick(game, 0.1)
      return bed
    }
    const base = run('berry')
    expect(run('fairy').water).toBeCloseTo(10 - 0.1 / 1.25)
    expect(run('blueberry').nectar).toBeCloseTo(base.nectar * 1.08)
  })
  it.each(GUESTS)('симуляция с %s сохраняет запасы и резервы при смене улья', (kind) => {
    const { game, g, second } = crew(kind)
    for (let step = 0; step < 1200; step++) {
      if (step === 42) bindGlade(moveGuest(g, game, 'apiary', second, kind)!, game, 'apiary')
      tick(game, 0.1)
      if (step % 37 === 0) expect(checkInvariants(game)).toEqual([])
    }
    expect(checkInvariants(game)).toEqual([])
  })
})
it('команды отказывают без мутаций до записи', () => {
  const game = chapterPreset(3).game
  const g = { ...startGlade(), tickets: 0 }
  const before = JSON.stringify([game, g])
  expect(commands.buyTicket(g).ok).toBe(false)
  expect(commands.summon(g, 0.1, 0.2).ok).toBe(false)
  expect(commands.moveGuest(g, game, 'apiary', slotOf(game.hives[0]!)!.id, 'mint').ok).toBe(false)
  expect(JSON.stringify([game, g])).toBe(before)
})
it('догоняющий расчёт после загрузки совпадает с покадровой симуляцией', () => {
  const { game, g, second } = crew('queen')
  const profile = moveGuest({ ...g, collection: { queen: 1, luna: 2 } }, game, 'apiary', second, 'luna')!
  const afterLoad = JSON.parse(JSON.stringify(game)) as typeof game
  bindGlade(profile, game, 'apiary')
  bindGlade(profile, afterLoad, 'apiary')
  const start = game.lastUpdatedAt
  for (let frame = 1; frame <= 1000; frame++) catchUp(game, start + frame * 60)
  catchUp(afterLoad, start + 60000)
  expect(afterLoad).toEqual(game)
  expect(checkInvariants(game)).toEqual([])
})
describe('Spine 4.2', () => {
  it('каждый облик на карте зарегистрирован как отдельный спрайт, есть обе плотности', () => {
    const pages = import.meta.glob('../assets/spine/bee/glade-*.webp')
    const loaded = new Set<string>()
    for (const id of GUESTS) {
      const name = 'glade-' + id
      for (const suffix of ['', '-half']) expect(pages['../assets/spine/bee/' + name + suffix + '.webp']).toBeDefined()
      const texture = beeLookPage(name)
      expect(beeLookPages).toContain(texture)
      expect(texture).not.toEqual(beeSpine.page)
      loaded.add(texture)
    }
    expect(loaded.size).toBe(GUESTS.length)
  })
  it('отдельный прилёт 5★ начинается у цветка и возвращается к исходной позе без скачка', () => {
    const json = JSON.parse(companions)
    const data = parseSkeleton(json, parseAtlas(page))
    const flight = json.animations.legendary.bones
    expect(data.animations.legendary?.duration).toBe(2)
    expect(flight.root.translate[0]).toMatchObject({ x: 0, y: -188 })
    expect(flight.root.translate.at(-1)).toMatchObject({ x: 0, y: 0 })
    expect(flight.root.rotate.at(-1).value).toBe(0)
    expect(flight.root.scale.at(-1)).toMatchObject({ x: 1, y: 1 })
    expect(flight.wingFront.rotate).not.toEqual(json.animations.summon.bones.wingFront.rotate)
  })
  it('находит все вложения в атласе и загружает скины и клипы в проигрывателе игры', () => {
    const regions = parseAtlas(page)
    for (const raw of [companions, blossom]) {
      const json = JSON.parse(raw)
      const data = parseSkeleton(json, regions)
      expect(json.skeleton.spine).toMatch(/^4\.2\./)
      for (const skin of json.skins)
        for (const slot of Object.values(skin.attachments) as Record<string, { path?: string }>[]) {
          for (const [name, att] of Object.entries(slot))
            expect(regions.has(att.path ?? name), att.path ?? name).toBe(true)
        }
      if (raw === companions) for (const id of GUESTS) expect(data.skins.has(id)).toBe(true)
      for (const clip of raw === companions
        ? ['idle', 'collect', 'fly', 'happy', 'blink', 'welcome', 'summon']
        : ['idle', 'bloom']) {
        expect(data.animations[clip]!.duration).toBeGreaterThan(0)
      }
    }
  })
})

describe('Выбор цели 5★', () => {
  it('без выбора не расходует первый билет и не принимает цели 3★/4★', () => {
    const fresh = startGlade()
    expect(commands.summon(fresh, 0, 0).ok).toBe(false)
    for (const id of GUESTS) {
      const outcome = commands.chooseLegend(fresh, id)
      expect(outcome.ok).toBe(STARS[id] === 5)
      if (outcome.ok) expect(outcome.profile).toEqual({ ...fresh, wish: id })
    }
    expect(fresh).toEqual(startGlade())
  })
  it('цель не меняет ни вероятности, ни результат случайного выбора 3★ и 4★', () => {
    const counts: Record<string, number> = {}
    for (const roll of [0.04, 0.9]) {
      for (let i = 0; i < 60; i++) {
        const a = summon(many(), roll, i / 60)!
        const b = summon({ ...many(), wish: 'luna' }, roll, i / 60)!
        expect(a.prize.kind).toBe(b.prize.kind)
        counts[a.prize.kind] = (counts[a.prize.kind] ?? 0) + 1
      }
    }
    expect(counts).toEqual({ berry: 20, mint: 20, blueberry: 20, bolt: 30, fairy: 30 })
  })
  it.each(['luna', 'queen'] as const)('цель %s получает свою половину, затем гарант при промахе', (wish) => {
    const g = { ...many(), wish }
    expect(summon(g, 0.01, 0.49999)!.prize.kind).toBe(wish)
    const miss = summon(g, 0.01, 0.5)!
    expect(miss.prize.kind).not.toBe(wish)
    expect(miss.profile.guaranteed).toBe(true)
    const middle = summon(miss.profile, 0.87, 0.1)!
    const recovered = decodeGlade(JSON.stringify(middle.profile))
    if (!recovered.ok) throw Error(recovered.reason)
    const next = summon(recovered.data, 0.01, 0.99)!
    expect(next.prize.kind).toBe(wish)
    expect(next.profile.guaranteed).toBe(false)
  })
  it('переход между целями не стоит билетов и переносит оба счётчика и гарант', () => {
    const g = { ...many(), guaranteed: true, first: false, sinceLegend: 19, sinceEpic: 4 }
    const next = commands.chooseLegend(g, 'luna')
    if (!next.ok) throw Error(next.error)
    expect(next.profile).toEqual({ ...g, wish: 'luna' })
    expect(summon(next.profile, 0.99, 0.9)!.prize.kind).toBe('luna')
    expect(g.wish).toBe('queen')
  })
  it('показывает актуальные проценты на каждом из гарантов', () => {
    expect(drawOdds(many())).toEqual({ 3: 75, 4: 22, 5: 3 })
    expect(drawOdds({ ...many(), sinceEpic: 4 })).toEqual({ 3: 0, 4: 97, 5: 3 })
    expect(drawOdds({ ...many(), sinceLegend: 9 })).toEqual({ 3: 0, 4: 0, 5: 100 })
  })
  it('продолжает партию v1 с сохранением ресурсов и гарантированной королевы', () => {
    const { wish, ...stored } = {
      ...many(),
      amber: 125,
      guaranteed: true,
      first: false,
      sinceLegend: 19,
      collection: { mint: 3 },
    }
    const v1 = { ...stored, version: 1 }
    const saved = decodeGlade(JSON.stringify(v1))
    if (!saved.ok) throw Error(saved.reason)
    expect(saved.data).toEqual({ ...stored, wish: 'queen' })
    expect(summon(saved.data, 0.94, 0.9)!.prize.kind).toBe('queen')
    expect(decodeGlade(JSON.stringify({ ...v1, guaranteed: false }))).toMatchObject({ ok: true, data: { wish: null } })
    expect(decodeGlade(JSON.stringify({ ...many(), wish: 'mint' })).ok).toBe(false)
  })
})
