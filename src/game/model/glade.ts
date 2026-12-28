import { GLADE_RULES as r } from './config'
export const GUESTS = ['berry', 'mint', 'blueberry', 'bolt', 'fairy', 'queen', 'luna'] as const
export type Guest = (typeof GUESTS)[number]
export const LEGENDS = ['queen', 'luna'] as const
export type Legend = (typeof LEGENDS)[number]
export const isLegend = (v: unknown): v is Legend => LEGENDS.some((id) => id === v)
export type Star = 3 | 4 | 5
export type Story = 'apiary' | 'jar' | 'statue'
export type Homes = Partial<Record<string, Guest>>
export const STARS: Record<Guest, Star> = { berry: 3, mint: 3, blueberry: 3, bolt: 4, fairy: 4, queen: 5, luna: 5 }
export const guestKind = (v: unknown): v is Guest => GUESTS.some((k) => k === v)
export interface Milestones {
  orders: number
  steps: number
  finished: boolean
}
export interface Glade {
  version: 2
  wish: Legend | null
  tickets: number
  amber: number
  total: number
  sinceEpic: number
  sinceLegend: number
  first: boolean
  guaranteed: boolean
  collection: Partial<Record<Guest, number>>
  homes: Record<Story, Homes>
  orders: number
  awards: string[]
  marks: Record<Story, Milestones>
}
export const blankMarks = (): Milestones => ({ orders: 0, steps: 0, finished: false })
export const startGlade = (): Glade => ({
  version: 2,
  wish: null,
  tickets: r.starter,
  amber: 0,
  total: 0,
  sinceEpic: 0,
  sinceLegend: 0,
  first: true,
  guaranteed: false,
  collection: {},
  homes: { apiary: {}, jar: {}, statue: {} },
  orders: 0,
  awards: [],
  marks: { apiary: blankMarks(), jar: blankMarks(), statue: blankMarks() },
})
export function guarantees(g: Glade) {
  const legendary = (g.first ? r.first : r.legendary) - g.sinceLegend
  return { legendary, epic: Math.min(legendary, r.epic - g.sinceEpic) }
}
// Проценты для следующего билета с учётом обоих гарантов.
export function drawOdds(g: Glade): Record<Star, number> {
  const left = guarantees(g)
  const five = left.legendary === 1 ? 100 : r.legendaryChance
  const four = left.epic === 1 ? 100 - five : r.epicChance
  return { 3: 100 - four - five, 4: four, 5: five }
}
/** Сколько янтаря принесёт следующее выпадение этого вида при текущем уровне. */
export const repeatAmber = (id: Guest, level: number) => (level >= r.maxLevel ? r.refund[STARS[id]] : 0)
export const skill = (id: Guest, level = 1) => r.skills[id][Math.max(0, level - 1)]!
/** Эффект проецируется из общей коллекции на текущую карту и не попадает в JSON партии. */
export const GLADE = Symbol('glade')
export type Companion = { beeId: number; kind: Guest; power: number }
