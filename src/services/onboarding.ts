/**
 * Обучение и реплики пасечника: что игрок уже видел. Своё хранилище — переживает «Начать историю заново»,
 * чтобы приветствие и реплики не повторялись; пропуск обучения тоже запоминается.
 */
import { t } from '../i18n'

const KEY = 'idle-apiary.onboarding'

interface Store {
  seen: string[]
  skipped: boolean
}

function load(): Store {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Store>
    return {
      seen: Array.isArray(v.seen) ? v.seen.filter((s) => typeof s === 'string') : [],
      skipped: v.skipped === true,
    }
  } catch {
    return { seen: [], skipped: false }
  }
}

function save(store: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    // приватный режим — обучение покажется снова
  }
}

export const wasSeen = (id: string) => load().seen.includes(id)

export function markSeen(id: string) {
  const store = load()
  if (!store.seen.includes(id)) save({ ...store, seen: [...store.seen, id] })
}

export const tutorialSkipped = () => load().skipped

export function skipTutorial() {
  save({ ...load(), skipped: true })
}

export type IntroId = 'apiary' | 'jar' | 'statue'

/** Приветствие пасечника в начале истории. */
export const introOf = (id: IntroId) => ({
  title: t(`hud.intros.${id}.title`),
  text: t(`hud.intros.${id}.text`),
})

/**
 * Реплика пасечника в начале главы кампании (номер главы с нуля); главы 1–5.
 * Во второй главе доска могла появиться раньше — тогда пасечник зовёт не строить её, а принять заказ.
 */
export function chapterLine(n: number, board = false): string | undefined {
  if (n === 1 && board) return t('hud.chapters.c1Board')
  return n >= 1 && n <= 5 && Number.isInteger(n) ? t(`hud.chapters.c${n as 1 | 2 | 3 | 4 | 5}`) : undefined
}
