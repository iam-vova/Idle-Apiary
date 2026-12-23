/**
 * Мини-игра «Медогонка»: игрок крутит ручку (зажал — разгоняется, отпустил — тормозит) и держит стрелку скорости
 * в зелёной зоне, которая медленно плавает. Длится CRANK_SECONDS с первого нажатия.
 * Пока стрелка в зоне, мёд быстро льётся в ведро; вне зоны — тонкой струйкой, если ручка крутится.
 * Награда — мёда ×2 тем дольше, чем полнее ведро: проигрыша нет, каждая секунда в зоне — в плюс.
 */
export const CRANK_SECONDS = 12
/** Ширина зелёной зоны на шкале 0…1 у медогонки 1-го уровня. */
export const CRANK_ZONE = 0.18
/**
 * Улучшенная медогонка крутится ровнее: зона шире на 20 % за уровень (3-й — в 1,4 раза).
 * Награда та же — уровень облегчает попадание, а не поднимает потолок.
 */
export const crankZoneWidth = (level: number) => CRANK_ZONE * (1 + 0.2 * (Math.max(1, level) - 1))
/** Разгон при зажатой ручке и торможение без неё — долей шкалы в секунду. */
const SPEED_UP = 0.85
const SLOW_DOWN = 0.6
/** Вне зоны мёд течёт в 5 раз медленнее — если ручка вообще крутится. */
const OFF_ZONE_FLOW = 0.2
const TURNING = 0.1
/**
 * Значок над медогонкой: первый — через минуту после начала, потом — не раньше чем через 5 минут после прошлой игры.
 * Значок не пропадает и ничего не отнимает: приятная возможность ускориться, а не обязанность каждые пару минут.
 */
export const CRANK_FIRST_SEC = 60
export const CRANK_COOLDOWN_SEC = 300

export interface CrankState {
  /** Секунд с первого нажатия; null — ещё не начинали. */
  time: number | null
  speed: number
  /** Мёд в ведре: секунд «полной струи»; полное ведро — CRANK_SECONDS. */
  honey: number
  /** Ширина зелёной зоны — по уровню медогонки. */
  zone: number
}
export const createCrank = (level = 1): CrankState => ({ time: null, speed: 0, honey: 0, zone: crankZoneWidth(level) })

/** Центр зелёной зоны в момент t: плавает между ~0,4 и ~0,72. */
export const crankZoneCenter = (t: number) => 0.56 + 0.16 * Math.sin(t * 0.8 - 0.6)

export const crankInZone = (c: CrankState) => Math.abs(c.speed - crankZoneCenter(c.time ?? 0)) <= c.zone / 2

/** Сейчас льётся мёд: стрелка в зоне или ручка хотя бы крутится. */
export const crankFlow = (c: CrankState) =>
  c.time === null ? 0 : crankInZone(c) ? 1 : c.speed > TURNING ? OFF_ZONE_FLOW : 0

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
  c.honey += crankFlow(c) * step
}

/** Насколько полно ведро, 0…1. */
export const crankScore = (c: CrankState) => Math.min(1, c.honey / CRANK_SECONDS)
/** Ведро от этой доли — «идеально»: полные 90 секунд, без требования 100 % (зона плавает). */
export const CRANK_PERFECT = 0.9
/** Ведро от этой доли — «хорошо» (подпись в конце игры). */
export const CRANK_GOOD = 0.6
/**
 * Мёда ×2 по результату, плавно: пустое ведро — 30 с, дальше каждая доля ведра добавляет секунды,
 * от 90 % — 60 с. Раз в пять минут это в среднем +10…20 % мёда: бонус заметен, но не сокращает игру вдвое.
 * Не начал (закрыл окно до первого нажатия) — награды нет вовсе: таймер идёт только с нажатия.
 */
export const crankBoostSec = (score: number) => Math.round(30 + 30 * Math.min(1, Math.max(0, score) / CRANK_PERFECT))
