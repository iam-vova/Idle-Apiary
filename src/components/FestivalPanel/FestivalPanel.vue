<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { CONFIG, VARIETIES, type Variety } from '../../game/model/config'
import { FESTIVAL, type FestivalStage } from '../../game/slice/homestead'
import PanelHead from '../PanelHead/PanelHead.vue'

const props = defineProps<{
  stage: FestivalStage
  /** Собрано для праздничного набора; null — набор ещё не начат. */
  got: Partial<Record<Variety, number>> | null
  /** Готовый мёд в ульях по сортам — подсказка, сколько ещё ждать. */
  stock: Partial<Record<Variety, number>>
  /** Идёт другой заказ: набор начнётся после него. */
  busy: boolean
  ready: boolean
}>()
defineEmits<{ start: []; finale: []; close: [] }>()

const rows = computed(() =>
  VARIETIES.filter((v) => FESTIVAL.wants[v]).map((v) => {
    const need = FESTIVAL.wants[v]!,
      have = Math.min(need, props.got?.[v] ?? 0)
    return { variety: v, name: CONFIG.varieties[v].honey, need, have, stock: props.stock[v] ?? 0 }
  }),
)
const sub = computed(() =>
  props.stage === 'done' ? 'Праздник состоялся' : props.got ? 'Собираем набор' : 'Площадка готова',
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
        <p class="game-panel__text">
          Для праздника нужен набор мёда всех трёх сортов. Мёд из ульев собирается в него, как в заказ. Как только набор
          будет готов, фестиваль начнётся.
        </p>
        <ul class="festival-panel__list">
          <li v-for="row in rows" :key="row.variety" class="festival-panel__row">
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
            <span v-if="!got && row.stock" class="festival-panel__stock">в ульях {{ row.stock }}</span>
          </li>
        </ul>
        <template v-if="!got">
          <button
            class="game-button game-button--build game-button--wide"
            :disabled="!ready || busy"
            @click="$emit('start')"
          >
            Собрать праздничный набор
          </button>
          <p v-if="busy" class="game-panel__warning">Сначала завершите текущий заказ</p>
        </template>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
