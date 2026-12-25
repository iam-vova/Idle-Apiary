<script setup lang="ts">
import dropUrl from '../../assets/herbarium/water.webp'
import { useLocale } from '../../composables/useLocale'

/**
 * Сверкающая капля на политой грядке: по ней находят пчелу-росинку. Маленькая и тихая — её нужно заметить.
 * Гаснет сама, штрафа за пропуск нет.
 */
defineProps<{ point: { x: number; y: number } }>()
defineEmits<{ collect: [] }>()
const { t } = useLocale()
</script>

<template>
  <button
    class="dew-drop"
    :style="{ left: `${point.x}px`, top: `${point.y}px` }"
    :aria-label="t('misc.book.dewDrop')"
    :title="t('misc.book.dewDrop')"
    @click="$emit('collect')"
  >
    <img class="dew-drop__image" :src="dropUrl" alt="" draggable="false" />
    <span v-for="i in 3" :key="i" :class="['dew-drop__spark', `dew-drop__spark--${i}`]" aria-hidden="true"></span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
