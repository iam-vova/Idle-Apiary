<script setup lang="ts">
import hive from '../../assets/scenarios/hive.webp'
import jar from '../../assets/scenarios/jar.webp'
import statue from '../../assets/scenarios/statue.webp'
import statueOpen from '../../assets/scenarios/statue-open.webp'
import type { ScenarioId } from '../../services/scenario-records'

/** play — можно начать, continue — уже начат, done — пройден (можно вернуться), locked — закрыт, soon — откроется в обновлении. */
export type ScenarioState = 'play' | 'continue' | 'done' | 'locked' | 'soon'

const props = defineProps<{
  states: Record<'apiary' | 'jar' | 'statue', ScenarioState>
  /** Лучшее время прохождения, уже в словах («1 ч 05 мин»). */
  best: Partial<Record<'apiary' | 'jar' | 'statue', string>>
  /** Меню при запуске, карта ещё не загружена: фон — картинка долины, как у загрузочного экрана. */
  cover?: boolean
}>()
defineEmits<{ play: [id: ScenarioId]; achievements: [] }>()

const cards = [
  { id: 'apiary', title: 'Маленькая пасека', text: 'Обустройте пасеку и устройте медовый фестиваль', image: hive },
  { id: 'jar', title: 'Большая банка', text: 'Наполните огромную банку мёдом', image: jar },
  { id: 'statue', title: 'Восковой шедевр', text: 'Соберите воск и слепите статую пчелы', image: statue },
] as const
const label: Record<ScenarioState, string> = {
  play: 'Играть',
  continue: 'Продолжить',
  done: 'Играть снова',
  locked: 'Откроется после «Маленькой пасеки»',
  soon: 'Скоро',
}
/** «Восковой шедевр» пройден — на карточке открытая статуя, а не покрывало. */
const imageOf = (card: (typeof cards)[number]) =>
  card.id === 'statue' && props.states.statue === 'done' ? statueOpen : card.image
const playable = (id: ScenarioId) => !['locked', 'soon'].includes(props.states[id])
</script>

<template>
  <div class="scenario-menu" :class="{ 'scenario-menu--cover': cover }">
    <section class="scenario-menu__window" role="dialog" aria-modal="true" aria-label="Медовые истории">
      <h2 class="scenario-menu__title">Медовые истории</h2>
      <button class="scenario-menu__trophy" aria-label="Достижения" @click="$emit('achievements')">
        <i class="game-icon game-icon--trophy" aria-hidden="true"></i>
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
            <i
              v-if="states[card.id] === 'locked'"
              class="game-icon game-icon--lock scenario-menu__badge"
              aria-label="Закрыто"
            ></i>
            <span v-else-if="states[card.id] === 'done'" class="scenario-menu__badge scenario-menu__badge--done">
              <i class="game-icon game-icon--check" aria-hidden="true"></i>
            </span>
          </div>
          <h3>{{ card.title }}</h3>
          <p>{{ card.text }}</p>
          <p v-if="best[card.id]" class="scenario-menu__best">Лучшее время: {{ best[card.id] }}</p>
          <button
            class="game-button game-button--wide game-button--build"
            :disabled="!playable(card.id)"
            @click="playable(card.id) && $emit('play', card.id)"
          >
            {{ label[states[card.id]] }}
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
