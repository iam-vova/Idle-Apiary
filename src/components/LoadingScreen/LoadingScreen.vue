<script setup lang="ts">
import { computed } from 'vue'
import logo from '../../assets/blender/loading/logo.webp'
import keeper from '../../assets/blender/loading/keeper.webp'

const props = defineProps<{
  /** Доля загруженного, 0…1. */
  progress: number
  /** Текст ошибки; пусто — грузимся. */
  failure: string
}>()
const percent = computed(() => Math.round(Math.min(1, Math.max(0, props.progress)) * 100))
</script>

<template>
  <div class="loading-screen">
    <img class="loading-screen__logo" :src="logo" alt="Пасека" />
    <div class="loading-screen__stage" aria-hidden="true">
      <div class="loading-screen__keeper">
        <img class="loading-screen__keeper-image" :src="keeper" alt="" />
      </div>
    </div>
    <div class="loading-screen__status" :role="failure ? 'alert' : 'status'">
      <p class="loading-screen__text">{{ failure || 'Загрузка…' }}</p>
      <div
        v-if="!failure"
        class="loading-screen__bar"
        role="progressbar"
        aria-label="Загрузка пасеки"
        :aria-valuenow="percent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span class="loading-screen__fill" :style="{ width: `${percent}%` }"></span>
      </div>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
