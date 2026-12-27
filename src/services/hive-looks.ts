import type { ScenarioId } from './scenario-records'
import type { HiveChoices } from '../view-models/hive-looks'
import { BOOK_BEES } from '../view-models/bee-book'
import { findSlot } from '../game/world/slots'

const key = (scenario: ScenarioId) => `idle-apiary.hive-looks.${scenario}`

/** Сброс партии не сбрасывает облики. Открыт ли вид, проверяем по текущей коллекции при показе. */
export function loadHiveLooks(scenario: ScenarioId): HiveChoices {
  try {
    const data = JSON.parse(localStorage.getItem(key(scenario)) ?? '{}')
    const choices: HiveChoices = {}
    for (const [site, kind] of Object.entries(data)) {
      const bee = BOOK_BEES.find((item) => item === kind)
      if (bee && findSlot(site)?.kind === 'hive') choices[site] = bee
    }
    return choices
  } catch {
    return {}
  }
}

export function saveHiveLooks(scenario: ScenarioId, choices: HiveChoices) {
  try {
    localStorage.setItem(key(scenario), JSON.stringify(choices))
  } catch {
    // При недоступном хранилище выбор останется в текущей сессии.
  }
}
