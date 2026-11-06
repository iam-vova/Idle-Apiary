import * as save from '../game/save/save'
import type { GameState } from '../game/model/state'

/** localStorage может быть недоступен (приватный режим, iframe) — тогда играем с хранилищем в памяти. */
export function safeStorage(): save.KeyValueStore {
  try {
    const probe = '__apiary_probe__'
    localStorage.setItem(probe, probe)
    localStorage.removeItem(probe)
    return localStorage
  } catch {
    const memory = new Map<string, string>()
    return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) }
  }
}

/**
 * Загрузка и запись сохранения. Пишем после каждого успешного действия, по таймеру, при скрытии вкладки
 * и на pagehide — это решает App; здесь только «как». О неудачной записи сообщаем один раз подряд.
 */
export function createPersistence(onFail: () => void) {
  const store = safeStorage()
  const loaded = save.load(store)
  let resetting = false
  let failed = false

  function persist(state: GameState, hintsDone: Set<string>) {
    if (resetting) return
    const ok = save.write(store, { state, hintsDone: [...hintsDone] })
    if (!ok && !failed) onFail()
    failed = !ok
  }

  /** Стереть сохранение; после этого запись выключена до перезагрузки страницы. */
  function clear() {
    resetting = true
    save.clear(store)
  }

  return { loaded, persist, clear }
}
