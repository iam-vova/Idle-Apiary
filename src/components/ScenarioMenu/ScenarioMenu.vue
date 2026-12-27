<script setup lang="ts">
import { computed, ref } from 'vue'
import hive from '../../assets/scenarios/hive.webp'
import jar from '../../assets/scenarios/jar.webp'
import statue from '../../assets/scenarios/statue.webp'
import statueOpen from '../../assets/scenarios/statue-open.webp'
import { useLocale } from '../../composables/useLocale'
import type { ScenarioId } from '../../services/scenario-records'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'
import { useFocusTrap } from '../../composables/useFocusTrap'

/** play — можно начать, continue — уже начат, done — пройден (можно вернуться), locked — закрыт, soon — откроется в обновлении. */
export type ScenarioState = 'play' | 'continue' | 'done' | 'locked' | 'soon'

const props = defineProps<{
  states: Record<'apiary' | 'jar' | 'statue', ScenarioState>
  /** Лучшее время прохождения, уже в словах («1 ч 05 мин»). */
  best: Partial<Record<'apiary' | 'jar' | 'statue', string>>
  /** Меню при запуске, карта ещё не загружена: фон — картинка долины, как у загрузочного экрана. */
  cover?: boolean
  /** Открыто из настроек поверх игры: можно закрыть и вернуться к пасеке. */
  closable?: boolean
}>()
defineEmits<{ play: [id: ScenarioId]; achievements: []; close: [] }>()

const { t } = useLocale()
/** Названия и описания карточек — в словаре misc.scenarios.cards по id. */
const cards = [
  { id: 'apiary', image: hive },
  { id: 'jar', image: jar },
  { id: 'statue', image: statue },
] as const
/** «Восковой шедевр» пройден — на карточке открытая статуя, а не покрывало. */
const imageOf = (card: (typeof cards)[number]) =>
  card.id === 'statue' && props.states.statue === 'done' ? statueOpen : card.image
const playable = (id: ScenarioId) => !['locked', 'soon'].includes(props.states[id])
const doneCount = computed(() => cards.filter((c) => props.states[c.id] === 'done').length)
/** Веточка у заголовка — та же, что у заголовков книги пасеки. */
const SPRIG =
  'M32 34Q8 21 5 8Q32 11 32 34M49 26Q29 19 30 3Q49 8 49 26M57 21Q63 0 84 3Q76 17 57 21M45 29Q60 20 76 25Q62 40 45 29M25 36Q43 28 55 40Q40 49 25 36'
// окно держит фокус клавиатуры: Tab и Enter не достают до карты за ним
const dialogEl = ref<HTMLElement>()
useFocusTrap(dialogEl)
</script>

<template>
  <div class="scenario-menu" :class="{ 'scenario-menu--cover': cover, 'scenario-menu--closable': closable }">
    <section
      class="scenario-menu__window"
      ref="dialogEl"
      role="dialog"
      aria-modal="true"
      :aria-label="t('misc.scenarios.title')"
    >
      <h2 class="scenario-menu__title">
        <svg
          v-for="side in ['left', 'right']"
          :key="side"
          class="scenario-menu__sprig"
          :class="`scenario-menu__sprig--${side}`"
          viewBox="0 0 90 48"
          aria-hidden="true"
        >
          <path fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" d="M6 37 Q36 39 74 10" />
          <path fill="currentColor" :d="SPRIG" />
        </svg>
        <span>{{ t('misc.scenarios.title') }}</span>
      </h2>
      <p class="scenario-menu__progress">
        {{ t('misc.scenarios.progress', { n: String(doneCount), total: String(cards.length) }) }}
      </p>
      <button
        class="scenario-menu__trophy"
        :aria-label="t('misc.scenarios.achievements')"
        @click="$emit('achievements')"
      >
        <GameIcon name="trophy" />
      </button>
      <button v-if="closable" class="scenario-menu__close" :aria-label="t('common.close')" @click="$emit('close')">
        <GameIcon name="close" />
      </button>
      <ul class="scenario-menu__cards">
        <li
          v-for="card in cards"
          :key="card.id"
          class="scenario-menu__card"
          :class="{ 'scenario-menu__card--locked': states[card.id] === 'locked' }"
        >
          <div class="scenario-menu__art">
            <img class="scenario-menu__image" :src="imageOf(card)" alt="" />
            <GameIcon
              name="lock"
              v-if="states[card.id] === 'locked'"
              class="scenario-menu__badge"
              :aria-label="t('misc.scenarios.locked')"
            />
            <span v-else-if="states[card.id] === 'done'" class="scenario-menu__badge scenario-menu__badge--done">
              <GameIcon name="check" />
            </span>
          </div>
          <h3>{{ t(`misc.scenarios.cards.${card.id}.title`) }}</h3>
          <p>{{ t(`misc.scenarios.cards.${card.id}.text`) }}</p>
          <p v-if="best[card.id]" class="scenario-menu__best">
            {{ t('misc.scenarios.best', { time: best[card.id] ?? '' }) }}
          </p>
          <GameButton
            wide
            :build="states[card.id] !== 'done'"
            :class="{ 'scenario-menu__again': states[card.id] === 'done' }"
            :disabled="!playable(card.id)"
            @click="playable(card.id) && $emit('play', card.id)"
          >
            {{ t(`misc.scenarios.state.${states[card.id]}`) }}
          </GameButton>
        </li>
      </ul>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
