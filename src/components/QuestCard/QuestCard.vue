<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import GameBar from '../../ui/GameBar/GameBar.vue'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

defineProps<{
  /** Номер задания с единицы. */
  number: number
  title: string
  text: string
  progress: number
  target: number
  reward: number
  /** Подпись кнопки-стрелки: куда она ведёт. */
  actionText: string
  done: boolean
  ready: boolean
  /** Своя надпись на ленте вместо «Задание N» (финал). */
  ribbon?: string
  /** Значок задания — в компактной карточке телефона. */
  icon?: string
  /** Задания главы по порядку: пройденные, текущее и остальные — полоска из делений внизу карточки. */
  steps?: readonly { done: boolean; current: boolean }[]
}>()
defineEmits<{ hide: []; go: [] }>()
const { t } = useLocale()
</script>

<template>
  <!-- вся карточка ведёт к цели, как и стрелка (на телефоне стрелки нет) -->
  <section
    class="quest-card"
    :class="{ 'quest-card--done': done, 'quest-card--go': !done && ready }"
    :aria-label="t('hud.questCard.aria')"
    @click="!done && ready && $emit('go')"
  >
    <span class="quest-card__ribbon">
      {{ done ? t('hud.questCard.done') : (ribbon ?? t('hud.questCard.ribbon', { number: String(number) })) }}
    </span>
    <button class="quest-card__close" :aria-label="t('hud.questCard.hide')" @click.stop="$emit('hide')">
      <GameIcon name="close" />
    </button>
    <img v-if="icon" class="quest-card__icon" :src="icon" alt="" />
    <h2 class="quest-card__title">{{ title }}</h2>
    <div class="quest-card__row">
      <GameBar
        :value="progress / target"
        role="progressbar"
        :aria-label="t('hud.questCard.progress')"
        :aria-valuenow="progress"
        :aria-valuemax="target"
        aria-valuemin="0"
      >
        <template #text>{{ text }} · {{ progress }}/{{ target }}</template>
      </GameBar>
      <p class="quest-card__task">{{ text }}</p>
      <span class="quest-card__count">{{ progress }}/{{ target }}</span>
      <span
        v-if="reward > 0"
        class="quest-card__reward"
        :aria-label="t('hud.questCard.reward', { reward: String(reward) })"
      >
        <GameIcon name="coin" />
        +{{ reward }}
      </span>
      <GameButton
        go
        v-if="!done"
        :disabled="!ready"
        :aria-label="actionText"
        :title="actionText"
        @click.stop="$emit('go')"
      >
        <GameIcon name="arrow" />
      </GameButton>
    </div>
    <ol
      v-if="steps && steps.length > 1"
      class="quest-card__steps"
      :aria-label="
        t('hud.questCard.steps', { done: String(steps.filter((s) => s.done).length), total: String(steps.length) })
      "
    >
      <li v-for="(step, i) in steps" :key="i" :class="{ 'is-done': step.done, 'is-current': step.current }"></li>
    </ol>
  </section>
</template>

<style lang="scss" src="./styles/component.scss"></style>
