<script setup lang="ts">
import { computed } from 'vue'
import type { TutorialHint } from '../../view-models/blender-hint'
import { useLocale } from '../../composables/useLocale'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

interface Point {
  x: number
  y: number
}
const props = defineProps<{
  /** Готовый мёд над ульями. */
  honey: { id: number; honey: number; point: Point }[]
  /** Лейки над цветниками, которые пора полить. */
  water: { id: number; point: Point }[]
  /** Одна лейка польёт все сухие цветники (колодец со второй ступени). */
  waterAll?: boolean
  /** Восклицательный знак над доской с новыми заказами. */
  alert: Point | null
  /** Стрелка обучения над постройкой. */
  pointer: Point | null
  /** Кнопка «Построить» на выбранном месте. */
  site: { point: Point; name: string; price: number; affordable: boolean } | null
  hint: TutorialHint
}>()
defineEmits<{ harvest: [hiveId: number]; water: [bedId: number]; board: []; build: [] }>()
const { t } = useLocale()

const at = (point: Point) => ({ left: `${point.x}px`, top: `${point.y}px` })
/**
 * Кнопка «Построить» — на 190 px выше места, но не выше нижнего края верхней строки (монеты, глава): на низком
 * экране (телефон в альбомной ориентации) иначе её закрывала кнопка главы и касание открывало путь по главам.
 */
const SITE_LIFT = 190,
  HUD_BOTTOM = 68
const siteAt = (point: Point) => ({ left: `${point.x}px`, top: `max(${point.y - SITE_LIFT}px, ${HUD_BOTTOM}px)` })
// Лейка рядом с мёдом соседнего улья сдвигается вбок, чтобы пузырьки не наползали и полив не попадал по мёду.
const waterAt = (point: Point) => {
  const near = props.honey.find((b) => Math.abs(b.point.x - point.x) < 110 && Math.abs(b.point.y - point.y) < 56)
  if (!near) return at(point)
  const side = point.x >= near.point.x ? 1 : -1
  return at({ x: near.point.x + side * 110, y: point.y })
}
// Над постройкой уже висит значок — стрелка встаёт выше него, а не поверх.
const pointerHigh = computed(() => {
  const p = props.pointer
  if (!p) return false
  const taken = [...props.honey.map((b) => b.point), ...props.water.map((w) => w.point), props.alert]
  return taken.some((q) => q && Math.hypot(q.x - p.x, q.y - p.y) < 30)
})
</script>

<template>
  <div class="map-markers">
    <button
      v-for="bubble in honey"
      :key="bubble.id"
      class="map-markers__bubble"
      :class="{ 'map-markers__bubble--hint': hint === 'harvest' }"
      :style="at(bubble.point)"
      :aria-label="t('hud.mapMarkers.harvest', { honey: String(bubble.honey) })"
      @click="$emit('harvest', bubble.id)"
    >
      <GameIcon name="jar" />
      {{ bubble.honey }}
    </button>
    <button
      v-for="bed in water"
      :key="bed.id"
      class="map-markers__bubble map-markers__bubble--icon"
      :class="{ 'map-markers__bubble--hint': hint === 'water' }"
      :style="waterAt(bed.point)"
      :aria-label="waterAll ? t('hud.mapMarkers.waterAll') : t('hud.mapMarkers.water')"
      @click="$emit('water', bed.id)"
    >
      <GameIcon name="water" />
    </button>
    <button
      v-if="alert"
      class="map-markers__bubble map-markers__bubble--alert"
      :class="{ 'map-markers__bubble--hint': hint === 'alert' }"
      :style="at(alert)"
      :aria-label="t('hud.mapMarkers.board')"
      @click="$emit('board')"
    >
      <GameIcon name="alert" />
    </button>
    <i
      v-if="pointer"
      class="map-markers__pointer"
      :class="{ 'map-markers__pointer--high': pointerHigh }"
      :style="at(pointer)"
      aria-hidden="true"
    ></i>
    <GameButton
      build
      :hint="hint === 'site'"
      v-if="site"
      class="map-markers__site"
      :style="siteAt(site.point)"
      :disabled="!site.affordable"
      :aria-label="t('hud.mapMarkers.buildAria', { name: site.name, price: String(site.price) })"
      @click="$emit('build')"
    >
      <GameIcon name="check" />
      {{ t('hud.mapMarkers.build', { price: String(site.price) }) }}
    </GameButton>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
