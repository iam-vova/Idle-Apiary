<script setup lang="ts">
import { ref } from 'vue'
import { ICON } from '../../assets/icons'
import type { MissionView } from '../../game/systems/missions'

// Карточка активного задания в левом верхнем углу карты: цель, прогресс, подсказка «как», награда.

defineProps<{ mission: MissionView }>()
const emit = defineEmits<{ claim: [] }>()
/** Карточка — точка, откуда вылетают монеты награды. */
const root = ref<HTMLElement>()
defineExpose({ root })
</script>

<template>
  <div ref="root" class="mission-card parchment" :class="{ 'mission-card--done': mission.done }">
    <div class="mission-card__head">
      <span class="mission-card__title">{{ mission.mission.title }}</span>
      <span class="mission-card__reward"><img class="mission-card__coin pixel-img" :src="ICON.coin" alt="" />{{ mission.mission.reward }}</span>
    </div>
    <div class="mission-card__goal">{{ mission.mission.goal }}</div>
    <template v-if="!mission.done">
      <div class="mission-card__bar">
        <i class="mission-card__bar-fill" :style="{ width: (100 * mission.progress) / mission.mission.target + '%' }" />
        <span class="mission-card__bar-text">{{ mission.progress }} / {{ mission.mission.target }}</span>
      </div>
      <div class="mission-card__how">{{ mission.mission.how }}</div>
    </template>
    <button v-else class="mission-card__claim wood-button" @click="emit('claim')">Забрать награду · +{{ mission.mission.reward }}</button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
