// «Восковой шедевр»: ульи дают мёд и соты, мастерская переплавляет соты в воск и лепит детали статуи под покрывалом.
// Главная развилка — специализация ульев: мёд приносит монеты на развитие, воск — материал для статуи.
import type { GameState, Hive, HiveSpec, StatuePartId, StatueState } from '../model/state'
import { emit } from '../commands/events'
import type { CommandResult } from '../commands/commands'

export interface StatuePart {
  id: StatuePartId
  title: string
  /** Чистого воска на деталь. */
  wax: number
  /** Секунды работы мастерской. */
  time: number
  /** Нужный уровень мастерской. */
  workshop: number
  coins?: number
}

/** Детали статуи. Финальная сборка — последней, когда готово всё остальное. */
export const STATUE_PARTS: readonly StatuePart[] = [
  { id: 'base', title: 'Основание', wax: 100, time: 20, workshop: 1 },
  { id: 'body', title: 'Туловище', wax: 200, time: 30, workshop: 1 },
  { id: 'head', title: 'Голова', wax: 150, time: 25, workshop: 2 },
  { id: 'wings', title: 'Крылья', wax: 250, time: 35, workshop: 3 },
  { id: 'decor', title: 'Декоративные детали', wax: 100, time: 25, workshop: 3 },
  { id: 'final', title: 'Финальная сборка', wax: 150, time: 40, workshop: 5, coins: 500 },
]
/** Весь воск статуи: прогресс сценария (и отметки открытий) считается от него. */
export const STATUE_WAX = STATUE_PARTS.reduce((sum, p) => sum + p.wax, 0)

export const STATUE_RULES = {
  /** Цена постамента — первый этап. */
  pedestal: 60,
  /** Цена постройки мастерской (уровень 1) и улучшений до 2…5. */
  workshop: [120, 300, 600, 1000, 1500],
  /** Чистого воска в секунду: переплавка сот по уровню мастерской. */
  melt: [1, 1.4, 1.8, 2.5, 3],
  /** С какого уровня мастерская сама забирает соты из ульев — без сбора мёда. */
  autoWax: 4,
  /** Сот с одной сваренной порции мёда и множитель цены мёда по специализации улья. */
  spec: {
    none: { wax: 1, honey: 1 },
    honey: { wax: 0.25, honey: 1.8 },
    wax: { wax: 2.6, honey: 0.4 },
  } satisfies Record<HiveSpec | 'none', { wax: number; honey: number }>,
  /** Сот в улье — не больше, чем мёда: полный улей ждёт сбора. */
  waxPerLevel: 15,
  /** Мёд продаётся дороже кампании: на него живёт хозяйство. */
  price: 1.5,
}

export const WORKSHOP_TITLES = [
  'Очистка и плавление воска',
  'Крупные детали',
  'Мелкие детали',
  'Сама забирает соты из ульев',
  'Финальная сборка и полировка',
]

export const specOf = (hive: Hive) => STATUE_RULES.spec[hive.spec ?? 'none']
export const hiveWaxCap = (hive: Hive) => STATUE_RULES.waxPerLevel * hive.level
export const partOf = (id: StatuePartId) => STATUE_PARTS.find((p) => p.id === id)!
/** Цена мастерской на следующий уровень; null — уже пятый. */
export const workshopPrice = (s: StatueState) => STATUE_RULES.workshop[s.workshop] ?? null

export function createStatue(): StatueState {
  return { pedestal: false, workshop: 0, raw: 0, wax: 0, parts: [], craft: null, revealed: false }
}

export type PartBlock = 'pedestal' | 'busy' | 'workshop' | 'wax' | 'coins' | 'parts' | null
/** Почему деталь сейчас не начать (null — можно). */
export function partBlock(state: GameState, part: StatuePart): PartBlock {
  const s = state.statue!
  if (!s.pedestal) return 'pedestal'
  if (s.craft) return 'busy'
  if (s.workshop < part.workshop) return 'workshop'
  if (part.id === 'final' && s.parts.length < STATUE_PARTS.length - 1) return 'parts'
  if (s.wax < part.wax) return 'wax'
  if (state.coins < (part.coins ?? 0)) return 'coins'
  return null
}

export function buildPedestal(state: GameState): CommandResult {
  const s = state.statue
  if (!s || s.pedestal) return { ok: false, error: 'notFound' }
  if (state.coins < STATUE_RULES.pedestal) return { ok: false, error: 'notEnoughCoins' }
  state.coins -= STATUE_RULES.pedestal
  s.pedestal = true
  return { ok: true }
}

/** Построить мастерскую или поднять её уровень. */
export function upgradeWorkshop(state: GameState): CommandResult {
  const s = state.statue
  if (!s) return { ok: false, error: 'notFound' }
  const price = workshopPrice(s)
  if (price === null) return { ok: false, error: 'maxLevel' }
  if (state.coins < price) return { ok: false, error: 'notEnoughCoins' }
  state.coins -= price
  s.workshop += 1
  return { ok: true }
}

export function startPart(state: GameState, id: StatuePartId): CommandResult {
  const s = state.statue
  const part = STATUE_PARTS.find((p) => p.id === id)
  if (!s || !part || s.parts.includes(id)) return { ok: false, error: 'notFound' }
  const block = partBlock(state, part)
  if (block === 'coins') return { ok: false, error: 'notEnoughCoins' }
  if (block) return { ok: false, error: 'notReady' }
  s.wax -= part.wax
  state.coins -= part.coins ?? 0
  s.craft = { part: id, progress: 0 }
  return { ok: true }
}

export function setHiveSpec(state: GameState, hiveId: number, spec: HiveSpec | null): CommandResult {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!state.statue || !hive) return { ok: false, error: 'notFound' }
  if (spec) hive.spec = spec
  else delete hive.spec
  return { ok: true }
}

/** Сваренная порция мёда: соты в улей (до вместимости). */
export function addComb(hive: Hive) {
  hive.wax = Math.min(hiveWaxCap(hive), (hive.wax ?? 0) + specOf(hive).wax)
}

/** Сбор мёда: целые соты уходят в мастерскую. */
export function takeComb(state: GameState, hive: Hive): number {
  if (!state.statue) return 0
  const comb = Math.floor(hive.wax ?? 0)
  if (comb <= 0) return 0
  hive.wax! -= comb
  state.statue.raw += comb
  return comb
}

/** Шаг мастерской: сама забирает соты (с 4-го уровня), переплавляет их в воск и работает над деталью. */
export function stepStatue(state: GameState, dt: number) {
  const s = state.statue
  if (!s || s.workshop === 0) return
  if (s.workshop >= STATUE_RULES.autoWax) for (const hive of state.hives) takeComb(state, hive)
  const melted = Math.min(s.raw, STATUE_RULES.melt[s.workshop - 1]! * dt)
  s.raw -= melted
  s.wax += melted
  if (!s.craft) return
  s.craft.progress += dt
  const part = partOf(s.craft.part)
  if (s.craft.progress + 1e-9 < part.time) return
  s.parts.push(part.id)
  s.craft = null
  if (state.jar) state.jar.filled += part.wax
  emit(state, { type: 'statuePart', part: part.id })
}

/** Покрывало снимается, когда собрана последняя деталь и игрок открыл статую. */
export function revealStatue(state: GameState): CommandResult {
  const s = state.statue
  if (!s || s.parts.length < STATUE_PARTS.length) return { ok: false, error: 'notReady' }
  s.revealed = true
  return { ok: true }
}
