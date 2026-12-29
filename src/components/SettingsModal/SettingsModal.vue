<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAudioControls } from '../../composables/useAudioControls'
import { useLocale } from '../../composables/useLocale'
import { formatNumber } from '../../i18n'
import { useFocusTrap } from '../../composables/useFocusTrap'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

/** story — название текущей истории (для сброса). */
defineProps<{ story: string }>()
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
const percent = (v: number) => formatNumber(v, { style: 'percent', maximumFractionDigits: 0 })

// Своей кнопки полного экрана нет: порталы (CrazyGames) дают его сами и запрещают кнопку в игре.
/** Сброс — в два шага: сначала кнопка, потом подтверждение прямо в окне. */
const confirming = ref(false)
const windowEl = ref<HTMLElement>()
useFocusTrap(windowEl)
</script>

<template>
  <div class="settings-modal" @click.self="$emit('close')">
    <section
      ref="windowEl"
      class="settings-modal__window"
      role="dialog"
      aria-modal="true"
      :aria-label="t('settings.title')"
    >
      <header class="settings-modal__head">
        <h2 class="game-panel__title">{{ t('settings.title') }}</h2>
        <GameButton close :aria-label="t('common.close')" @click="$emit('close')">
          <GameIcon name="close" />
        </GameButton>
      </header>

      <section class="settings-modal__section settings-modal__section--sound">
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
            <GameIcon :name="s.icon" />
          </button>
          <label class="settings-modal__slider">
            <span>{{ s.title }}</span>
            <!-- --fill: число для CSS, а не локализованный процент («100 %» ломает градиент) -->
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              :value="s.on.value ? s.level.value : 0"
              :style="{ '--fill': `${(s.on.value ? s.level.value : 0) * 100}%` }"
              @input="changeVolume(s.kind, Number(($event.target as HTMLInputElement).value))"
            />
          </label>
          <output class="settings-modal__value">{{ s.on.value ? percent(s.level.value) : t('common.off') }}</output>
        </div>
      </section>

      <section class="settings-modal__section settings-modal__section--general">
        <h3 class="game-panel__label">{{ t('settings.general') }}</h3>
        <div class="settings-modal__line settings-modal__line--langs">
          <span>{{ t('settings.language') }}</span>
          <div class="settings-modal__langs" role="group" :aria-label="t('settings.language')">
            <GameButton
              plain
              v-for="l in locales"
              :key="l"
              :class="{ 'settings-modal__lang--active': l === locale }"
              :aria-pressed="l === locale"
              :lang="l"
              @click="choose(l)"
            >
              {{ names[l] }}
            </GameButton>
          </div>
        </div>
      </section>

      <section class="settings-modal__section settings-modal__section--game">
        <h3 class="game-panel__label">{{ t('settings.game') }}</h3>
        <div class="settings-modal__nav">
          <GameButton plain @click="$emit('scenarios')">
            <GameIcon name="jar" />
            {{ t('settings.scenarios') }}
          </GameButton>
          <GameButton plain @click="$emit('achievements')">
            <GameIcon name="trophy" />
            {{ t('settings.achievements') }}
          </GameButton>
        </div>
        <div v-if="!confirming" class="settings-modal__reset">
          <GameButton plain danger @click="confirming = true">
            {{ t('settings.restart') }}
          </GameButton>
        </div>
        <div v-else class="settings-modal__confirm" role="alert">
          <p>{{ t('settings.restartConfirm', { story }) }}</p>
          <div>
            <GameButton plain @click="confirming = false">{{ t('common.cancel') }}</GameButton>
            <GameButton plain danger @click="$emit('reset')">
              {{ t('settings.restartYes') }}
            </GameButton>
          </div>
        </div>
      </section>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
