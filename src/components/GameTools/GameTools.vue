<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import peony from '../../assets/glade/peony.webp'
import bookIcon from '../../assets/book/book-closed.webp'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

defineProps<{
  glade?: boolean
  gladeNew?: boolean
  /** В книге есть непросмотренная находка. */
  bookNew?: boolean
}>()
defineEmits<{ settings: []; cheats: []; book: []; glade: [] }>()
/** Кнопка читов — только при локальной разработке. */
const dev = import.meta.env.DEV

const { t } = useLocale()
</script>

<template>
  <div class="game-tools">
    <!-- временные эффекты (бонус мёда) — слева от кнопок -->
    <slot />
    <GameButton
      v-if="glade"
      round
      class="game-tools__glade"
      :class="{ 'game-tools__glade--new': gladeNew }"
      :title="t('glade.title')"
      :aria-label="t('glade.title')"
      @click="$emit('glade')"
    >
      <img :src="peony" alt="" />
    </GameButton>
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
