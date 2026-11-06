<script setup lang="ts">
import { formatDuration, type OfflineSummary } from '../../view-models/hints'
import ModalWindow from '../ModalWindow/ModalWindow.vue'

// «С возвращением»: что пасека сделала, пока игрока не было.

defineProps<{ summary: OfflineSummary }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <ModalWindow class="offline-modal" title="С возвращением!">
    <p class="offline-modal__text">
      <template v-if="summary.capped">Тебя не было больше {{ formatDuration(summary.seconds) }} — засчитано {{ formatDuration(summary.seconds) }}.</template>
      <template v-else>Тебя не было {{ formatDuration(summary.seconds) }}.</template>
    </p>
    <p class="offline-modal__text">Пчёлы сделали <b>{{ summary.honey }}</b> мёда<span v-if="summary.coins">, лавка выручила <b>{{ summary.coins }}</b> монет</span>.</p>
    <p v-if="summary.storageFull" class="offline-modal__text offline-modal__text--warn">Склад мёда полон — собери мёд из ульев или построй лавку.</p>
    <template #actions>
      <button class="offline-modal__button wood-button" @click="emit('close')">Продолжить</button>
    </template>
  </ModalWindow>
</template>

<style lang="scss" src="./styles/component.scss"></style>
