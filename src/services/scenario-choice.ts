import type { ScenarioId } from './scenario-records'

/** Какой сценарий загружен. Выбор переключает страницу целиком: у каждого сценария своё сохранение и экономика. */
const KEY = 'idle-apiary.scenario'

/** Новые сценарии пока только при локальной разработке: в сборке всегда «Маленькая пасека». */
export function currentScenario(): ScenarioId {
  if (!import.meta.env.DEV) return 'apiary'
  try {
    return localStorage.getItem(KEY) === 'jar' ? 'jar' : 'apiary'
  } catch {
    return 'apiary'
  }
}
export function switchScenario(id: ScenarioId) {
  if (id === currentScenario()) return false
  try {
    localStorage.setItem(KEY, id)
  } catch {
    return false
  }
  location.reload()
  return true
}
