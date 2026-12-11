<script setup lang="ts">
import { computed } from 'vue'
import type { JarView } from '../../view-models/jar-view'
import { BUILDING_ICONS } from '../../services/building-icons'

/**
 * Плашка большой банки на экране: сколько налито и какая доля мёда идёт в банку. Нажатие — карточка банки.
 * tip — банку ещё не открывали: плашка мягко пульсирует и подсказывает, что там настраивается доля мёда.
 */
const props = defineProps<{ jar: JarView; tip?: boolean }>()
defineEmits<{ open: [] }>()
const percent = computed(() => Math.floor(props.jar.fill * 100))
</script>

<template>
  <button
    class="jar-card"
    :class="{ 'jar-card--tip': tip }"
    :aria-label="`Большая банка: ${jar.filled} из ${jar.target}, в банку ${jar.share * 100}%`"
    @click="$emit('open')"
  >
    <img :src="BUILDING_ICONS.jar" alt="" />
    <span class="jar-card__text">
      <b>Большая банка</b>
      <small>{{ jar.filled }} / {{ jar.target }} · в банку {{ jar.share * 100 }}%</small>
      <span class="jar-card__bar" aria-hidden="true"><i :style="{ width: `${percent}%` }"></i></span>
      <em v-if="tip" class="jar-card__tip">Нажмите, чтобы выбрать, сколько мёда лить в банку</em>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
