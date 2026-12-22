import { setPlatformMute } from '../audio/sfx'
import { mirrorToCloud, syncCloud, type CloudData } from './cloud-save'

/**
 * CrazyGames SDK v3: скрипт с их сервера грузится только на CrazyGames (или с ?crazygames для проверки).
 * События загрузки и игры — для замера размера первой загрузки и времени игры; вне CrazyGames — ничего.
 */
interface CrazySdk {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  game: {
    loadingStart(): void
    loadingStop(): void
    gameplayStart(): void
    gameplayStop(): void
    /** Праздник на странице игры (конфетти) — на большие достижения. */
    happytime?(): void
    /** Сколько игры пройдено, 0…100. */
    reportGameCompletedPercentage?(percent: number): void
    settings?: { muteAudio?: boolean }
    addSettingsChangeListener?(listener: (settings: { muteAudio?: boolean }) => void): void
  }
  /** Облачные сохранения (Data Module); без него — прогресс только в браузере. */
  data?: CloudData
}
type SdkWindow = Window & { CrazyGames?: { SDK?: CrazySdk } }

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'

/** Страница открыта на CrazyGames: в их iframe или с параметром ?crazygames. */
export function onCrazyGames() {
  try {
    if (new URLSearchParams(location.search).has('crazygames')) return true
    const origins = [...Array.from(location.ancestorOrigins ?? []), document.referrer, location.hostname]
    return origins.some((o) => /(^|\.|\/\/)crazygames\.[a-z]+/i.test(o))
  } catch {
    return false
  }
}

let sdk: Promise<CrazySdk | null> | null = null
/** Загрузить и инициализировать SDK; null — не CrazyGames или не загрузился (игра идёт и без него). */
export function initCrazyGames(): Promise<CrazySdk | null> {
  sdk ??= !onCrazyGames()
    ? Promise.resolve(null)
    : new Promise<CrazySdk | null>((resolve) => {
        const script = document.createElement('script')
        script.src = SDK_URL
        script.async = true
        script.onload = () => {
          const api = (window as SdkWindow).CrazyGames?.SDK
          if (!api) return resolve(null)
          api
            .init()
            .then(() => {
              if (api.environment === 'disabled') return resolve(null)
              followMute(api)
              followCloud(api)
              resolve(api)
            })
            .catch(() => resolve(null))
        }
        script.onerror = () => resolve(null)
        document.head.append(script)
      })
  return sdk
}

/** Прогресс из облака площадки (если новее) — в браузер, дальше каждое сохранение повторяется в облаке. */
function followCloud(api: CrazySdk) {
  if (!api.data) return
  try {
    syncCloud(api.data)
    mirrorToCloud(api.data)
  } catch {
    // модуль данных выключен — прогресс только в браузере
  }
}

/**
 * Настройка площадки «без звука» главнее игровых: пока она включена, звук молчит, и кнопки игры его не включают.
 * Следим и за её изменением.
 */
function followMute(api: CrazySdk) {
  try {
    setPlatformMute(!!api.game.settings?.muteAudio)
    api.game.addSettingsChangeListener?.((settings) => setPlatformMute(!!settings?.muteAudio))
  } catch {
    // старый SDK без настроек — звук по игровым кнопкам
  }
}

// События по порядку: SDK может догрузиться позже — тогда отправятся все, что накопились (загрузка, её конец,
// начало игры), а не только последнее состояние.
type SdkEvent = 'loadingStart' | 'loadingStop' | 'gameplayStart' | 'gameplayStop'
let loading = false,
  playing = false
const queue: SdkEvent[] = []
function flush() {
  void initCrazyGames().then((api) => {
    if (!api) return void (queue.length = 0)
    while (queue.length) {
      const event = queue.shift()!
      try {
        api.game[event]()
      } catch {
        // SDK не ответил — игра продолжается без событий
      }
    }
  })
}
export function crazyLoading(on: boolean) {
  if (on === loading) return
  loading = on
  queue.push(on ? 'loadingStart' : 'loadingStop')
  flush()
}
/** Игрок в игре (true) или в паузе / меню (false). */
export function crazyGameplay(on: boolean) {
  if (on === playing) return
  playing = on
  queue.push(on ? 'gameplayStart' : 'gameplayStop')
  flush()
}

/** Большое достижение (праздник, наполнена банка, открыта статуя): CrazyGames празднует на странице игры. */
export function crazyHappytime() {
  void initCrazyGames().then((api) => {
    try {
      api?.game.happytime?.()
    } catch {
      // без праздника на странице
    }
  })
}
let completed = -1
/** Доля пройденной кампании, 0…100: при загрузке и по мере прохождения; одинаковое значение не повторяем. */
export function crazyCompletion(percent: number) {
  const value = Math.max(0, Math.min(100, Math.round(percent)))
  if (value === completed) return
  completed = value
  void initCrazyGames().then((api) => {
    try {
      api?.game.reportGameCompletedPercentage?.(value)
    } catch {
      // площадка не узнает прогресс — игре это не мешает
    }
  })
}
