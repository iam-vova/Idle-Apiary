<script setup lang="ts">
import { computed } from 'vue'
import hiveIcon from '../../assets/blender/buildings/hive-pilot.png'
import { missingCoins, type FarmView } from '../../view-models/blender-farm'
import type { TutorialHint } from '../../view-models/blender-hint'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

const props = withDefaults(
  defineProps<{
    farm: FarmView
    bedBuilt: boolean
    ready: boolean
    hint: TutorialHint
    closable?: boolean
  }>(),
  { closable: true },
)
defineEmits<{ harvest: []; bee: []; upgrade: []; flower: []; close: [] }>()

const pips = computed(() => ({
  level: props.farm.level,
  max: props.farm.levelMax,
  label: 'Уровень',
  hint: 'Новый уровень добавляет места для пчёл и ускоряет переработку',
}))
const full = computed(() => props.farm.crew >= props.farm.crewMax)
const nectarText = computed(() => {
  const text = `Нектар ${props.farm.nectar}/${props.farm.nectarMax}`
  return props.farm.reserved ? `${text} · ещё ${props.farm.reserved} в пути` : text
})
const upgradeText = computed(() =>
  props.farm.nextCrewMax
    ? `Пчёл до ${props.farm.nextCrewMax}, мёда до ${props.farm.nextHoneyMax}`
    : 'Улей полностью улучшен',
)
</script>

<template>
  <div class="hive-panel">
    <PanelHead
      :title="`Улей ${farm.hiveNumber}`"
      :sub="`Уровень ${farm.level} · ${farm.honeyName}`"
      :pips="pips"
      :closable="closable"
      @close="$emit('close')"
    >
      <img :src="hiveIcon" alt="" />
    </PanelHead>

    <div class="game-panel__chips">
      <div>
        <i class="game-icon game-icon--bee" aria-hidden="true"></i>
        <b>{{ farm.crew }}</b>
        <small>/ {{ farm.crewMax }} пчёл</small>
      </div>
      <div v-if="!farm.shopOwned">
        <i class="game-icon game-icon--jar" aria-hidden="true"></i>
        <b>{{ farm.honey }}</b>
        <small>/ {{ farm.honeyMax }} мёда</small>
      </div>
    </div>
    <p v-if="farm.shopOwned" class="game-panel__text">Мёд сразу уходит в заказ или продаётся лавкой</p>

    <div class="game-panel__meter">
      <i class="game-icon game-icon--drop" aria-hidden="true"></i>
      <div
        class="game-bar game-bar--nectar"
        role="progressbar"
        aria-label="Нектар"
        :aria-valuenow="farm.nectar"
        :aria-valuemax="farm.nectarMax"
        aria-valuemin="0"
      >
        <span class="game-bar__fill" :style="{ width: `${(farm.nectar / farm.nectarMax) * 100}%` }"></span>
        <span class="game-bar__text">{{ nectarText }}</span>
      </div>
    </div>
    <div class="game-panel__meter">
      <i class="game-icon game-icon--jar" aria-hidden="true"></i>
      <div
        class="game-bar game-bar--honey"
        role="progressbar"
        aria-label="Переработка нектара"
        :aria-valuenow="Math.round((farm.processing ?? 0) * 100)"
        aria-valuemax="100"
        aria-valuemin="0"
      >
        <span class="game-bar__fill" :style="{ width: `${(farm.processing ?? 0) * 100}%` }"></span>
        <span class="game-bar__text">{{ farm.processing === null ? 'Ждём нектар' : 'Переработка в мёд' }}</span>
      </div>
    </div>

    <button
      v-if="!farm.shopOwned"
      class="game-button game-button--primary game-button--wide"
      :class="{ 'game-button--hint': hint === 'harvest' }"
      :disabled="!ready || farm.honey === 0"
      @click="$emit('harvest')"
    >
      {{ farm.honeyReserved ? 'Собрать мёд' : 'Продать мёд' }}
      <span v-if="farm.honeyValue > 0">
        +{{ farm.honeyValue }}
        <i class="game-icon game-icon--coin" aria-hidden="true"></i>
      </span>
    </button>
    <p v-if="farm.honeyReserved" class="game-panel__text">В заказ уйдёт: {{ farm.honeyReserved }}</p>

    <p v-if="farm.shortAdvice" class="hive-panel__advice" :title="farm.advice">
      {{ farm.shortAdvice }}
      <button v-if="farm.bedLimited" class="hive-panel__link" @click="$emit('flower')">
        {{ bedBuilt ? 'К цветнику' : 'Построить' }} →
      </button>
    </p>

    <h3 class="game-panel__label">Улучшения</h3>
    <RowButton
      title="Добавить пчелу"
      :text="full ? 'Улей полон' : `Сборщиц: ${farm.crew} → ${farm.crew + 1}`"
      :price="farm.beePrice"
      :show-price="!full"
      :warning="full ? '' : missingCoins(farm.coins, farm.beePrice)"
      :hint="hint === 'bee'"
      :disabled="!ready || full || farm.coins < farm.beePrice"
      @click="$emit('bee')"
    >
      <i class="game-icon game-icon--bee" aria-hidden="true"></i>
    </RowButton>
    <RowButton
      :title="farm.hiveUpgrade === null ? 'Уровень улья' : `Уровень ${farm.level + 1}`"
      :text="upgradeText"
      :price="farm.hiveUpgrade"
      :warning="missingCoins(farm.coins, farm.hiveUpgrade)"
      :hint="hint === 'upgrade'"
      :disabled="!ready || farm.hiveUpgrade === null || farm.coins < farm.hiveUpgrade"
      @click="$emit('upgrade')"
    >
      <i class="game-icon game-icon--box" aria-hidden="true"></i>
    </RowButton>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
