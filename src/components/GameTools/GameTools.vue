<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import bookIcon from '../../assets/book/book-closed.webp'

defineProps<{
  hideCheats?: boolean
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
    <button
      v-if="dev && !hideCheats"
      class="game-button game-button--round"
      :aria-label="t('hud.gameTools.cheats')"
      :title="t('hud.gameTools.cheats')"
      @click="$emit('cheats')"
    >
      🐞
    </button>
    <button
      class="game-button game-button--round game-tools__book"
      :class="{ 'game-tools__book--new': bookNew }"
      :aria-label="t('misc.book.title')"
      :title="t('misc.book.title')"
      @click="$emit('book')"
    >
      <img :src="bookIcon" alt="" />
    </button>
    <button class="game-button game-button--round" :aria-label="t('hud.gameTools.settings')" @click="$emit('settings')">
      <i class="game-icon game-icon--gear" aria-hidden="true"></i>
    </button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
