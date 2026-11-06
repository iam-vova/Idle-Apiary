import type { GameState } from '../game/model/state'

// Журнал ручного плейтеста (только dev): что и когда купил игрок — по игровым часам state.time,
// в тех же колонках, что таблица бота в balance.test. В консоли: game.log()

const KEY = 'idle-apiary.playtest'

export interface PlaytestEvent { t: number; what: string; coins: number; bees: number }

function read(): PlaytestEvent[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}

export function logEvent(state: GameState, what: string) {
  const events = read()
  events.push({ t: Math.round(state.time), what, coins: state.coins, bees: state.bees.length })
  try {
    localStorage.setItem(KEY, JSON.stringify(events))
  } catch {
    // журнал необязателен
  }
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

/** Таблица событий и сводка в формате бота: второй улей, лавка, самая длинная пауза роста. */
export function printLog() {
  const events = read()
  console.table(events.map((e) => ({ время: fmt(e.t), событие: e.what, монет: e.coins, пчёл: e.bees })))
  const growth = [0, ...events.filter((e) => e.what === 'bee' || e.what === 'hive').map((e) => e.t)]
  const gap = Math.max(0, ...growth.slice(1).map((t, i) => t - growth[i]!))
  const at = (what: string) => events.find((e) => e.what === what)?.t
  const hive = at('hive')
  const shop = at('shop')
  console.log(`2-й улей ${hive === undefined ? '—' : fmt(hive)} · лавка ${shop === undefined ? '—' : fmt(shop)} · пауза роста ${fmt(gap)} · пчёл ${events.at(-1)?.bees ?? '—'}`)
}

export function clearLog() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // нечего чистить
  }
}
