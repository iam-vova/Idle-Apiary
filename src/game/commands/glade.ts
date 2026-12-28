import { GLADE_RULES as r } from '../model/config'
import {
  blankMarks,
  GLADE,
  drawOdds,
  isLegend,
  LEGENDS,
  guestKind,
  GUESTS,
  skill,
  repeatAmber,
  STARS,
  type Glade,
  type Story,
  type Milestones,
  type Guest,
  type Legend,
} from '../model/glade'
import type { GameState, Hive } from '../model/state'
import { slotOf } from '../world/slots'

export interface Prize {
  wish: Legend
  kind: Guest
  level: number
  previous: number
  refund: number
  amberAfter: number
}
export function buyTicket(g: Glade): Glade | null {
  if (g.amber < r.price) return null
  return { ...g, tickets: g.tickets + 1, amber: g.amber - r.price }
}
/** Независимые значения в [0, 1). Гарант 4★ поднимает только выпавшие 3★. */
export function summon(g: Glade, roll: number, pick: number): { profile: Glade; prize: Prize } | null {
  const wish = g.wish
  if (!isLegend(wish) || g.tickets < 1 || ![roll, pick].every((v) => v >= 0 && v < 1)) return null
  const odds = drawOdds(g)
  const tier = roll * 100 < odds[5] ? 5 : roll * 100 < odds[5] + odds[4] ? 4 : 3
  // Сначала редкость. На выбор внутри 3★ и 4★ цель вообще не влияет.
  const pool = GUESTS.filter((id) => STARS[id] === tier)
  const kind =
    tier === 5
      ? g.guaranteed || pick < 0.5
        ? wish
        : LEGENDS.find((id) => id !== wish)!
      : pool[Math.floor(pick * pool.length)]!
  const previous = g.collection[kind] ?? 0,
    level = Math.min(previous + 1, r.maxLevel)
  const refund = repeatAmber(kind, previous)
  const amberAfter = g.amber + refund
  return {
    profile: {
      ...g,
      tickets: g.tickets - 1,
      amber: amberAfter,
      total: g.total + 1,
      sinceEpic: tier >= 4 ? 0 : g.sinceEpic + 1,
      sinceLegend: tier === 5 ? 0 : g.sinceLegend + 1,
      first: g.first && tier !== 5,
      guaranteed: tier === 5 ? kind !== wish : g.guaranteed,
      collection: { ...g.collection, [kind]: level },
    },
    prize: { kind, level, previous, refund, wish, amberAfter },
  }
}
/** При восстановлении из резервной копии учитываем максимум, а не разницу с последним кадром. */
export function gladeRewards(g: Glade, story: Story, now: Milestones, awards: string[], restart = false): Glade {
  const old = restart ? blankMarks() : g.marks[story]
  const next = {
    orders: Math.max(now.orders, old.orders),
    steps: Math.max(now.steps, old.steps),
    finished: now.finished || old.finished,
  }
  const orders = g.orders + next.orders - old.orders
  const fresh = [...new Set(awards)].filter((a) => !g.awards.includes(a))
  if (!restart && orders === g.orders && old.finished === next.finished && old.steps === next.steps && !fresh.length)
    return g
  const batches = (batch: number) => Math.floor(orders / batch) - Math.floor(g.orders / batch)
  return {
    ...g,
    orders,
    awards: g.awards.concat(fresh),
    marks: { ...g.marks, [story]: next },
    tickets: g.tickets + batches(r.ticketBatch) + (next.finished && !old.finished ? r.finish : 0),
    amber:
      g.amber +
      batches(r.orderBatch) * r.orderAmber +
      fresh.length * r.achievement +
      (next.steps - old.steps) * (story === 'apiary' ? r.chapter : r.milestone),
  }
}
export function freeWorker(game: GameState, hive: Hive) {
  return game.bees.find((b) => b.hiveId === hive.id && !game.rareBees?.some((r) => r.beeId === b.id))
}
export function moveGuest(g: Glade, game: GameState, story: Story, site: string, kind: Guest | null): Glade | null {
  const hive = game.hives.find((h) => slotOf(h)?.id === site)
  if (!hive || (kind !== null && (!guestKind(kind) || !g.collection[kind] || !freeWorker(game, hive)))) return null
  const homes = { ...g.homes[story] }
  if (kind) {
    for (const slot in homes) if (homes[slot] === kind) delete homes[slot]
    homes[site] = kind
  } else delete homes[site]
  return { ...g, homes: { ...g.homes, [story]: homes } }
}
export function bindGlade(g: Glade, game: GameState, story: Story) {
  for (const hive of game.hives) {
    const kind = g.homes[story][slotOf(hive)?.id ?? ''],
      worker = kind && freeWorker(game, hive)
    if (!kind || !worker || !g.collection[kind]) {
      delete hive[GLADE]
      continue
    }
    hive[GLADE] = { kind, beeId: worker.id, power: skill(kind, g.collection[kind]) }
  }
}
