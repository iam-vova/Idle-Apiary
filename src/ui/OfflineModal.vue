<script setup lang="ts">
import { formatDuration, type OfflineSummary } from './hints'

// «С возвращением»: что пасека сделала, пока игрока не было.

defineProps<{ summary: OfflineSummary }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <div class="modal-bg">
    <div class="modal parchment">
      <h2>С возвращением!</h2>
      <p v-if="summary.capped">Тебя не было больше {{ formatDuration(summary.seconds) }} — засчитано {{ formatDuration(summary.seconds) }}.</p>
      <p v-else>Тебя не было {{ formatDuration(summary.seconds) }}.</p>
      <p>Пчёлы сделали <b>{{ summary.honey }}</b> мёда<span v-if="summary.coins">, лавка выручила <b>{{ summary.coins }}</b> монет</span>.</p>
      <p v-if="summary.storageFull" class="warn">Склад мёда полон — собери мёд из ульев или построй лавку.</p>
      <button class="btn-wood" @click="emit('close')">Продолжить</button>
    </div>
  </div>
</template>
