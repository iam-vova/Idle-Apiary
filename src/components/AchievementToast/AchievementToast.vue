<script setup lang="ts">
import { achievementIcon, type Achievement } from '../../services/achievements'

/** Открыто достижение: плашка сверху на несколько секунд, игру не прерывает. */
defineProps<{ achievement: Achievement }>()
</script>

<template>
  <div class="achievement-toast" role="status">
    <img class="achievement-toast__icon" :src="achievementIcon(achievement)" alt="" />
    <span class="achievement-toast__text">
      <small>Достижение открыто</small>
      <b>{{ achievement.title }}</b>
      <span>{{ achievement.text }}</span>
    </span>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
