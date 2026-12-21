<script setup lang="ts">
import keeper from '../../assets/onboarding/keeper-portrait.webp'
import { useLocale } from '../../composables/useLocale'

/** Короткая реплика пасечника внизу экрана: новая глава или механика. Игру не останавливает. */
defineProps<{ text: string }>()
defineEmits<{ close: [] }>()
const { t } = useLocale()
</script>

<template>
  <button class="keeper-line" aria-live="polite" :title="t('common.close')" @click="$emit('close')">
    <img class="keeper-line__portrait" :src="keeper" alt="" />
    <span class="keeper-line__bubble">{{ text }}</span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
