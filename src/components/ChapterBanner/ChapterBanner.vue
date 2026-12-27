<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

/** Глава пройдена: лента с номером и названием главы вверху по центру, на пару секунд. Нажатий не перехватывает. */
defineProps<{ chapter: number; name: string }>()
const { t } = useLocale()
</script>

<template>
  <div class="chapter-banner" role="status" aria-live="polite">
    <GameIcon name="star" class="chapter-banner__star" />
    <span class="chapter-banner__text">
      <small>{{ t('hud.chapterDone', { chapter: String(chapter) }) }}</small>
      <b>{{ name }}</b>
    </span>
    <GameIcon name="star" class="chapter-banner__star" />
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
