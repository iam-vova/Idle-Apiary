import { t } from '../i18n'
/** Лучшее время прохождения сценариев — отдельно от сохранения фермы, чтобы пережить «Сбросить прогресс». */
const KEY = 'idle-apiary.scenarios'
export type ScenarioId = 'apiary' | 'jar' | 'statue'
type Records = Partial<Record<ScenarioId, { bestMs: number }>>

const IDS: ScenarioId[] = ['apiary', 'jar', 'statue']

/** Рекорды из хранилища; испорченная запись (не объект, не число) пропускается — игра не должна из-за неё встать. */
export function loadRecords(): Records {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    const records: Records = {}
    if (!raw || typeof raw !== 'object') return records
    for (const id of IDS) {
      const bestMs = (raw as Record<string, { bestMs?: unknown } | null>)[id]?.bestMs
      if (typeof bestMs === 'number' && Number.isFinite(bestMs) && bestMs > 0) records[id] = { bestMs }
    }
    return records
  } catch {
    return {}
  }
}

/** Записывает время, если оно лучше прежнего; возвращает новые рекорды. */
export function recordFinish(id: ScenarioId, ms: number): Records {
  const records = loadRecords()
  const best = records[id]?.bestMs
  if (best === undefined || ms < best) records[id] = { bestMs: Math.round(ms) }
  try {
    localStorage.setItem(KEY, JSON.stringify(records))
  } catch {
    // приватный режим или переполнение — рекорд просто не сохранится
  }
  return records
}

/** «1 ч 05 мин» или «42 мин». */
export function formatPlayTime(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60000))
  const h = Math.floor(minutes / 60)
  return h
    ? t('orders.playTime.hours', { h: String(h), m: String(minutes % 60).padStart(2, '0') })
    : t('orders.playTime.minutes', { m: String(minutes) })
}
