/**
 * Обучение и реплики пасечника: что игрок уже видел. Своё хранилище — переживает «Начать историю заново»,
 * чтобы приветствие и реплики не повторялись; пропуск обучения тоже запоминается.
 */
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

/** Приветствие пасечника в начале истории. */
export const INTROS = {
  apiary: {
    title: 'Добро пожаловать!',
    text: 'Давай превратим эту поляну в цветущую пасеку и устроим настоящий медовый фестиваль! Начнём с первого улья.',
  },
  jar: {
    title: 'Большая банка',
    text: 'Наполним огромную банку мёдом! Разводи пчёл, сажай цветы и отправляй мёд в банку — её карточка слева вверху.',
  },
  statue: {
    title: 'Восковой шедевр',
    text: 'Пчёлы принесут воск, а мы вылепим из него статую. Постамент, мастерская и детали — в карточке слева вверху.',
  },
} as const

/** Реплики пасечника в начале глав кампании (номер главы с нуля). */
export const CHAPTER_LINES: Record<number, string> = {
  1: 'Пора искать покупателей! Поставь доску заказов — по ней приходят заказы на мёд.',
  2: 'Хозяйство растёт. Медогонка и лавка помогут: мёд будет перерабатываться и продаваться сам.',
  3: 'Новые цветы — новые сорта мёда. Пусть сад цветёт!',
  4: 'Скоро праздник! Готовь мёд всех сортов к медовому фестивалю.',
  5: 'Фестиваль удался! Теперь ты настоящий мастер-пасечник.',
}
