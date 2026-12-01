<script setup lang="ts">
import { useAudioControls } from '../../composables/useAudioControls'

defineProps<{
  lab: boolean
  playing: boolean
  /** Подпись кнопки пути: глава и прогресс. */
  journeyLabel: string
  /** Сколько наград ждёт в окне пути. */
  claimable: number
}>()
defineEmits<{ journey: []; 'toggle-play': []; reset: [] }>()

const { musicOn, toggleMusic, soundOn, toggleSound } = useAudioControls()
</script>

<template>
  <div class="game-tools">
    <template v-if="!lab">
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
    </template>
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
    <a v-if="lab" class="game-button game-button--pill" href="/">К пасеке</a>
    <template v-else>
      <!-- Временная кнопка для плейтестов. -->
      <button class="game-button game-button--plain game-button--danger" @click="$emit('reset')">Сброс</button>
      <a
        class="game-button game-button--round"
        href="/?lab=1"
        target="_blank"
        aria-label="Открыть лабораторию в новой вкладке"
      >
        <i class="game-icon game-icon--gear" aria-hidden="true"></i>
      </a>
    </template>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
