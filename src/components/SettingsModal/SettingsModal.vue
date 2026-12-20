<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useAudioControls } from '../../composables/useAudioControls'
import { useLocale } from '../../composables/useLocale'

/** scenarios — показать кнопку «Медовые истории»; story — название текущей истории (для сброса). */
defineProps<{ scenarios?: boolean; story: string }>()
defineEmits<{ close: []; reset: []; scenarios: []; achievements: [] }>()

const { musicOn, toggleMusic, soundOn, toggleSound, musicVolume, soundVolume, changeVolume } = useAudioControls()
const { t, locale, choose, locales, names } = useLocale()
const sliders = computed(
  () =>
    [
      {
        kind: 'music',
        title: t('settings.music'),
        icon: 'music',
        on: musicOn,
        level: musicVolume,
        toggle: toggleMusic,
      },
      {
        kind: 'sound',
        title: t('settings.sounds'),
        icon: 'sound',
        on: soundOn,
        level: soundVolume,
        toggle: toggleSound,
      },
    ] as const,
)
const percent = (v: number) => `${Math.round(v * 100)}%`

// Полный экран — где браузер его умеет (на iPhone его нет, строку не показываем).
const canFullscreen = typeof document.documentElement.requestFullscreen === 'function'
const fullscreen = ref(!!document.fullscreenElement)
const onFullscreen = () => (fullscreen.value = !!document.fullscreenElement)
document.addEventListener('fullscreenchange', onFullscreen)
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', onFullscreen))
function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => undefined)
}
/** Сброс — в два шага: сначала кнопка, потом подтверждение прямо в окне. */
const confirming = ref(false)
</script>

<template>
  <div class="settings-modal" @click.self="$emit('close')">
    <section class="settings-modal__window" role="dialog" aria-modal="true" :aria-label="t('settings.title')">
      <header class="settings-modal__head">
        <h2 class="game-panel__title">{{ t('settings.title') }}</h2>
        <button class="game-button game-button--close" :aria-label="t('common.close')" @click="$emit('close')">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>

      <section class="settings-modal__section">
        <h3 class="game-panel__label">{{ t('settings.sound') }}</h3>
        <div v-for="s in sliders" :key="s.kind" class="settings-modal__volume">
          <!-- значок — быстрое выключение -->
          <button
            class="settings-modal__mute"
            :class="{ 'settings-modal__mute--off': !s.on.value }"
            :aria-label="t(s.on.value ? 'settings.disableNamed' : 'settings.enableNamed', { name: s.title })"
            :aria-pressed="s.on.value"
            :title="t(s.on.value ? 'common.disable' : 'common.enable')"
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
          <output class="settings-modal__value">{{ s.on.value ? percent(s.level.value) : t('common.off') }}</output>
        </div>
      </section>

      <section class="settings-modal__section">
        <h3 class="game-panel__label">{{ t('settings.general') }}</h3>
        <div class="settings-modal__line">
          <span>{{ t('settings.language') }}</span>
          <div class="settings-modal__langs" role="group" :aria-label="t('settings.language')">
            <button
              v-for="l in locales"
              :key="l"
              class="game-button game-button--plain"
              :class="{ 'settings-modal__lang--active': l === locale }"
              :aria-pressed="l === locale"
              :lang="l"
              @click="choose(l)"
            >
              {{ names[l] }}
            </button>
          </div>
        </div>
        <div v-if="canFullscreen" class="settings-modal__line">
          <span>{{ t('settings.fullscreen') }}</span>
          <button class="game-button game-button--plain" @click="toggleFullscreen">
            <i class="game-icon game-icon--expand" aria-hidden="true"></i>
            {{ fullscreen ? t('settings.exitFullscreen') : t('common.enable') }}
          </button>
        </div>
      </section>

      <section class="settings-modal__section">
        <h3 class="game-panel__label">{{ t('settings.game') }}</h3>
        <div class="settings-modal__nav">
          <button v-if="scenarios" class="game-button game-button--plain" @click="$emit('scenarios')">
            <i class="game-icon game-icon--jar" aria-hidden="true"></i>
            {{ t('settings.scenarios') }}
          </button>
          <button class="game-button game-button--plain" @click="$emit('achievements')">
            <i class="game-icon game-icon--trophy" aria-hidden="true"></i>
            {{ t('settings.achievements') }}
          </button>
        </div>
        <div v-if="!confirming" class="settings-modal__reset">
          <button class="game-button game-button--plain game-button--danger" @click="confirming = true">
            {{ t('settings.restart') }}
          </button>
        </div>
        <div v-else class="settings-modal__confirm" role="alert">
          <p>{{ t('settings.restartConfirm', { story }) }}</p>
          <div>
            <button class="game-button game-button--plain" @click="confirming = false">{{ t('common.cancel') }}</button>
            <button class="game-button game-button--plain game-button--danger" @click="$emit('reset')">
              {{ t('settings.restartYes') }}
            </button>
          </div>
        </div>
      </section>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
