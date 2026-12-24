/**
 * Когда игрок последний раз был на пасеке (часы браузера): по нему после фестиваля считается, сколько пасека
 * заработала без него. Отдельный ключ на историю — сохранение фермы и его формат не меняются.
 */
const key = (scenario: string) => `idle-apiary.away.${scenario}`

export function stampAway(scenario: string, now = Date.now()) {
  try {
    localStorage.setItem(key(scenario), String(now))
  } catch {
    // хранилище недоступно — офлайн-дохода просто не будет
  }
}

/** Сколько миллисекунд игрока не было; 0 — отметки ещё нет. */
export function awayMs(scenario: string, now = Date.now()) {
  try {
    const at = Number(localStorage.getItem(key(scenario)))
    return at > 0 ? Math.max(0, now - at) : 0
  } catch {
    return 0
  }
}
