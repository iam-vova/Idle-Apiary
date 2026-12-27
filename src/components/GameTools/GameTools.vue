<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import bookIcon from '../../assets/book/book-closed.webp'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

defineProps<{
  /** В «Книге пасеки» есть непросмотренная находка: на кнопке точка. */
  bookNew?: boolean
}>()
defineEmits<{ settings: []; cheats: []; book: [] }>()
/** Кнопка читов — только при локальной разработке. */
const dev = import.meta.env.DEV

const { t } = useLocale()
</script>

<template>
  <div class="game-tools">
    <!-- временные эффекты (бонус мёда) — слева от кнопок -->
    <slot />
    <GameButton
      round
      v-if="dev"
      :aria-label="t('hud.gameTools.cheats')"
      :title="t('hud.gameTools.cheats')"
      @click="$emit('cheats')"
    >
      🐞
    </GameButton>
    <GameButton
      round
      class="game-tools__book"
      :class="{ 'game-tools__book--new': bookNew }"
      :aria-label="t('misc.book.title')"
      :title="t('misc.book.title')"
      @click="$emit('book')"
    >
      <img :src="bookIcon" alt="" />
    </GameButton>
    <GameButton round :aria-label="t('hud.gameTools.settings')" @click="$emit('settings')">
      <GameIcon name="gear" />
    </GameButton>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
