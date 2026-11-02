import { CONFIG, honeyCapacity, nectarCapacity } from '../game/config'
import type { GameState } from '../game/model'
import { hiveStatus } from './describe'

// Подсказки первого входа по ТЗ 7.2. Каждая показывается, пока её условие верно, и больше не
// повторяется после выполнения (id попадает в сохранение). Показывается одна — первая подходящая.

export type HintTarget = 'honey' | 'bee' | 'plot' | 'map'
export interface Hint { id: string; text: string; target: HintTarget }

interface Rule extends Hint {
  /** Когда подсказка уместна. */
  when: (s: GameState) => boolean
  /** Когда цель достигнута — подсказка больше не нужна никогда. */
  done: (s: GameState) => boolean
}

const totalHoney = (s: GameState) => s.hives.reduce((n, h) => n + h.honey, 0)
const anyStatus = (s: GameState, text: string) => s.hives.some((h) => hiveStatus(s, h) === text)
const onlyCenter = (s: GameState) => s.plots.filter((p) => p.unlocked).length === 1
const firstPlotPrice = Math.min(...Object.values(CONFIG.plotPrices).filter((p) => p > 0))

const NO_FLOWERS = 'Пчёлам не хватает нектара. Построй цветник'
const HONEY_FULL = 'Склад полон. Нажми на улей, чтобы собрать мёд'

const RULES: Rule[] = [
  {
    id: 'intro', target: 'honey', text: 'Пчёлы приносят нектар. Улей делает из него мёд',
    when: () => true, done: (s) => s.stats.honeyProduced > 0,
  },
  {
    id: 'firstHarvest', target: 'map', text: 'В улье есть мёд! Нажми на улей, чтобы собрать и продать',
    when: (s) => totalHoney(s) > 0 && !s.shop, done: (s) => s.stats.coinsEarned > 0,
  },
  {
    id: 'firstBee', target: 'bee', text: 'Хватает на пчелу — больше пчёл, больше мёда',
    when: (s) => s.coins >= CONFIG.prices.beeBase, done: (s) => s.purchasedBeeCount > 0,
  },
  {
    id: 'firstWater', target: 'map', text: 'Нажми на цветник, чтобы полить: пчёлы соберут нектар быстрее',
    when: (s) => s.purchasedBeeCount > 0, done: (s) => s.stats.flowersWatered > 0,
  },
  {
    id: 'noFlowers', target: 'map', text: 'Пчёлам не хватает цветников. Поставь ещё один',
    when: (s) => anyStatus(s, NO_FLOWERS), done: (s) => s.flowers.length > 1,
  },
  {
    id: 'nectarFull', target: 'map', text: 'Улей не успевает перерабатывать нектар. Выбери улей и поставь надставку: больше места, переработка быстрее',
    when: (s) => s.hives.some((h) => h.nectar + h.reservedNectar >= nectarCapacity(CONFIG, h)), done: (s) => s.hives.some((h) => h.level > 1),
  },
  {
    id: 'honeyFull', target: 'map', text: 'Склад переполнен: нажми на улей и собери мёд, чтобы пчёлы работали дальше',
    when: (s) => anyStatus(s, HONEY_FULL), done: (s) => s.stats.coinsEarned > 0 && !anyStatus(s, HONEY_FULL),
  },
  {
    id: 'plotGoal', target: 'plot', text: `Накопи ${firstPlotPrice} монет, чтобы расширить пасеку`,
    when: (s) => s.purchasedBeeCount > 0 && s.coins < firstPlotPrice, done: (s) => !onlyCenter(s),
  },
]

/**
 * Отмечает выполненные подсказки в done (мутирует) и возвращает ту, что показать сейчас.
 * Порядок правил — порядок обучения: следующая не появится, пока не выполнена предыдущая из тех, что уместны.
 */
export function currentHint(state: GameState, done: Set<string>): Hint | null {
  for (const rule of RULES) if (!done.has(rule.id) && rule.done(state)) done.add(rule.id)
  const rule = RULES.find((r) => !done.has(r.id) && r.when(state))
  return rule ? { id: rule.id, text: rule.text, target: rule.target } : null
}

// ── офлайн-итог ──────────────────────────────────────────────────────────────

export interface Snapshot { honeyProduced: number; coinsEarned: number }
export interface OfflineSummary { seconds: number; honey: number; coins: number; capped: boolean; storageFull: boolean }

export const snapshot = (s: GameState): Snapshot => ({ honeyProduced: s.stats.honeyProduced, coinsEarned: s.stats.coinsEarned })

/** Итог догоняющего расчёта (ТЗ 9.2: отдельно произведённый мёд и доход). */
export function summarize(before: Snapshot, state: GameState, ticks: number, awayMs: number): OfflineSummary {
  return {
    seconds: (ticks * CONFIG.simulationDtMs) / 1000,
    honey: state.stats.honeyProduced - before.honeyProduced,
    coins: state.stats.coinsEarned - before.coinsEarned,
    capped: awayMs > CONFIG.maxCatchUpMs,
    storageFull: !state.shop && state.hives.some((h) => h.honey >= honeyCapacity(CONFIG, h)),
  }
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const h = Math.floor(m / 60)
  if (h === 0) return `${Math.max(m, 1)} мин`
  return m % 60 ? `${h} ч ${m % 60} мин` : `${h} ч`
}
