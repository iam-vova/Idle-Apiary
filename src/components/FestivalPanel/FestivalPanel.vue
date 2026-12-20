<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { VARIETIES } from '../../game/model/config'
import type { Good } from '../../game/model/state'
import { FESTIVAL, type FestivalStage } from '../../game/slice/homestead'
import { WAX_GOODS } from '../../game/slice/melter'
import PanelHead from '../PanelHead/PanelHead.vue'
import { GOODS_ICONS } from '../../services/goods-icons'
import { BUILDING_ICONS } from '../../services/building-icons'
import { useLocale } from '../../composables/useLocale'

const props = defineProps<{
  stage: FestivalStage
  /** Этап подготовки (FESTIVAL.steps): проба мёда, свечи, праздничный набор. */
  step: number
  /** Собрано для текущего этапа; null — этап ещё не начат. */
  got: Partial<Record<Good, number>> | null
  /** Готовый мёд в ульях по сортам и изделия на складе воскоплавки — подсказка, сколько ещё ждать. */
  stock: Partial<Record<Good, number>>
  /** Идёт другой заказ: набор начнётся после него. */
  busy: boolean
  ready: boolean
}>()
defineEmits<{ start: []; finale: []; close: [] }>()

const { t } = useLocale()
const currentIndex = computed(() => (FESTIVAL.steps[props.step] ? props.step : FESTIVAL.steps.length - 1))
const current = computed(() => FESTIVAL.steps[currentIndex.value]!)
/** Этапы FESTIVAL.steps по порядку — ключи их текстов в словаре; в ядре остаются исходные русские. */
const STEP_KEYS = ['tasting', 'candles', 'set'] as const
const stepTitle = (i: number) => {
  const key = STEP_KEYS[i]
  return key ? t(`misc.festival.steps.${key}.title`) : FESTIVAL.steps[i]!.title
}
const stepText = (i: number) => {
  const key = STEP_KEYS[i]
  return key ? t(`misc.festival.steps.${key}.text`) : FESTIVAL.steps[i]!.text
}
const NAMES = computed<Record<Good, string>>(() => ({
  clover: t('misc.festival.goods.clover'),
  lavender: t('misc.festival.goods.lavender'),
  buckwheat: t('misc.festival.goods.buckwheat'),
  candle: t('misc.festival.goods.candle'),
  bar: t('misc.festival.goods.bar'),
}))
const rows = computed(() =>
  ([...VARIETIES, ...WAX_GOODS] as Good[])
    .filter((g) => current.value.wants[g])
    .map((g) => {
      const need = current.value.wants[g]!,
        have = Math.min(need, props.got?.[g] ?? 0)
      return { good: g, name: NAMES.value[g], need, have, stock: props.stock[g] ?? 0 }
    }),
)
const sub = computed(() =>
  props.stage === 'done'
    ? t('misc.festival.held')
    : t('misc.festival.stage', { n: props.step + 1, total: FESTIVAL.steps.length }),
)
</script>

<template>
  <div class="festival-panel" :class="{ 'festival-panel--party': stage !== 'done' }">
    <PanelHead :help="BUILDING_HELP.festival" :title="t('misc.festival.title')" :sub="sub" @close="$emit('close')">
      <img :src="BUILDING_ICONS.festival" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <template v-if="stage === 'done'">
        <p class="game-panel__text">{{ t('misc.festival.doneText') }}</p>
        <button class="game-button game-button--build game-button--wide" @click="$emit('finale')">
          {{ t('misc.festival.summary') }}
        </button>
      </template>

      <template v-else>
        <!-- этапы подготовки: пройденный — зелёная галочка, текущий — золотой маркер, будущий — приглушённый -->
        <ol class="festival-panel__steps">
          <li
            v-for="(s, i) in FESTIVAL.steps"
            :key="s.title"
            class="festival-panel__step"
            :class="{ 'festival-panel__step--done': i < step, 'festival-panel__step--current': i === step }"
          >
            <span class="festival-panel__marker" aria-hidden="true">
              <i v-if="i < step" class="festival-panel__check"></i>
              <template v-else>{{ i + 1 }}</template>
            </span>
            {{ stepTitle(i) }}
          </li>
        </ol>
        <p class="game-panel__text">{{ stepText(currentIndex) }}</p>
        <ul class="festival-panel__list">
          <li
            v-for="row in rows"
            :key="row.good"
            class="festival-panel__row"
            :class="{ 'festival-panel__row--full': row.have >= row.need }"
          >
            <span class="festival-panel__name">
              <img
                v-if="row.good === 'candle' || row.good === 'bar'"
                class="festival-panel__good"
                :src="GOODS_ICONS[row.good]"
                alt=""
              />
              <i
                v-else
                class="game-icon game-icon--jar"
                :class="`festival-panel__jar--${row.good}`"
                aria-hidden="true"
              ></i>
              {{ row.name }}
            </span>
            <span class="festival-panel__count">
              <i v-if="row.have >= row.need" class="festival-panel__check" :aria-label="t('misc.festival.ready')"></i>
              {{ row.have }} / {{ row.need }}
            </span>
            <div
              class="game-bar"
              role="progressbar"
              :aria-label="row.name"
              :aria-valuenow="row.have"
              aria-valuemin="0"
              :aria-valuemax="row.need"
            >
              <span class="game-bar__fill" :style="{ width: `${(row.have / row.need) * 100}%` }"></span>
            </div>
            <span v-if="!got && row.stock" class="festival-panel__stock">
              {{
                row.good === 'candle' || row.good === 'bar' ? t('misc.festival.inStock') : t('misc.festival.inHives')
              }}: {{ row.stock }}
            </span>
          </li>
        </ul>
        <template v-if="!got">
          <button
            class="game-button game-button--build game-button--wide"
            :disabled="!ready || busy"
            @click="$emit('start')"
          >
            {{ t('misc.festival.start') }}
          </button>
          <p v-if="busy" class="game-panel__warning">{{ t('misc.festival.busy') }}</p>
        </template>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
