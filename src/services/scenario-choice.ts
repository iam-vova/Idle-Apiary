import type { ScenarioId } from './scenario-records'

/** Какой сценарий загружен. Выбор переключает страницу целиком: у каждого сценария своё сохранение и экономика. */
const KEY = 'idle-apiary.scenario'

export function currentScenario(): ScenarioId {
  try {
    const id = localStorage.getItem(KEY)
    return id === 'jar' || id === 'statue' ? id : 'apiary'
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

/** Переход в другую историю перезагружает страницу: меню уже выбрано — после перезагрузки сразу загрузка. */
const SKIP = 'idle-apiary.skip-menu'
export function skipMenuOnce() {
  try {
    sessionStorage.setItem(SKIP, '1')
  } catch {
    // без sessionStorage меню просто покажется ещё раз
  }
}
export function takeSkipMenu() {
  try {
    const skip = sessionStorage.getItem(SKIP) === '1'
    sessionStorage.removeItem(SKIP)
    return skip
  } catch {
    return false
  }
}
