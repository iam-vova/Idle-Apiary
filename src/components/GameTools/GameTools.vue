<script setup lang="ts">
import { useAudioControls } from '../../composables/useAudioControls'

defineProps<{
  playing: boolean
  /** Подпись кнопки пути: глава и прогресс; пусто — кнопки нет (сценарии без глав). */
  journeyLabel: string
  /** Сколько наград ждёт в окне пути. */
  claimable: number
}>()
defineEmits<{ journey: []; 'toggle-play': []; settings: []; cheats: [] }>()
/** Кнопка читов — только при локальной разработке. */
const dev = import.meta.env.DEV

const { musicOn, toggleMusic, soundOn, toggleSound } = useAudioControls()
</script>

<template>
  <div class="game-tools">
    <button
      v-if="journeyLabel"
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
    <button
      class="game-button game-button--round"
      :class="{ 'game-button--off': !musicOn }"
      :aria-label="musicOn ? 'Выключить музыку' : 'Включить музыку'"
      :aria-pressed="musicOn"
      @click="toggleMusic"
    >
      <i class="game-icon game-icon--music" aria-hidden="true"></i>
    </button>
    <button
      class="game-button game-button--round"
      :class="{ 'game-button--off': !soundOn }"
      :aria-label="soundOn ? 'Выключить звуки' : 'Включить звуки'"
      :aria-pressed="soundOn"
      @click="toggleSound"
    >
      <i class="game-icon game-icon--sound" aria-hidden="true"></i>
    </button>
    <button v-if="dev" class="game-button game-button--round" aria-label="Читы" title="Читы" @click="$emit('cheats')">
      🐞
    </button>
    <button class="game-button game-button--round" aria-label="Настройки" @click="$emit('settings')">
      <i class="game-icon game-icon--gear" aria-hidden="true"></i>
    </button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
