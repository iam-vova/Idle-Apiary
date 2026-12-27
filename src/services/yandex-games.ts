import { mirrorToCloud, syncCloud, type CloudData } from './cloud-save'

/**
 * Яндекс Игры (SDK v2): скрипт `/sdk.js` отдаёт только хостинг Яндекс Игр (или страница с ?yandex для проверки).
 * Что делаем: сообщаем площадке о конце загрузки и о паузах, берём язык и храним прогресс в облаке игрока
 * (данные игрока, тот же пакет ключей, что и на CrazyGames, см. cloud-save.ts). Вне Яндекса — ничего.
 */
interface YandexPlayer {
  getData(keys?: string[]): Promise<Record<string, unknown>>
  setData(data: Record<string, unknown>, flush?: boolean): Promise<void>
}
interface YandexSdk {
  environment?: { i18n?: { lang?: string } }
  features?: {
    LoadingAPI?: { ready(): void }
    GameplayAPI?: { start(): void; stop(): void }
  }
  getPlayer(options?: { scopes?: boolean }): Promise<YandexPlayer>
}
type SdkWindow = Window & { YaGames?: { init(): Promise<YandexSdk> } }

const SDK_URL = '/sdk.js'
/** Данные игрока на Яндексе — до 200 КБ; пакет больше этого не отправляем (прогресс остаётся в браузере). */
const MAX_BYTES = 190_000
/** Не чаще раза в столько мс: площадка ограничивает частоту записи; при уходе со страницы — сразу. */
const SAVE_EVERY_MS = 5000

/** Страница открыта на Яндекс Играх: в их iframe (yandex.*, playhop.com) или с параметром ?yandex. */
export function onYandexGames() {
  try {
    if (new URLSearchParams(location.search).has('yandex')) return true
    const origins = [...Array.from(location.ancestorOrigins ?? []), document.referrer, location.hostname]
    return origins.some((o) => /(^|\.|\/\/)(yandex\.[a-z.]+|playhop\.com)/i.test(o))
  } catch {
    return false
  }
}

let sdk: Promise<YandexSdk | null> | null = null
/** Загрузить SDK, свести облако с браузером; null — не Яндекс или SDK не ответил (игра идёт и без него). */
export function initYandexGames(): Promise<YandexSdk | null> {
  sdk ??= !onYandexGames()
    ? Promise.resolve(null)
    : new Promise<YandexSdk | null>((resolve) => {
        const script = document.createElement('script')
        script.src = SDK_URL
        script.async = true
        script.onload = () => {
          const init = (window as SdkWindow).YaGames?.init
          if (!init) return resolve(null)
          init()
            .then(async (api) => {
              await followCloud(api)
              resolve(api)
            })
            .catch(() => resolve(null))
        }
        script.onerror = () => resolve(null)
        document.head.append(script)
      })
  return sdk
}

/** Язык Яндекса (ru, en, tr…) — для выбора языка игры, если игрок не выбирал сам. */
export function yandexLang(api: YandexSdk | null) {
  return api?.environment?.i18n?.lang
}

/**
 * Облако игрока как синхронное хранилище для cloud-save: пакет читается один раз при запуске, запись копится
 * и уходит не чаще SAVE_EVERY_MS, а при сворачивании или закрытии страницы — сразу.
 */
export function yandexCloud(player: YandexPlayer, initial: Record<string, unknown>): CloudData {
  const values = new Map<string, string>()
  for (const [key, value] of Object.entries(initial)) if (typeof value === 'string') values.set(key, value)
  let pending = false,
    timer: ReturnType<typeof setTimeout> | null = null,
    sentAt = 0
  const send = (flush: boolean) => {
    if (timer) clearTimeout(timer)
    timer = null
    if (!pending) return
    pending = false
    sentAt = Date.now()
    const data = Object.fromEntries(values)
    if (JSON.stringify(data).length > MAX_BYTES) return
    player.setData(data, flush).catch(() => {
      // не записалось (лимит, сеть) — попробуем со следующим сохранением
      pending = true
    })
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => document.hidden && send(true))
    addEventListener('pagehide', () => send(true))
  }
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      values.set(key, value)
      pending = true
      if (!timer) timer = setTimeout(() => send(false), Math.max(0, sentAt + SAVE_EVERY_MS - Date.now()))
    },
  }
}

async function followCloud(api: YandexSdk) {
  try {
    const player = await api.getPlayer({ scopes: false })
    const data = yandexCloud(player, await player.getData())
    syncCloud(data)
    mirrorToCloud(data)
  } catch {
    // данные игрока недоступны — прогресс только в браузере
  }
}

/** Игра загрузилась и готова (LoadingAPI.ready — обязательное событие для модерации Яндекса). */
export function yandexReady() {
  void initYandexGames().then((api) => {
    try {
      api?.features?.LoadingAPI?.ready()
    } catch {
      // старый SDK
    }
  })
}

let playing: boolean | null = null
/** Игра идёт или на паузе (меню, настройки, книга). */
export function yandexGameplay(on: boolean) {
  if (playing === on) return
  playing = on
  void initYandexGames().then((api) => {
    try {
      const g = api?.features?.GameplayAPI
      if (on) g?.start()
      else g?.stop()
    } catch {
      // старый SDK
    }
  })
}
