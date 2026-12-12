<script setup lang="ts">
import { computed } from 'vue'
import type { JarView } from '../../view-models/jar-view'
import { BUILDING_ICONS } from '../../services/building-icons'

/**
 * Плашка цели на экране: сколько мёда в банке (и доля в банку) или воска в статуе. Нажатие — карточка цели.
 * tip — банку ещё не открывали: плашка мягко пульсирует и подсказывает, что там настраивается доля мёда.
 * unlocked — банка только что прошла отметку: что открылось (несколько секунд).
 */
const props = defineProps<{ jar: JarView; tip?: boolean; unlocked?: string }>()
/** Статуя вместо банки: воск, а не доля мёда. */
const title = computed(() => (props.jar.statue ? 'Восковая статуя' : 'Большая банка'))
const detail = computed(() => (props.jar.statue ? 'воска' : `· в банку ${props.jar.share * 100}%`))
defineEmits<{ open: [] }>()
const percent = computed(() => Math.floor(props.jar.fill * 100))
</script>

<template>
  <button
    class="jar-card"
    :class="{ 'jar-card--tip': tip, 'jar-card--unlocked': unlocked }"
    :aria-label="`${title}: ${jar.filled} из ${jar.target} ${detail}`"
    @click="$emit('open')"
  >
    <img :src="jar.statue ? BUILDING_ICONS.statue : BUILDING_ICONS.jar" alt="" />
    <span class="jar-card__text">
      <b>{{ title }}</b>
      <small>{{ jar.filled }} / {{ jar.target }} {{ detail }}</small>
      <span class="jar-card__bar" aria-hidden="true"><i :style="{ width: `${percent}%` }"></i></span>
      <em v-if="unlocked" class="jar-card__unlocked">Открыто: {{ unlocked }}</em>
      <em v-else-if="tip" class="jar-card__tip">Нажмите, чтобы выбрать, сколько мёда лить в банку</em>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
