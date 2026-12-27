<script setup lang="ts">
// Полоса прогресса: value от 0 до 1, подпись поверх. Слот — дополнительные метки внутри полосы.
defineProps<{
  value: number
  text?: string
  thin?: boolean
  nectar?: boolean
  honey?: boolean
  water?: boolean
  done?: boolean
}>()
</script>

<template>
  <div
    class="game-bar"
    :class="{
      'game-bar--thin': thin,
      'game-bar--nectar': nectar,
      'game-bar--honey': honey,
      'game-bar--water': water,
      'game-bar--done': done,
    }"
  >
    <span class="game-bar__fill" :style="{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }"></span>
    <span v-if="text || $slots.text" class="game-bar__text">
      <span class="game-bar__label">
        <slot name="text">{{ text }}</slot>
      </span>
    </span>
    <slot />
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
