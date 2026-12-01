<script setup lang="ts">
import type { TutorialHint } from '../../view-models/blender-hint'

interface Point {
  x: number
  y: number
}
defineProps<{
  /** Готовый мёд над ульями. */
  honey: { id: number; honey: number; point: Point }[]
  /** Лейка над цветником, когда его пора полить. */
  water: Point | null
  /** Восклицательный знак над доской с новыми заказами. */
  alert: Point | null
  /** Стрелка обучения над постройкой. */
  pointer: Point | null
  /** Кнопка «Построить» на выбранном месте. */
  site: { point: Point; name: string; price: number; affordable: boolean } | null
  hint: TutorialHint
}>()
defineEmits<{ harvest: [hiveId: number]; water: []; board: []; build: [] }>()

const at = (point: Point) => ({ left: `${point.x}px`, top: `${point.y}px` })
</script>

<template>
  <div class="map-markers">
    <button
      v-for="bubble in honey"
      :key="bubble.id"
      class="map-markers__bubble"
      :class="{ 'map-markers__bubble--hint': hint === 'harvest' }"
      :style="at(bubble.point)"
      :aria-label="`Собрать мёд: ${bubble.honey}`"
      @click="$emit('harvest', bubble.id)"
    >
      <i class="game-icon game-icon--jar" aria-hidden="true"></i>
      {{ bubble.honey }}
    </button>
    <button
      v-if="water"
      class="map-markers__bubble map-markers__bubble--icon"
      :class="{ 'map-markers__bubble--hint': hint === 'water' }"
      :style="at(water)"
      aria-label="Полить цветник"
      @click="$emit('water')"
    >
      <i class="game-icon game-icon--water" aria-hidden="true"></i>
    </button>
    <button
      v-if="alert"
      class="map-markers__bubble map-markers__bubble--alert"
      :class="{ 'map-markers__bubble--hint': hint === 'alert' }"
      :style="at(alert)"
      aria-label="Доска объявлений: новые заказы"
      @click="$emit('board')"
    >
      !
    </button>
    <i v-if="pointer" class="map-markers__pointer" :style="at(pointer)" aria-hidden="true"></i>
    <button
      v-if="site"
      class="map-markers__site game-button game-button--build"
      :class="{ 'game-button--hint': hint === 'site' }"
      :style="at(site.point)"
      :disabled="!site.affordable"
      :aria-label="`Построить здесь: ${site.name} за ${site.price} монет`"
      @click="$emit('build')"
    >
      <i class="game-icon game-icon--check" aria-hidden="true"></i>
      Построить · {{ site.price }}
    </button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
