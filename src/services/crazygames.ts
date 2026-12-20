/**
 * CrazyGames SDK v3: скрипт с их сервера грузится только на CrazyGames (или с ?crazygames для проверки).
 * События загрузки и игры — для замера размера первой загрузки и времени игры; вне CrazyGames — ничего.
 */
interface CrazySdk {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  game: { loadingStart(): void; loadingStop(): void; gameplayStart(): void; gameplayStop(): void }
}
type SdkWindow = Window & { CrazyGames?: { SDK?: CrazySdk } }

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'

/** Страница открыта на CrazyGames: в их iframe или с параметром ?crazygames. */
function onCrazyGames() {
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
            .then(() => resolve(api.environment === 'disabled' ? null : api))
            .catch(() => resolve(null))
        }
        script.onerror = () => resolve(null)
        document.head.append(script)
      })
  return sdk
}

// Состояния, а не вызовы: SDK может догрузиться позже — тогда отправится последнее нужное.
let loading = false,
  playing = false
let sent = { loading: false, playing: false }
function flush() {
  void initCrazyGames().then((api) => {
    if (!api) return
    try {
      if (loading !== sent.loading) loading ? api.game.loadingStart() : api.game.loadingStop()
      if (playing !== sent.playing) playing ? api.game.gameplayStart() : api.game.gameplayStop()
      sent = { loading, playing }
    } catch {
      // SDK не ответил — игра продолжается без событий
    }
  })
}
export function crazyLoading(on: boolean) {
  loading = on
  flush()
}
/** Игрок в игре (true) или в паузе / меню (false). */
export function crazyGameplay(on: boolean) {
  playing = on
  flush()
}
