<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useAudioControls } from '../../composables/useAudioControls'
import type { Cheat } from '../CheatPanel/CheatPanel.vue'

/** Читы только при локальной разработке (vite dev): в сборку панель не попадает. */
const CheatPanel = import.meta.env.DEV ? defineAsyncComponent(() => import('../CheatPanel/CheatPanel.vue')) : null

/** scenarios — показать кнопку «Медовые истории» (выбор режима игры). */
defineProps<{ scenarios?: boolean }>()
defineEmits<{ close: []; reset: []; scenarios: []; achievements: []; cheat: [kind: Cheat] }>()
/** Множитель игрового времени из читов. */
const speed = defineModel<number>('speed', { required: true })

const { musicOn, toggleMusic, soundOn, toggleSound } = useAudioControls()
</script>

<template>
  <div class="settings-modal" @click.self="$emit('close')">
    <section class="settings-modal__window" role="dialog" aria-modal="true" aria-label="Настройки">
      <header class="settings-modal__head">
        <h2 class="game-panel__title">Настройки</h2>
        <button class="game-button game-button--close" aria-label="Закрыть" @click="$emit('close')">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>

      <h3 class="game-panel__label">Звук</h3>
      <div class="settings-modal__row">
        <button class="game-button game-button--plain" :aria-pressed="musicOn" @click="toggleMusic">
          <i class="game-icon game-icon--music" aria-hidden="true"></i>
          Музыка
        </button>
        <button class="game-button game-button--plain" :aria-pressed="soundOn" @click="toggleSound">
          <i class="game-icon game-icon--sound" aria-hidden="true"></i>
          Звуки
        </button>
      </div>

      <CheatPanel v-if="CheatPanel" v-model:speed="speed" @cheat="$emit('cheat', $event)" />

      <footer class="settings-modal__foot">
        <button v-if="scenarios" class="game-button game-button--plain" @click="$emit('scenarios')">
          Медовые истории
        </button>
        <button class="game-button game-button--plain" @click="$emit('achievements')">
          <i class="game-icon game-icon--trophy" aria-hidden="true"></i>
          Достижения
        </button>
        <button class="game-button game-button--plain game-button--danger" @click="$emit('reset')">
          Сбросить прогресс
        </button>
      </footer>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
