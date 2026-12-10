<script setup lang="ts">
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { missingCoins, perMinute, type FarmView } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { workshopUpgradeStats } from '../../view-models/upgrade-offers'

const props = defineProps<{
  kind: 'extractor' | 'shop'
  farm: FarmView
  ready: boolean
}>()
defineEmits<{ close: []; upgrade: [] }>()

const extractor = computed(() => props.kind === 'extractor')
const level = computed(() => (extractor.value ? props.farm.extractorLevel : props.farm.shopLevel))
const maxLevel = computed(() => (extractor.value ? props.farm.extractorLevelMax : props.farm.shopLevelMax))
const price = computed(() => (extractor.value ? props.farm.extractorUpgrade : props.farm.shopUpgrade))
const currentEffect = computed(() =>
  extractor.value
    ? `Скорость переработки ×${String(props.farm.extractorSpeed).replace('.', ',')}`
    : `Цена продажи мёда ×${String(props.farm.shopPriceMultiplier).replace('.', ',')}`,
)
const nextEffect = computed(() =>
  price.value === null ? '' : workshopUpgradeStats(props.farm, extractor.value ? 'extractor' : 'shop').join('\n'),
)
const pips = computed(() => ({
  level: level.value,
  max: maxLevel.value,
  label: 'Уровень',
  hint: extractor.value ? 'Ускоряет переработку во всех ульях' : 'Повышает доход от продажи всего мёда',
}))
</script>

<template>
  <div class="workshop-panel">
    <PanelHead
      :title="extractor ? 'Медогонка' : 'Лавка'"
      :sub="`Уровень ${level}`"
      :pips="pips"
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS[kind]" alt="" />
    </PanelHead>
    <p class="game-panel__text">{{ currentEffect }} · работает на всю пасеку</p>
    <p class="game-panel__text">
      <template v-if="extractor">Пасека производит ≈ {{ perMinute(farm.farmHoneyPerMin) }} мёда в минуту</template>
      <template v-else>Доход от продажи ≈ {{ Math.round(farm.incomePerMin) }} монет в минуту</template>
    </p>
    <RowButton
      v-if="price !== null"
      :title="extractor ? 'Улучшить медогонку' : 'Улучшить лавку'"
      :text="nextEffect"
      :price="price"
      :warning="missingCoins(farm.coins, price)"
      :disabled="!ready || farm.coins < price"
      @click="$emit('upgrade')"
    >
      <i class="game-icon" :class="extractor ? 'game-icon--jar' : 'game-icon--box'" aria-hidden="true"></i>
    </RowButton>
    <p v-else class="game-panel__text">Максимальный уровень.</p>
    <p v-if="!extractor" class="game-panel__text">Заказы с доски покупатели забирают здесь.</p>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
