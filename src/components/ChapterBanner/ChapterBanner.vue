<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'

/** Глава пройдена: лента с номером и названием главы вверху по центру, на пару секунд. Нажатий не перехватывает. */
defineProps<{ chapter: number; name: string }>()
const { t } = useLocale()
</script>

<template>
  <div class="chapter-banner" role="status" aria-live="polite">
    <i class="game-icon game-icon--star chapter-banner__star" aria-hidden="true"></i>
    <span class="chapter-banner__text">
      <small>{{ t('hud.chapterDone', { chapter: String(chapter) }) }}</small>
      <b>{{ name }}</b>
    </span>
    <i class="game-icon game-icon--star chapter-banner__star" aria-hidden="true"></i>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
