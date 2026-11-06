<script setup lang="ts">
import { ref } from 'vue'
import type { MissionView } from '../game/missions'
import { ICON } from './icons'

// Карточка активного задания в левом верхнем углу карты: цель, прогресс, подсказка «как», награда.

defineProps<{ mission: MissionView }>()
const emit = defineEmits<{ claim: [] }>()
/** Карточка — точка, откуда вылетают монеты награды. */
const root = ref<HTMLElement>()
defineExpose({ root })
</script>

<template>
  <div ref="root" class="mission parchment" :class="{ glow: mission.done }">
    <div class="m-head"><span class="m-title">{{ mission.mission.title }}</span><span class="m-reward"><img class="px" :src="ICON.coin" alt="" />{{ mission.mission.reward }}</span></div>
    <div class="m-goal">{{ mission.mission.goal }}</div>
    <template v-if="!mission.done">
      <div class="m-bar"><i :style="{ width: (100 * mission.progress) / mission.mission.target + '%' }" /><span>{{ mission.progress }} / {{ mission.mission.target }}</span></div>
      <div class="m-how">{{ mission.mission.how }}</div>
    </template>
    <button v-else class="btn-wood m-claim" @click="emit('claim')">Забрать награду · +{{ mission.mission.reward }}</button>
  </div>
</template>

<style scoped>
.mission { position: absolute; left: 12px; top: 12px; width: 270px; padding: 9px 12px 10px; font-size: 15px; line-height: 1.2; }
.m-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.m-title { font-size: 17px; font-weight: 800; color: var(--leaf); }
.m-reward { display: flex; align-items: center; gap: 3px; color: var(--wood-dark); font-family: var(--font-pixel); font-weight: 400; font-synthesis: none; }
.m-reward img { width: 16px; height: 16px; }
.m-goal { margin-top: 3px; }
.m-bar { position: relative; height: 14px; margin-top: 6px; background: var(--parchment-dark); border: 2px solid var(--wood-dark); border-radius: 4px; overflow: hidden; }
.m-bar i { position: absolute; inset: 0 auto 0 0; background: var(--honey); }
.m-bar span { position: relative; display: block; text-align: center; font-size: 11px; line-height: 10px; }
.m-how { margin-top: 6px; font-size: 13px; opacity: 0.75; }
.m-claim { width: 100%; margin-top: 8px; padding: 6px; font-size: 15px; }
</style>
