<script setup lang="ts">
import { useAudioControls } from '../../composables/useAudioControls'

export type Cheat = 'coins100' | 'coins1000' | 'honey' | 'water'

defineEmits<{ close: []; reset: []; cheat: [kind: Cheat] }>()
/** Множитель игрового времени: читы для плейтестов. */
const speed = defineModel<number>('speed', { required: true })

const { musicOn, toggleMusic, soundOn, toggleSound } = useAudioControls()
const SPEEDS = [1, 5, 20]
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

      <!-- Временно, для плейтестов. -->
      <h3 class="game-panel__label">Читы</h3>
      <div class="settings-modal__row">
        <button class="game-button game-button--plain" @click="$emit('cheat', 'coins100')">+100 монет</button>
        <button class="game-button game-button--plain" @click="$emit('cheat', 'coins1000')">+1000 монет</button>
        <button class="game-button game-button--plain" @click="$emit('cheat', 'honey')">Ульи полны мёда</button>
        <button class="game-button game-button--plain" @click="$emit('cheat', 'water')">Полить всё</button>
      </div>
      <div class="settings-modal__row" role="group" aria-label="Скорость времени">
        <span class="settings-modal__caption">Скорость</span>
        <button
          v-for="value in SPEEDS"
          :key="value"
          class="game-button game-button--plain"
          :aria-pressed="speed === value"
          @click="speed = value"
        >
          ×{{ value }}
        </button>
      </div>

      <footer class="settings-modal__foot">
        <button class="game-button game-button--plain game-button--danger" @click="$emit('reset')">
          Сбросить прогресс
        </button>
      </footer>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
