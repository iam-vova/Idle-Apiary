<script setup lang="ts">
import { lookIcon } from '../../services/look-icons'
import { extractorKey, shopKey } from '../../game/model/look-keys'
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { perMinute, type FarmView } from '../../view-models/blender-farm'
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
      :help="extractor ? BUILDING_HELP.extractor : BUILDING_HELP.shop"
      :sub="`Уровень ${level}`"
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
      <div class="workshop-panel__stats">
        <p class="workshop-panel__stat">
          <small>{{ extractor ? 'Переработка' : 'Цена мёда' }}</small>
          <b>×{{ String(extractor ? farm.extractorSpeed : farm.shopPriceMultiplier).replace('.', ',') }}</b>
        </p>
        <p class="workshop-panel__stat">
          <small>{{ extractor ? 'Мёда в минуту' : 'Доход в минуту' }}</small>
          <b>
            <template v-if="extractor">≈ {{ perMinute(farm.farmHoneyPerMin) }}</template>
            <template v-else>
              ≈ {{ Math.round(farm.incomePerMin) }}
              <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            </template>
          </b>
        </p>
      </div>
      <h3 v-if="price !== null" class="game-panel__label">Улучшения</h3>
      <RowButton
        v-if="price !== null"
        :title="extractor ? 'Улучшить медогонку' : 'Улучшить лавку'"
        :text="nextEffect"
        :price="price"
        :disabled="!ready || farm.coins < price"
        @click="$emit('upgrade')"
      >
        <i class="game-icon" :class="extractor ? 'game-icon--jar' : 'game-icon--box'" aria-hidden="true"></i>
      </RowButton>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
