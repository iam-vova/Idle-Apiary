<script setup lang="ts">
import { computed } from 'vue'

// Кнопка интерфейса. Булевы пропсы — модификаторы блока: <GameButton primary wide>.
const props = defineProps<{
  primary?: boolean
  build?: boolean
  plain?: boolean
  danger?: boolean
  go?: boolean
  close?: boolean
  pill?: boolean
  round?: boolean
  small?: boolean
  wide?: boolean
  off?: boolean
  ready?: boolean
  /** Подсветка обучения; TutorialCoach ищет `.game-button--hint`. */
  hint?: boolean
  /** Счётчик в углу; 0 — скрыт. */
  badge?: number
  /** Подпись счётчика для экранного диктора; без неё счётчик скрыт от него. */
  badgeLabel?: string
}>()

const MODS = [
  'primary',
  'build',
  'plain',
  'danger',
  'go',
  'close',
  'pill',
  'round',
  'small',
  'wide',
  'off',
  'ready',
  'hint',
] as const
const mods = computed(() => MODS.filter((m) => props[m]).map((m) => `game-button--${m}`))
</script>

<template>
  <button class="game-button" :class="mods">
    <slot />
    <span
      v-if="badge"
      class="game-button__badge"
      :aria-label="badgeLabel"
      :aria-hidden="badgeLabel ? undefined : 'true'"
    >
      {{ badge }}
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
