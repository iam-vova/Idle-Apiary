<script setup lang="ts">
import ModalWindow from '../ModalWindow/ModalWindow.vue'

// Подтверждение необратимого действия (сброс прогресса).

defineProps<{ title: string; text: string; confirm: string }>()
const emit = defineEmits<{ yes: []; no: [] }>()
</script>

<template>
  <ModalWindow class="confirm-modal" :title="title">
    <p class="confirm-modal__text">{{ text }}</p>
    <template #actions>
      <button class="confirm-modal__button wood-button wood-button--danger" @click="emit('yes')">{{ confirm }}</button>
      <button class="confirm-modal__button wood-button wood-button--plain" @click="emit('no')">Отмена</button>
    </template>
  </ModalWindow>
</template>

<style lang="scss" src="./styles/component.scss"></style>
