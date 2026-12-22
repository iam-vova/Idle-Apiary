<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLocale } from '../../composables/useLocale'
import type { ChapterView, JourneyView } from '../../view-models/blender-journey'

const props = defineProps<{
  chapters: ChapterView[]
  journey: JourneyView
  /** Сколько наград ждёт и сколько в них монет. */
  claimable: number
  claimTotal: number
  /** Текущее задание обучения — для кнопки «К цели»; пусто, если вести некуда. */
  goal: string
}>()
defineEmits<{ claim: [button: HTMLElement]; go: []; close: [] }>()
const { t } = useLocale()

// Главы листаются по одной: сначала открыта та, где ждёт награда, иначе текущая; после финала — последняя.
// Когда награды забраны или глава пройдена, слайдер сам переходит к новой главе.
const start = computed(() => {
  const c = props.chapters.find((c) => c.unpaid) ?? props.chapters.find((c) => c.current) ?? props.chapters.at(-1)
  return Math.max(0, c ? props.chapters.indexOf(c) : 0)
})
const page = ref(start.value)
watch(start, (next) => (page.value = next))
const go = (step: number) => (page.value = Math.min(props.chapters.length - 1, Math.max(0, page.value + step)))
// Свайп пальцем или мышью: сдвиг больше 50 px листает главу.
let swipeX: number | null = null
const swipeEnd = (x: number) => {
  if (swipeX !== null && Math.abs(x - swipeX) > 50) go(x < swipeX ? 1 : -1)
  swipeX = null
}

function note(chapter: ChapterView) {
  if (chapter.done) return t('quests.journey.done')
  if (chapter.current) return t('quests.journey.count', { done: chapter.doneCount, total: chapter.quests.length })
  return t(chapter.soon ? 'quests.journey.soon' : 'quests.journey.locked')
}
function label(quest: ChapterView['quests'][number]) {
  if (quest.unpaid) return t('quests.journey.rewardWaits', { text: quest.text })
  return quest.current
    ? t('quests.journey.goalProgress', { text: quest.text, progress: quest.progress, target: quest.target })
    : quest.text
}
</script>

<template>
  <div class="journey-modal" @click.self="$emit('close')">
    <section class="journey-modal__window" role="dialog" aria-modal="true" :aria-label="t('quests.journey.title')">
      <header class="journey-modal__head">
        <h2 class="game-panel__title">{{ t('quests.journey.title') }}</h2>
        <div
          class="game-bar"
          role="progressbar"
          :aria-label="t('quests.journey.progressLabel')"
          :aria-valuenow="Math.round(journey.share * 100)"
          aria-valuemax="100"
          aria-valuemin="0"
        >
          <span class="game-bar__fill" :style="{ width: `${journey.share * 100}%` }"></span>
          <span class="game-bar__text">
            {{ t('quests.journey.chapterOf', { chapter: journey.chapter, total: journey.total }) }}
          </span>
        </div>
        <button class="game-button game-button--close" :aria-label="t('common.close')" @click="$emit('close')">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>

      <div class="journey-modal__slider">
        <button
          class="game-button game-button--round journey-modal__arrow"
          :aria-label="t('quests.journey.prev')"
          :disabled="page === 0"
          @click="go(-1)"
        >
          <i class="game-icon game-icon--arrow" aria-hidden="true"></i>
        </button>
        <div
          class="journey-modal__viewport"
          @pointerdown="swipeX = $event.clientX"
          @pointerup="swipeEnd($event.clientX)"
          @pointercancel="swipeX = null"
        >
          <div class="journey-modal__track" :style="{ transform: `translateX(${-page * 100}%)` }">
            <article
              v-for="chapter in chapters"
              :key="chapter.index"
              class="journey-modal__chapter"
              :class="{
                'journey-modal__chapter--done': chapter.done,
                'journey-modal__chapter--current': chapter.current,
              }"
            >
              <div class="journey-modal__chapter-head">
                <span class="journey-modal__badge">
                  <i v-if="chapter.done" class="game-icon game-icon--check" aria-hidden="true"></i>
                  <template v-else>{{ chapter.index + 1 }}</template>
                </span>
                <span class="journey-modal__name">
                  <small>{{ t('quests.journey.chapter', { chapter: chapter.index + 1 }) }}</small>
                  {{ chapter.name }}
                </span>
                <span class="journey-modal__note">{{ note(chapter) }}</span>
              </div>
              <p v-if="chapter.locked" class="journey-modal__hint">
                {{ t('quests.journey.opensAfter', { chapter: chapter.index }) }}
              </p>
              <template v-else>
                <p v-if="chapter.current && chapter.free" class="journey-modal__hint">
                  {{ t('quests.journey.anyOrder') }}
                </p>
                <ul class="journey-modal__tasks">
                  <li
                    v-for="quest in chapter.quests"
                    :key="quest.id"
                    :class="{ 'is-done': quest.done, 'is-current': quest.current, 'is-ready': quest.unpaid }"
                  >
                    <span><i v-if="quest.done" class="game-icon game-icon--check" aria-hidden="true"></i></span>
                    {{ label(quest) }}
                    <b v-if="!quest.done || quest.unpaid">
                      <i class="game-icon game-icon--coin" aria-hidden="true"></i>
                      +{{ quest.reward }}
                    </b>
                  </li>
                </ul>
              </template>
            </article>
          </div>
        </div>
        <button
          class="game-button game-button--round journey-modal__arrow journey-modal__arrow--next"
          :aria-label="t('quests.journey.next')"
          :disabled="page === chapters.length - 1"
          @click="go(1)"
        >
          <i class="game-icon game-icon--arrow" aria-hidden="true"></i>
        </button>
      </div>
      <div class="journey-modal__dots" aria-hidden="true">
        <i v-for="(c, i) in chapters" :key="c.index" :class="{ 'is-shown': i === page, 'is-done': c.done }"></i>
      </div>

      <footer v-if="claimable" class="journey-modal__foot">
        <button class="game-button game-button--primary" @click="$emit('claim', $event.currentTarget as HTMLElement)">
          {{ claimable > 1 ? t('quests.journey.claimMany', { count: claimable }) : t('quests.journey.claimOne') }}
          <span>
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            +{{ claimTotal }}
          </span>
        </button>
      </footer>
      <footer v-else-if="goal" class="journey-modal__foot">
        <button class="game-button game-button--build" @click="$emit('go')">
          {{ t('quests.journey.toGoal', { goal: goal.toLowerCase() }) }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
