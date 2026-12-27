import { isLocale, resolveLocale, setLocale, t, type Locale } from '../i18n'
import { safeStorage } from './storage'

const LANG_KEY = 'idle-apiary.lang'

interface CrazyGamesWindow {
  CrazyGames?: { SDK?: { user?: { systemInfo?: { locale?: unknown } } } }
}

function savedLocale(): Locale | null {
  try {
    const value = safeStorage().getItem(LANG_KEY)
    return value && isLocale(value) ? value : null
  } catch {
    return null
  }
}

/** Язык, который сообщила площадка без своего глобального объекта (Яндекс Игры). */
let reportedLocale: string | undefined
function platformLocales(): string[] {
  const result: string[] = reportedLocale ? [reportedLocale] : []
  try {
    const sdkLocale = (window as unknown as CrazyGamesWindow).CrazyGames?.SDK?.user?.systemInfo?.locale
    if (typeof sdkLocale === 'string') result.push(sdkLocale)
  } catch {
    // SDK недоступен
  }
  if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages)) result.push(...navigator.languages)
    if (navigator.language) result.push(navigator.language)
  }
  return result
}

async function applyLocale(locale: Locale) {
  await setLocale(locale)
  if (typeof document === 'undefined') return
  document.documentElement.lang = locale
  document.title = t('hud.loading.title')
}

/** Выбирает язык при запуске: сохранённый выбор → язык платформы → браузер. Готово — когда словарь загружен. */
export async function initLocale(): Promise<Locale> {
  const locale = savedLocale() ?? resolveLocale(platformLocales())
  await applyLocale(locale)
  return locale
}

/** Язык платформы стал известен позже (SDK CrazyGames): применяется, если игрок не выбирал язык сам. */
/** Язык площадки известен после загрузки её SDK (Яндекс Игры): учесть его, если игрок не выбирал язык сам. */
export function reportPlatformLocale(lang: string | undefined) {
  reportedLocale = lang
  return refreshPlatformLocale()
}
/** Готово — когда словарь загружен: игра ждёт его, чтобы не показаться на прежнем языке. */
export function refreshPlatformLocale() {
  // сохранённый выбор мог прийти только что из облака площадки — тогда он и применяется
  return applyLocale(savedLocale() ?? resolveLocale(platformLocales()))
}

/** Явный выбор игрока: запоминается между запусками. */
export function chooseLocale(locale: Locale) {
  try {
    safeStorage().setItem(LANG_KEY, locale)
  } catch {
    // хранилище недоступно — язык всё равно сменится до перезагрузки
  }
  void applyLocale(locale)
}
