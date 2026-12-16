import { computed, ref, type Ref } from 'vue'
import { sfx } from '../audio/sfx'
import { grantQuestReward, type BlenderProduction } from '../services/blender-production'
import type { FarmProgress } from '../services/blender-save'
import { journeyChapters, journeySummary } from '../view-models/blender-journey'
import {
  advanceQuestCard,
  BLENDER_QUESTS,
  blenderQuest,
  chapterStart,
  createQuestCard,
  QUEST_CHAPTERS,
  questGuide,
  unclaimedReward,
  type QuestCardState,
} from '../view-models/blender-quests'

/**
 * Задания и путь пасечника: текущая цель, главы и накопленные награды.
 * Состояние игры не реактивно, поэтому вычисления следят за счётчиком `revision`.
 */
export function useQuestJourney(
  session: BlenderProduction,
  saved: FarmProgress | undefined,
  revision: Ref<number>,
  boardOwned: () => boolean,
  /** Праздник состоялся: только после него открывается глава «Мастер-пасечник». */
  festivalDone: () => boolean = () => true,
) {
  /** Пока праздника не было, путь останавливается перед главой после него. */
  const masterStart = chapterStart(QUEST_CHAPTERS.length - 1)
  const waiting = () => !festivalDone() && card.value.index >= masterStart
  const questIndex = saved?.questIndex ?? 0
  const card = ref<QuestCardState>({
    ...createQuestCard(),
    index: questIndex,
    phase: questIndex === BLENDER_QUESTS.length ? 'finished' : 'active',
  })
  /** Игрок скрыл карточку задания крестиком. */
  const hidden = ref(saved?.guideHidden ?? false)
  const largestOrder = ref(saved?.largestOrder ?? 0)
  // Награды за засчитанные цели копятся; игрок забирает их в окне пути. Сюда же позже встанет удвоение за рекламу.
  const claimed = ref(Math.min(saved?.rewardsClaimed ?? questIndex, questIndex))

  const guide = computed(() => {
    void revision.value
    return waiting() ? null : questGuide(session.game, boardOwned(), card.value.index, largestOrder.value)
  })
  /** Карточка задания есть только в обучении: в свободной главе цели живут в окне пути. */
  const cardGuide = computed(() => (guide.value && guide.value.action !== 'journey' ? guide.value : null))
  const done = computed(() => {
    const credited = card.value.phase === 'done' || card.value.phase === 'gap'
    return Math.min(BLENDER_QUESTS.length, card.value.index + Number(credited))
  })
  const claimable = computed(() => Math.max(0, done.value - claimed.value))
  const claimTotal = computed(() => unclaimedReward(claimed.value, done.value))
  const chapters = computed(() => {
    void revision.value
    const quests = BLENDER_QUESTS.map((_, i) => blenderQuest(session.game, boardOwned(), i, largestOrder.value)!)
    return journeyChapters(quests, {
      index: waiting() ? masterStart - 1 : card.value.index,
      done: done.value,
      claimed: claimed.value,
      finished: card.value.phase === 'finished',
    })
  })
  const journey = computed(() => {
    void revision.value
    const summary = journeySummary(chapters.value)
    return waiting() ? { ...summary, label: 'Праздник · фестиваль' } : summary
  })

  /**
   * Шаг карточки: выполнено → «Выполнено» → следующее задание. Награда сама не выдаётся — ждёт в окне пути.
   * Возвращает `true`, если состояние изменилось и его пора сохранить.
   */
  function advance(now: number) {
    const next = advanceQuestCard(card.value, guide.value?.complete ?? false, now)
    if (next === card.value) return false
    if (next.index !== card.value.index) hidden.value = false
    card.value = next
    if (next.phase === 'done') sfx.quest()
    return true
  }
  /** Забирает все ждущие награды; возвращает, сколько монет выдано. */
  function claim() {
    const total = claimTotal.value
    if (!total) return 0
    grantQuestReward(session, total)
    sfx.coins(total)
    claimed.value = done.value
    revision.value++
    return total
  }
  /** Запоминает самый крупный выполненный заказ — по нему считается одна из целей. */
  function noteOrder(amount: number) {
    largestOrder.value = Math.max(largestOrder.value, Math.min(9, amount))
  }
  /** Для читов: перейти к началу следующей главы, награды пропущенных целей считаются выданными. */
  function skipChapter() {
    const next = QUEST_CHAPTERS.findIndex((_, i) => chapterStart(i) > card.value.index)
    if (next < 0) return false
    const index = chapterStart(next)
    card.value = { ...createQuestCard(), index }
    claimed.value = index
    hidden.value = false
    revision.value++
    return true
  }
  /** Прогресс заданий для сохранения. */
  const progress = () => ({
    largestOrder: largestOrder.value,
    guideHidden: hidden.value,
    rewardsClaimed: Math.min(claimed.value, done.value),
  })

  return {
    card,
    hidden,
    guide,
    cardGuide,
    claimable,
    claimTotal,
    chapters,
    journey,
    advance,
    claim,
    noteOrder,
    skipChapter,
    progress,
  }
}
