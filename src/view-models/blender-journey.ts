import { t } from '../i18n'
import { chapterStart, QUEST_CHAPTERS, type blenderQuest } from './blender-quests'

type QuestView = NonNullable<ReturnType<typeof blenderQuest>>
export interface JourneyProgress {
  /** Номер текущего задания (в свободной главе — число засчитанных целей). */
  index: number
  /** Сколько заданий засчитано. */
  done: number
  /** За сколько заданий награда уже забрана. */
  claimed: number
  finished: boolean
}

/** Главы пути пасечника с заданиями: что пройдено, что идёт сейчас и где ждёт награда. */
export function journeyChapters(quests: QuestView[], progress: JourneyProgress) {
  return QUEST_CHAPTERS.map((chapter, index) => {
    const start = chapterStart(index)
    const done = chapter.count > 0 && progress.done >= start + chapter.count
    const current = !progress.finished && !done && chapter.count > 0 && progress.index >= start
    const list = quests.slice(start, start + chapter.count).map((quest, i) => {
      // В свободной главе цель засчитана, как только выполнена; в обучающей — по порядку.
      const complete = done || (chapter.free ? current && quest.complete : start + i < progress.done)
      return {
        ...quest,
        done: complete,
        current: current && !complete && (chapter.free || start + i === progress.index),
        // В обучающих главах награды забираются по порядку, поэтому известно, за какие задания они ждут.
        unpaid: !chapter.free && complete && start + i >= progress.claimed,
      }
    })
    // В свободной главе награды одинаковые и считаются счётчиком: ждущими показываем последние выполненные по списку.
    if (chapter.free) {
      const paid = Math.max(0, Math.min(chapter.count, progress.claimed - start))
      let waiting = list.filter((q) => q.done).length - paid
      for (let i = list.length - 1; i >= 0 && waiting > 0; i--) {
        if (!list[i]!.done) continue
        list[i]!.unpaid = true
        waiting--
      }
    }
    return {
      index,
      name: chapter.name,
      free: !!chapter.free,
      quests: list,
      done,
      current,
      unpaid: list.some((q) => q.unpaid),
      soon: chapter.count === 0,
      locked: !done && !current,
      doneCount: list.filter((q) => q.done).length,
    }
  })
}
export type ChapterView = ReturnType<typeof journeyChapters>[number]

/** Общий прогресс считается по всем главам: 100 % — только конец игры, а не конец готовых заданий. */
export function journeySummary(chapters: ChapterView[]) {
  const current = chapters.find((c) => c.current)
  const passed = chapters.filter((c) => c.done).length
  const next = current ?? chapters[passed]
  const part = current ? current.doneCount / current.quests.length : 0
  let label = t('quests.journey.finished')
  if (current)
    label = t('quests.journey.chapterProgress', {
      chapter: current.index + 1,
      done: current.doneCount,
      total: current.quests.length,
    })
  else if (next) label = t('quests.journey.chapter', { chapter: next.index + 1 }) // следующая ещё закрыта (глава 6 ждёт фестиваля)
  return {
    chapter: next ? next.index + 1 : chapters.length,
    total: chapters.length,
    share: (passed + part) / chapters.length,
    label,
  }
}
export type JourneyView = ReturnType<typeof journeySummary>
