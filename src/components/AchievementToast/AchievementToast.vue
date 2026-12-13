<script setup lang="ts">
import type { Achievement } from '../../services/achievements'

/** Открыто достижение: плашка сверху на несколько секунд, игру не прерывает. */
defineProps<{ achievement: Achievement }>()
</script>

<template>
  <div class="achievement-toast" role="status">
    <span class="achievement-toast__cup" aria-hidden="true">🏆</span>
    <span class="achievement-toast__text">
      <small>Достижение открыто</small>
      <b>{{ achievement.title }}</b>
      <span>{{ achievement.text }}</span>
    </span>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
