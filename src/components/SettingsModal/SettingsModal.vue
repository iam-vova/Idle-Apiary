<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useAudioControls } from '../../composables/useAudioControls'

/** scenarios — показать кнопку «Медовые истории» (выбор режима игры). */
defineProps<{ scenarios?: boolean }>()
defineEmits<{ close: []; reset: []; scenarios: []; achievements: [] }>()

const { musicOn, toggleMusic, soundOn, toggleSound, musicVolume, soundVolume, changeVolume } = useAudioControls()
const sliders = [
  { kind: 'music', title: 'Музыка', icon: 'music', on: musicOn, level: musicVolume, toggle: toggleMusic },
  { kind: 'sound', title: 'Звуки', icon: 'sound', on: soundOn, level: soundVolume, toggle: toggleSound },
] as const
const percent = (v: number) => `${Math.round(v * 100)}%`

/** Языки: пока игра только на русском, остальные появятся с переводом. */
const LANGUAGES = [
  { id: 'ru', name: 'Русский', ready: true },
  { id: 'en', name: 'English', ready: false },
]

// Полный экран — где браузер его умеет (на iPhone его нет, кнопку не показываем).
const canFullscreen = typeof document.documentElement.requestFullscreen === 'function'
const fullscreen = ref(!!document.fullscreenElement)
const onFullscreen = () => (fullscreen.value = !!document.fullscreenElement)
document.addEventListener('fullscreenchange', onFullscreen)
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', onFullscreen))
function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => undefined)
}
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

      <section class="settings-modal__section">
        <h3 class="game-panel__label">Звук</h3>
        <div v-for="s in sliders" :key="s.kind" class="settings-modal__volume">
          <button
            class="settings-modal__mute"
            :class="{ 'settings-modal__mute--off': !s.on.value }"
            :aria-label="s.on.value ? `Выключить: ${s.title}` : `Включить: ${s.title}`"
            :aria-pressed="s.on.value"
            @click="s.toggle"
          >
            <i class="game-icon" :class="`game-icon--${s.icon}`" aria-hidden="true"></i>
          </button>
          <label class="settings-modal__slider">
            <span>{{ s.title }}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              :value="s.on.value ? s.level.value : 0"
              :style="{ '--fill': percent(s.on.value ? s.level.value : 0) }"
              @input="changeVolume(s.kind, Number(($event.target as HTMLInputElement).value))"
            />
          </label>
          <output class="settings-modal__value">{{ s.on.value ? percent(s.level.value) : 'выкл' }}</output>
        </div>
      </section>

      <section class="settings-modal__section">
        <h3 class="game-panel__label">Язык</h3>
        <div class="settings-modal__row" role="radiogroup" aria-label="Язык">
          <button
            v-for="l in LANGUAGES"
            :key="l.id"
            class="game-button game-button--plain"
            role="radio"
            :aria-checked="l.id === 'ru'"
            :aria-pressed="l.id === 'ru'"
            :disabled="!l.ready"
          >
            {{ l.name }}
            <small v-if="!l.ready">скоро</small>
          </button>
        </div>
      </section>

      <section v-if="canFullscreen" class="settings-modal__section">
        <h3 class="game-panel__label">Экран</h3>
        <div class="settings-modal__row">
          <button class="game-button game-button--plain" :aria-pressed="fullscreen" @click="toggleFullscreen">
            <i class="game-icon game-icon--expand" aria-hidden="true"></i>
            Полный экран
          </button>
        </div>
      </section>

      <section class="settings-modal__section">
        <h3 class="game-panel__label">Игра</h3>
        <div class="settings-modal__row">
          <button v-if="scenarios" class="game-button game-button--plain" @click="$emit('scenarios')">
            Медовые истории
          </button>
          <button class="game-button game-button--plain" @click="$emit('achievements')">
            <i class="game-icon game-icon--trophy" aria-hidden="true"></i>
            Достижения
          </button>
        </div>
      </section>

      <footer class="settings-modal__foot">
        <button class="game-button game-button--plain game-button--danger" @click="$emit('reset')">
          Сбросить прогресс
        </button>
      </footer>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
