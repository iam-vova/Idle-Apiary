<script setup lang="ts">
import { useAudioControls } from '../../composables/useAudioControls'
import { useLocale } from '../../composables/useLocale'

defineProps<{
  hideCheats?: boolean
}>()
defineEmits<{ settings: []; cheats: [] }>()
/** Кнопка читов — только при локальной разработке. */
const dev = import.meta.env.DEV

const { musicOn, toggleMusic, soundOn, toggleSound } = useAudioControls()
const { t } = useLocale()
</script>

<template>
  <div class="game-tools">
    <button
      class="game-button game-button--round game-tools__audio"
      :class="{ 'game-button--off': !musicOn }"
      :aria-label="musicOn ? t('hud.gameTools.musicOff') : t('hud.gameTools.musicOn')"
      :aria-pressed="musicOn"
      @click="toggleMusic"
    >
      <i class="game-icon game-icon--music" aria-hidden="true"></i>
    </button>
    <button
      class="game-button game-button--round game-tools__audio"
      :class="{ 'game-button--off': !soundOn }"
      :aria-label="soundOn ? t('hud.gameTools.soundOff') : t('hud.gameTools.soundOn')"
      :aria-pressed="soundOn"
      @click="toggleSound"
    >
      <i class="game-icon game-icon--sound" aria-hidden="true"></i>
    </button>
    <button
      v-if="dev && !hideCheats"
      class="game-button game-button--round"
      :aria-label="t('hud.gameTools.cheats')"
      :title="t('hud.gameTools.cheats')"
      @click="$emit('cheats')"
    >
      🐞
    </button>
    <button class="game-button game-button--round" :aria-label="t('hud.gameTools.settings')" @click="$emit('settings')">
      <i class="game-icon game-icon--gear" aria-hidden="true"></i>
    </button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
