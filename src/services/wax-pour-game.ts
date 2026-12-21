/**
 * Мини-игра «Отливка воска» («Восковой шедевр»): три формы подряд — круглая, брусок, сота, в случайном порядке.
 * Зажал — воск льётся, отпустил — струя стихает (чуть доливается по инерции). Цель — остановиться в отмеченной зоне.
 * Перелил через край — форма испорчена. Из круглой формы и соты выходят свечи, из бруска — брусок (waxItems).
 * Кампания — изделия на склад воскоплавки (для заказов); «Восковой шедевр» — восковые бруски прямо к статуе (waxStatueBars):
 * по смыслу мини-игра там льёт воск для статуи, а не товар на продажу.
 */
export type WaxMold = 'round' | 'bar' | 'hex'
export const WAX_MOLDS: readonly WaxMold[] = ['round', 'bar', 'hex']
export const WAX_POURS = 3
/** Скорость струи: доля формы в секунду (полная форма — за ~3 с). */
const POUR_RATE = 0.34
/** Струя набирает силу и стихает с этой постоянной времени, с. */
const FLOW_TAU = 0.12
/** Пауза между формами: ковш возвращается, готовое изделие встаёт на стол (клипы pour_stop и success). */
const BETWEEN_SEC = 1.8
/** Зелёная отметка в формах диорамы — на этой доле высоты (одна для всех форм, нарисована в арте). */
export const WAX_TARGET = 0.715
/** Промах на эту долю формы и больше — ноль точности. */
const MISS_RANGE = 0.22

export interface WaxPour {
  mold: WaxMold
  /** Отмеченная зона: доля высоты формы. */
  lo: number
  hi: number
  level: number
  flow: number
  /** Игрок уже начал лить в эту форму. */
  started: boolean
  /** Точность 0…1, когда форма готова; null — ещё льётся. */
  result: number | null
  spilled: boolean
}
export interface WaxPourState {
  pours: WaxPour[]
  index: number
  /** Секунд с готовности текущей формы (пауза перед следующей). */
  wait: number
}

/** Новая попытка: формы в случайном порядке, метка — WAX_TARGET; у соты зона уже. */
export function createWaxPour(rand: () => number = Math.random): WaxPourState {
  const order = [...WAX_MOLDS].sort(() => rand() - 0.5)
  const pours = order.map((mold): WaxPour => {
    const width = mold === 'hex' ? 0.08 : mold === 'bar' ? 0.1 : 0.12
    const center = WAX_TARGET
    return {
      mold,
      lo: center - width / 2,
      hi: center + width / 2,
      level: 0,
      flow: 0,
      started: false,
      result: null,
      spilled: false,
    }
  })
  return { pours, index: 0, wait: 0 }
}

export const waxDone = (s: WaxPourState) => s.index >= s.pours.length
export const waxStarted = (s: WaxPourState) => s.pours[0]!.started
export const currentPour = (s: WaxPourState) => s.pours[Math.min(s.index, s.pours.length - 1)]!

/** Точность: в зоне — 1, дальше — меньше; перелил — 0. */
export function pourAccuracy(p: WaxPour) {
  if (p.spilled) return 0
  const miss = p.level < p.lo ? p.lo - p.level : p.level > p.hi ? p.level - p.hi : 0
  return Math.max(0, 1 - miss / MISS_RANGE)
}

/** Шаг: dt секунд, hold — зажато. Отпустил после начала — форма готова, как только струя стихнет. */
export function stepWaxPour(s: WaxPourState, dt: number, hold: boolean) {
  if (waxDone(s)) return
  const p = s.pours[s.index]!
  if (p.result !== null) {
    s.wait += dt
    if (s.wait >= BETWEEN_SEC) {
      s.index++
      s.wait = 0
    }
    return
  }
  const pouring = hold && (!p.started || p.flow > 0.001 || p.level === 0)
  if (hold) p.started = true
  const target = pouring && hold ? POUR_RATE : 0
  p.flow += (target - p.flow) * Math.min(1, dt / FLOW_TAU)
  p.level += p.flow * dt
  if (p.level >= 1) {
    p.level = 1
    p.spilled = true
    p.result = 0
    return
  }
  if (p.started && !hold && p.flow < 0.004) {
    p.flow = 0
    p.result = pourAccuracy(p)
  }
}

/** Средняя точность трёх форм, 0…1. */
export const waxScore = (s: WaxPourState) => s.pours.reduce((sum, p) => sum + (p.result ?? 0), 0) / s.pours.length

/** От этой точности — полная награда: небольшие промахи не лишают максимума. */
export const WAX_PERFECT = 0.9
/** Форма с такой точностью и выше — годное изделие (встаёт на стол); ниже — брак. */
export const GOOD_POUR = 0.5
/** Все формы мимо метки или перелиты — свечей нет. */
const allMissed = (score: number) => !(score > 0)
/**
 * Свечи на продажу: от четверти минуты дохода (чуть-чуть задел метку) до полутора минут (от 90 % точности),
 * не меньше 20 монет. Всё мимо — ничего.
 */
export const waxCoins = (score: number, incomePerMin: number) =>
  allMissed(score) ? 0 : Math.max(20, Math.round(incomePerMin * (0.25 + 1.25 * Math.min(1, score / WAX_PERFECT))))

/**
 * Бруски к статуе: от четверти минуты отливки (чуть-чуть задел метку) до полутора минут (от 90 % точности),
 * не меньше двух. Всё мимо — ничего.
 */
export const waxStatueBars = (score: number, barsPerMin: number) =>
  allMissed(score) ? 0 : Math.max(2, Math.round(barsPerMin * (0.25 + 1.25 * Math.min(1, score / WAX_PERFECT))))

/** Что выходит из формы: круглая и сота — свечи, брусок — брусок. */
export type WaxItem = 'candle' | 'bar'
export const WAX_ITEM: Record<WaxMold, WaxItem> = { round: 'candle', hex: 'candle', bar: 'bar' }
/** Изделия за готовые формы: годная — одно изделие своего вида, от 90 % точности — два; брак — ничего. */
export function waxItems(s: WaxPourState): Record<WaxItem, number> {
  const out = { candle: 0, bar: 0 }
  for (const p of s.pours)
    if (p.result !== null && p.result >= GOOD_POUR) out[WAX_ITEM[p.mold]] += p.result >= WAX_PERFECT ? 2 : 1
  return out
}
