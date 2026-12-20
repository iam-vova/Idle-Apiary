// «Восковой шедевр»: ульи дают мёд и соты (больше пчёл и выше уровень — больше сот), воскоплавка переплавляет соты
// в воск и отливает из него бруски, из брусков лепятся детали статуи под покрывалом.
import type { GameState, Hive, StatuePartId, StatueState } from '../model/state'
import { emit } from '../commands/events'
import type { CommandResult } from '../commands/commands'

export interface StatuePart {
  id: StatuePartId
  title: string
  /** Восковых брусков на деталь. */
  bars: number
  /** Воска в детали (бруски × воск бруска): прогресс сценария. */
  wax: number
  /** Секунды работы мастерской. */
  time: number
  /** Нужный уровень мастерской. */
  workshop: number
  coins?: number
}

/**
 * Детали статуи — заготовки, по которым не угадать целое: что получится, игрок узнаёт, только сняв покрывало.
 * Финальная сборка — последней, когда готово всё остальное.
 */
/** Воска на один брусок и секунды его отливки на 1-м уровне воскоплавки. */
export const BAR_WAX = 4
const BAR_TIME = 4
const part = (p: Omit<StatuePart, 'wax'>): StatuePart => ({ ...p, wax: p.bars * BAR_WAX })
export const STATUE_PARTS: readonly StatuePart[] = [
  part({ id: 'base', title: 'Большая заготовка', bars: 25, time: 20, workshop: 1 }),
  part({ id: 'body', title: 'Округлая заготовка', bars: 50, time: 30, workshop: 1 }),
  part({ id: 'head', title: 'Малая заготовка', bars: 38, time: 25, workshop: 2 }),
  part({ id: 'wings', title: 'Тонкие пластины', bars: 62, time: 35, workshop: 3 }),
  part({ id: 'decor', title: 'Мелкие узоры', bars: 25, time: 25, workshop: 3 }),
  part({ id: 'final', title: 'Финальная сборка', bars: 38, time: 40, workshop: 5, coins: 500 }),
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
  /** Сот с одной сваренной порции мёда: база и прибавка за каждый уровень улья после первого. */
  combPerHoney: 0.8,
  combPerLevel: 0.2,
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

/** Сот с одной порции мёда: чем выше уровень улья, тем больше (пчёлы — тем, что варят больше мёда). */
export const combPerHoney = (hive: Hive) => STATUE_RULES.combPerHoney + STATUE_RULES.combPerLevel * (hive.level - 1)
/** Секунды отливки бруска на уровне воскоплавки: быстрее с каждым уровнем, как плавка. */
export const barTime = (level: number) => BAR_TIME / (STATUE_RULES.melt[level - 1] ?? 1)
export const hiveWaxCap = (hive: Hive) => STATUE_RULES.waxPerLevel * hive.level
export const partOf = (id: StatuePartId) => STATUE_PARTS.find((p) => p.id === id)!
/** Цена мастерской на следующий уровень; null — уже пятый. */
export const workshopPrice = (s: StatueState) => STATUE_RULES.workshop[s.workshop] ?? null

export function createStatue(): StatueState {
  return { pedestal: false, workshop: 0, raw: 0, wax: 0, bars: 0, cast: null, parts: [], craft: null, revealed: false }
}

export type PartBlock = 'pedestal' | 'busy' | 'workshop' | 'wax' | 'coins' | 'parts' | null
/** Почему деталь сейчас не начать (null — можно). */
export function partBlock(state: GameState, part: StatuePart): PartBlock {
  const s = state.statue!
  if (!s.pedestal) return 'pedestal'
  if (s.craft) return 'busy'
  if (s.workshop < part.workshop) return 'workshop'
  if (part.id === 'final' && s.parts.length < STATUE_PARTS.length - 1) return 'parts'
  if ((s.bars ?? 0) < part.bars) return 'wax'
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
  s.bars = (s.bars ?? 0) - part.bars
  state.coins -= part.coins ?? 0
  s.craft = { part: id, progress: 0 }
  return { ok: true }
}

/** Сваренная порция мёда: соты в улей (до вместимости). */
export function addComb(hive: Hive) {
  hive.wax = Math.min(hiveWaxCap(hive), (hive.wax ?? 0) + combPerHoney(hive))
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

/**
 * Шаг воскоплавки: сама забирает соты (с 4-го уровня), переплавляет их в воск, отливает из воска бруски
 * и лепит деталь статуи.
 */
export function stepStatue(state: GameState, dt: number) {
  const s = state.statue
  if (!s || s.workshop === 0) return
  if (s.workshop >= STATUE_RULES.autoWax) for (const hive of state.hives) takeComb(state, hive)
  const melted = Math.min(s.raw, STATUE_RULES.melt[s.workshop - 1]! * dt)
  s.raw -= melted
  s.wax += melted
  // отливка: брусок начинается, когда набрался воск на него; дробный остаток времени переходит на следующий
  let t = dt
  while (t > 0) {
    if (s.cast == null) {
      if (s.wax + 1e-9 < BAR_WAX) break
      s.wax -= BAR_WAX
      s.cast = 0
    }
    const need = barTime(s.workshop) - s.cast
    if (t < need) {
      s.cast += t
      break
    }
    t -= need
    s.cast = null
    s.bars = (s.bars ?? 0) + 1
  }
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
