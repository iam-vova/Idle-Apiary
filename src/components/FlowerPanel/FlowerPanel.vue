<script setup lang="ts">
import { needText } from '../../view-models/errors'
import { lookIcon } from '../../services/look-icons'
import { bedKey } from '../../game/model/look-keys'
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import type { FarmView } from '../../view-models/blender-farm'
import type { TutorialHint } from '../../view-models/blender-hint'
import { formatDuration } from '../../view-models/slice-orders'
import { minutes } from '../../view-models/upgrade-offers'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { bedChips, bedUpgradeStats } from '../../view-models/upgrade-offers'
import { fixed } from '../../view-models/melter-view'
import { CONFIG } from '../../game/model/config'
import { useLocale } from '../../composables/useLocale'

const props = defineProps<{
  farm: FarmView
  /** Сколько секунд действует полив. */
  waterDuration: number
  ready: boolean
  hint: TutorialHint
  /** Уход закрыт отметкой цели истории: «Откроется на 25% банки». */
  locked?: string | null
}>()
defineEmits<{ water: []; upgrade: []; close: [] }>()
const { t } = useLocale()

const effect = computed(() =>
  t('hive.flower.waterEffect', {
    collect: String(1 / CONFIG.waterCollectFactor),
    regen: fixed(CONFIG.waterRegenFactor),
  }),
)
const pips = computed(() => ({
  level: props.farm.flowerLevel,
  max: props.farm.flowerLevelMax,
  label: t('hive.flower.care'),
  hint: t('hive.flower.careHint'),
}))
const upgradeText = computed(() => bedUpgradeStats(props.farm).join('\n'))
</script>

<template>
  <div class="flower-panel">
    <PanelHead
      :help="BUILDING_HELP.flower"
      :title="t(`hive.varieties.${farm.flowerVariety}.name`)"
      :sub="t('hive.flower.sub')"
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
          <small>{{ t('hive.flower.slotsOf', { max: String(farm.flowerSlots) }) }}</small>
        </div>
      </div>

      <div v-if="farm.water > 0 && !farm.autoWater" class="game-panel__card game-panel__card--water">
        <h3>{{ t('hive.flower.watered', { effect }) }}</h3>
        <div
          class="game-bar game-bar--water"
          role="progressbar"
          :aria-label="t('hive.flower.waterLabel')"
          :aria-valuenow="Math.ceil(farm.water)"
          :aria-valuemax="waterDuration"
          aria-valuemin="0"
        >
          <span class="game-bar__fill" :style="{ width: `${(farm.water / waterDuration) * 100}%` }"></span>
          <span class="game-bar__text">{{ t('hive.flower.left', { time: formatDuration(farm.water) }) }}</span>
        </div>
      </div>
      <p v-else-if="!farm.autoWater" class="game-panel__text">
        {{ t('hive.flower.waterInfo', { effect, min: minutes(waterDuration) }) }}
      </p>

      <!-- пока полив действует, вместо кнопки — блок с таймером выше; закончился — кнопка снова здесь -->
      <button
        v-if="!farm.autoWater && farm.water <= 0"
        class="game-button game-button--primary game-button--wide"
        :class="{ 'game-button--hint': hint === 'water' }"
        :disabled="!ready"
        @click="$emit('water')"
      >
        {{ farm.waterAll ? t('hive.flower.waterAll') : t('hive.flower.water') }}
        <i class="game-icon game-icon--water" aria-hidden="true"></i>
      </button>

      <template v-if="farm.bedUpgrade !== null">
        <h3 class="game-panel__label">{{ t('hive.upgrades') }}</h3>
        <RowButton
          :title="t('hive.flower.upgrade')"
          :text="locked ?? upgradeText"
          :chips="locked ? undefined : bedChips(farm)"
          :price="farm.bedUpgrade"
          :locked="!!locked"
          :warning="farm.bedUpgradeBlock && !locked ? needText(farm.bedUpgradeBlock) : undefined"
          :hint="hint === 'bed-care' && !locked && !farm.bedUpgradeBlock"
          :disabled="!ready || !!locked || !!farm.bedUpgradeBlock || farm.coins < farm.bedUpgrade"
          @click="$emit('upgrade')"
        >
          <i class="game-icon game-icon--up-bed" aria-hidden="true"></i>
        </RowButton>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
