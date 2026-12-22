<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'

defineProps<{
  hideCheats?: boolean
}>()
defineEmits<{ settings: []; cheats: [] }>()
/** Кнопка читов — только при локальной разработке. */
const dev = import.meta.env.DEV

const { t } = useLocale()
</script>

<template>
  <div class="game-tools">
    <!-- временные эффекты (бонус мёда) — слева от кнопок -->
    <slot />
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
