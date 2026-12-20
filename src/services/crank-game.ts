/**
 * Мини-игра «Медогонка»: игрок крутит ручку (зажал — разгоняется, отпустил — тормозит) и держит стрелку скорости
 * в зелёной зоне, которая медленно плавает. Длится CRANK_SECONDS с первого нажатия.
 * Награда — переработка ×2, тем дольше, чем больше времени стрелка была в зоне. Проигрыша нет.
 */
export const CRANK_SECONDS = 12
/** Ширина зелёной зоны на шкале 0…1. */
export const CRANK_ZONE = 0.24
/** Разгон при зажатой ручке и торможение без неё — долей шкалы в секунду. */
const SPEED_UP = 0.85
const SLOW_DOWN = 0.6
/** Значок ручки над медогонкой: первый — через минуту после начала, потом — не чаще раза в 3,5 минуты. */
export const CRANK_FIRST_SEC = 60
export const CRANK_COOLDOWN_SEC = 210

export interface CrankState {
  /** Секунд с первого нажатия; null — ещё не начинали. */
  time: number | null
  speed: number
  /** Секунд в зелёной зоне. */
  inZone: number
}
export const createCrank = (): CrankState => ({ time: null, speed: 0, inZone: 0 })

/** Центр зелёной зоны в момент t: плавает между ~0,4 и ~0,72. */
export const crankZoneCenter = (t: number) => 0.56 + 0.16 * Math.sin(t * 0.8 - 0.6)

export const crankInZone = (c: CrankState) => Math.abs(c.speed - crankZoneCenter(c.time ?? 0)) <= CRANK_ZONE / 2

export const crankDone = (c: CrankState) => (c.time ?? 0) >= CRANK_SECONDS

/** Шаг игры: dt секунд, hold — ручка зажата. Таймер стартует с первого нажатия. */
export function stepCrank(c: CrankState, dt: number, hold: boolean) {
  if (crankDone(c)) return
  if (c.time === null) {
    if (!hold) return
    c.time = 0
  }
  const step = Math.min(dt, CRANK_SECONDS - c.time)
  c.speed = Math.min(1, Math.max(0, c.speed + (hold ? SPEED_UP : -SLOW_DOWN) * step))
  c.time += step
  if (crankInZone(c)) c.inZone += step
}

/** Доля времени в зоне, 0…1. */
export const crankScore = (c: CrankState) => Math.min(1, c.inZone / CRANK_SECONDS)
/** Переработка ×2 на 15–90 секунд: даже неудачная попытка что-то даёт. */
export const crankBoostSec = (score: number) => Math.round(15 + 75 * Math.min(1, Math.max(0, score)))
