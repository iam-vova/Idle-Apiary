<script setup lang="ts">
import { lookIcon } from '../../services/look-icons'
import { extractorKey, shopKey } from '../../game/model/look-keys'
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { perMinute, type FarmView } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { workshopChips, workshopUpgradeStats } from '../../view-models/upgrade-offers'
import { formatNumber } from '../../i18n'
import { useLocale } from '../../composables/useLocale'

const props = defineProps<{
  kind: 'extractor' | 'shop'
  farm: FarmView
  ready: boolean
  /** Уровень закрыт отметкой цели истории: «Откроется на 25% банки». */
  locked?: string | null
}>()
defineEmits<{ close: []; upgrade: []; manual: [on: boolean] }>()

const { t } = useLocale()

const extractor = computed(() => props.kind === 'extractor')
const level = computed(() => (extractor.value ? props.farm.extractorLevel : props.farm.shopLevel))
const maxLevel = computed(() => (extractor.value ? props.farm.extractorLevelMax : props.farm.shopLevelMax))
const price = computed(() => (extractor.value ? props.farm.extractorUpgrade : props.farm.shopUpgrade))
const nextEffect = computed(() =>
  price.value === null ? '' : workshopUpgradeStats(props.farm, extractor.value ? 'extractor' : 'shop').join('\n'),
)
const pips = computed(() => ({
  level: level.value,
  max: maxLevel.value,
  label: t('buildings.workshop.level'),
  hint: extractor.value ? t('buildings.workshop.extractorHint') : t('buildings.workshop.shopHint'),
}))
</script>

<template>
  <div class="workshop-panel">
    <PanelHead
      :title="extractor ? t('buildings.workshop.extractorTitle') : t('buildings.workshop.shopTitle')"
      :help="extractor ? BUILDING_HELP.extractor : BUILDING_HELP.shop"
      :sub="extractor ? t('buildings.workshop.extractorSub') : t('buildings.workshop.shopSub')"
      :pips="pips"
      @close="$emit('close')"
    >
      <img
        :src="lookIcon(kind, extractor ? extractorKey({ level }) : shopKey({ level })) ?? BUILDING_ICONS[kind]"
        alt=""
      />
    </PanelHead>
    <div class="game-panel__scroll">
      <!-- что делает постройка — в «?»; здесь только цифры -->
      <div class="game-panel__chips">
        <div>
          <i
            class="game-icon"
            :class="extractor ? 'game-icon--stat-extractor' : 'game-icon--stat-price'"
            aria-hidden="true"
          ></i>
          <b>×{{ formatNumber(extractor ? farm.extractorSpeed : farm.shopPriceMultiplier) }}</b>
          <small>{{ extractor ? t('buildings.workshop.extractorStat') : t('buildings.workshop.shopStat') }}</small>
        </div>
        <div>
          <i
            class="game-icon"
            :class="extractor ? 'game-icon--stat-honey' : 'game-icon--stat-income'"
            aria-hidden="true"
          ></i>
          <b>{{ extractor ? perMinute(farm.farmHoneyPerMin) : formatNumber(Math.round(farm.incomePerMin)) }}</b>
          <small>{{ extractor ? t('buildings.workshop.honeyPerMin') : t('buildings.workshop.incomePerMin') }}</small>
        </div>
      </div>
      <template v-if="!extractor">
        <h3 class="game-panel__label">{{ t('buildings.workshop.saleMode') }}</h3>
        <div class="workshop-panel__mode" role="radiogroup" :aria-label="t('buildings.workshop.saleMode')">
          <button
            class="workshop-panel__option"
            :class="{ 'workshop-panel__option--on': !farm.shopManual }"
            role="radio"
            :aria-checked="!farm.shopManual"
            @click="$emit('manual', false)"
          >
            {{ t('buildings.workshop.auto') }}
          </button>
          <button
            class="workshop-panel__option"
            :class="{ 'workshop-panel__option--on': farm.shopManual }"
            role="radio"
            :aria-checked="farm.shopManual"
            @click="$emit('manual', true)"
          >
            {{ t('buildings.workshop.manual') }}
          </button>
        </div>
        <p class="workshop-panel__mode-text">
          {{ farm.shopManual ? t('buildings.workshop.manualText') : t('buildings.workshop.autoText') }}
        </p>
      </template>
      <h3 v-if="price !== null" class="game-panel__label">{{ t('buildings.workshop.upgrades') }}</h3>
      <RowButton
        v-if="price !== null"
        :title="extractor ? t('hud.upgrades.rows.extractor') : t('hud.upgrades.rows.shop')"
        :text="locked ?? nextEffect"
        :chips="locked ? undefined : workshopChips(farm, extractor ? 'extractor' : 'shop')"
        :price="price"
        :locked="!!locked"
        :disabled="!ready || !!locked || farm.coins < price"
        @click="$emit('upgrade')"
      >
        <i class="game-icon" :class="extractor ? 'game-icon--crank' : 'game-icon--up-price'" aria-hidden="true"></i>
      </RowButton>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
