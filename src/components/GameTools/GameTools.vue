<script setup lang="ts">
defineProps<{
  playing: boolean
  /** Подпись кнопки пути: глава и прогресс. */
  journeyLabel: string
  /** Сколько наград ждёт в окне пути. */
  claimable: number
}>()
defineEmits<{ journey: []; 'toggle-play': []; settings: [] }>()
</script>

<template>
  <div class="game-tools">
    <button
      class="game-button game-button--pill"
      :class="{ 'game-button--ready': claimable > 0 }"
      :aria-label="claimable ? `Открыть путь пасечника: наград ждёт ${claimable}` : 'Открыть путь пасечника'"
      @click="$emit('journey')"
    >
      <i class="game-icon game-icon--star" aria-hidden="true"></i>
      {{ journeyLabel }}
      <span v-if="claimable" class="game-button__badge" aria-hidden="true">{{ claimable }}</span>
    </button>
    <button
      class="game-button game-button--round"
      :aria-label="playing ? 'Пауза' : 'Продолжить'"
      @click="$emit('toggle-play')"
    >
      <i class="game-icon" :class="playing ? 'game-icon--pause' : 'game-icon--play'" aria-hidden="true"></i>
    </button>
    <button class="game-button game-button--round" aria-label="Настройки" @click="$emit('settings')">
      <i class="game-icon game-icon--gear" aria-hidden="true"></i>
    </button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
