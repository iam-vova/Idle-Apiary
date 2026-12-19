<script setup lang="ts">
import { lookIcon } from '../../services/look-icons'
import { bedKey } from '../../game/model/look-keys'
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { WATER_EFFECT, type FarmView } from '../../view-models/blender-farm'
import type { TutorialHint } from '../../view-models/blender-hint'
import { formatDuration } from '../../view-models/slice-orders'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { bedUpgradeStats } from '../../view-models/upgrade-offers'

const props = defineProps<{
  farm: FarmView
  /** Сколько секунд действует полив. */
  waterDuration: number
  ready: boolean
  hint: TutorialHint
}>()
defineEmits<{ water: []; upgrade: []; close: [] }>()

const effect = WATER_EFFECT.toLowerCase()
const pips = computed(() => ({
  level: props.farm.flowerLevel,
  max: props.farm.flowerLevelMax,
  label: 'Уход',
  hint: 'Улучшение даёт больше нектара и мест для сбора',
}))
const upgradeText = computed(() => bedUpgradeStats(props.farm).join('\n'))
</script>

<template>
  <div class="flower-panel">
    <PanelHead
      :help="BUILDING_HELP.flower"
      :title="farm.varietyName"
      sub="Цветник"
      :pips="pips"
      @close="$emit('close')"
    >
      <img
        :src="
          lookIcon('bed', bedKey({ variety: farm.flowerVariety, level: farm.flowerLevel })) ??
          BUILDING_ICONS[farm.flowerVariety]
        "
        alt=""
      />
    </PanelHead>
    <div class="game-panel__scroll">
      <div class="game-panel__chips">
        <div>
          <i class="game-icon game-icon--drop" aria-hidden="true"></i>
          <b>{{ Math.floor(farm.flowerNectar) }}</b>
          <small>/ {{ farm.flowerMax }}</small>
        </div>
        <div>
          <i class="game-icon game-icon--bee" aria-hidden="true"></i>
          <b>{{ farm.occupied }}</b>
          <small>/ {{ farm.flowerSlots }} мест</small>
        </div>
      </div>

      <p class="game-panel__text">
        Восстанавливает {{ farm.flowerPerMin }} нектара в минуту{{ farm.water > 0 ? ' с поливом' : '' }}
      </p>

      <div v-if="farm.water > 0 && !farm.autoWater" class="game-panel__card game-panel__card--water">
        <h3>Полито: {{ effect }}</h3>
        <div
          class="game-bar game-bar--water"
          role="progressbar"
          aria-label="Действие полива"
          :aria-valuenow="Math.ceil(farm.water)"
          :aria-valuemax="waterDuration"
          aria-valuemin="0"
        >
          <span class="game-bar__fill" :style="{ width: `${(farm.water / waterDuration) * 100}%` }"></span>
          <span class="game-bar__text">Осталось {{ formatDuration(farm.water) }}</span>
        </div>
      </div>
      <p v-else-if="farm.autoWater" class="game-panel__text">Автополив включён · {{ effect }}</p>
      <p v-else class="game-panel__text">Полив: {{ effect }} на {{ waterDuration }} с.</p>

      <button
        v-if="!farm.autoWater"
        class="game-button game-button--primary game-button--wide"
        :class="{ 'game-button--hint': hint === 'water' }"
        :disabled="!ready || farm.water > 0"
        @click="$emit('water')"
      >
        {{ farm.water > 0 ? 'Полито' : farm.waterAll ? 'Полить всё' : 'Полить цветник' }}
        <i v-if="farm.water <= 0" class="game-icon game-icon--water" aria-hidden="true"></i>
      </button>

      <template v-if="farm.bedUpgrade !== null">
        <h3 class="game-panel__label">Улучшения</h3>
        <RowButton
          title="Улучшить цветник"
          :text="upgradeText"
          :price="farm.bedUpgrade"
          :hint="hint === 'bed-care'"
          :disabled="!ready || farm.coins < farm.bedUpgrade"
          @click="$emit('upgrade')"
        >
          <i class="game-icon game-icon--flower" aria-hidden="true"></i>
        </RowButton>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
