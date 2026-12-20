<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { CONFIG, VARIETIES, type Variety } from '../../game/model/config'
import type { Good } from '../../game/model/state'
import { FESTIVAL, type FestivalStage } from '../../game/slice/homestead'
import { WAX_GOODS } from '../../game/slice/melter'
import PanelHead from '../PanelHead/PanelHead.vue'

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

const current = computed(() => FESTIVAL.steps[props.step] ?? FESTIVAL.steps.at(-1)!)
const NAMES: Record<Good, string> = {
  ...(Object.fromEntries(VARIETIES.map((v) => [v, CONFIG.varieties[v].honey])) as Record<Variety, string>),
  candle: 'Свечи',
  bar: 'Бруски воска',
}
const rows = computed(() =>
  ([...VARIETIES, ...WAX_GOODS] as Good[])
    .filter((g) => current.value.wants[g])
    .map((g) => {
      const need = current.value.wants[g]!,
        have = Math.min(need, props.got?.[g] ?? 0)
      return { good: g, name: NAMES[g], need, have, stock: props.stock[g] ?? 0 }
    }),
)
const sub = computed(() =>
  props.stage === 'done' ? 'Праздник состоялся' : `Этап ${props.step + 1} из ${FESTIVAL.steps.length}`,
)
</script>

<template>
  <div class="festival-panel">
    <PanelHead :help="BUILDING_HELP.festival" title="Медовый фестиваль" :sub="sub" @close="$emit('close')">
      <i class="game-icon game-icon--star" aria-hidden="true"></i>
    </PanelHead>
    <div class="game-panel__scroll">
      <template v-if="stage === 'done'">
        <p class="game-panel__text">Гости разошлись довольные, а пасека теперь знаменита на всю долину.</p>
        <button class="game-button game-button--build game-button--wide" @click="$emit('finale')">
          Итоги праздника
        </button>
      </template>

      <template v-else>
        <!-- этапы подготовки: пройденные — галочкой, текущий — с описанием -->
        <ol class="festival-panel__steps">
          <li
            v-for="(s, i) in FESTIVAL.steps"
            :key="s.title"
            :class="{ 'is-done': i < step, 'is-current': i === step }"
          >
            {{ i < step ? '✓' : `${i + 1}.` }} {{ s.title }}
          </li>
        </ol>
        <p class="game-panel__text">{{ current.text }} Собирается, как заказ.</p>
        <ul class="festival-panel__list">
          <li v-for="row in rows" :key="row.good" class="festival-panel__row">
            <span class="festival-panel__name">{{ row.name }}</span>
            <span class="festival-panel__count">{{ row.have }} / {{ row.need }}</span>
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
              {{ row.good === 'candle' || row.good === 'bar' ? 'на складе' : 'в ульях' }} {{ row.stock }}
            </span>
          </li>
        </ul>
        <template v-if="!got">
          <button
            class="game-button game-button--build game-button--wide"
            :disabled="!ready || busy"
            @click="$emit('start')"
          >
            Начать: {{ current.title.toLowerCase() }}
          </button>
          <p v-if="busy" class="game-panel__warning">Сначала завершите текущий заказ</p>
        </template>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
