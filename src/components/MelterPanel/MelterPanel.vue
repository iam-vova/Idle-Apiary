<script setup lang="ts">
import { BUILDING_ICONS } from '../../services/building-icons'
import { GOODS_ICONS } from '../../services/goods-icons'
import type { WaxGood } from '../../game/model/state'
import type { MelterView } from '../../view-models/melter-view'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

/** Воскоплавка: соты приходят с мёдом, игрок выбирает, что отливать, и улучшает плавку. */
defineProps<{ melter: MelterView; coins: number; ready: boolean }>()
defineEmits<{ close: []; upgrade: []; mode: [WaxGood] }>()
const fixed = (n: number) => String(n).replace('.', ',')
</script>

<template>
  <div class="melter-panel">
    <PanelHead
      title="Воскоплавка"
      :sub="`Уровень ${melter.level} · ${melter.title}`"
      :pips="{
        level: melter.level,
        max: melter.maxLevel,
        label: 'Уровень',
        hint: 'Больше воска с каждой банки мёда',
      }"
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS.melter" alt="" />
    </PanelHead>
    <p class="game-panel__text">
      Соты приходят сами: {{ fixed(melter.yield) }} соты с каждой банки мёда. Изделия просят заказы на доске; готовые
      сами уходят в принятый заказ.
    </p>
    <dl class="melter-panel__stock">
      <div>
        <dt>Соты</dt>
        <dd>{{ melter.comb }} / {{ melter.combCap }}</dd>
      </div>
      <div>
        <dt>Воск</dt>
        <dd>{{ melter.wax }} · +{{ fixed(melter.melt) }}/с</dd>
      </div>
      <div v-for="g in melter.goods" :key="g.good">
        <dt>{{ g.plural[0]!.toUpperCase() + g.plural.slice(1) }}</dt>
        <dd>
          {{ g.stock }} / {{ g.cap }}
          <template v-if="g.want">· в заказе {{ g.got }} из {{ g.want }}</template>
        </dd>
      </div>
    </dl>
    <p class="melter-panel__status">{{ melter.status }}</p>
    <h3 class="melter-panel__label">Что отливать</h3>
    <RowButton
      v-for="g in melter.goods"
      :key="g.good"
      :title="g.name"
      :text="`${g.wax} воска · ${g.time} с · стоит как ${g.honey} банки лугового`"
      :price="null"
      :show-price="false"
      :picked="melter.mode === g.good"
      :disabled="!ready"
      @click="$emit('mode', g.good)"
    >
      <img class="melter-panel__good" :src="GOODS_ICONS[g.good]" alt="" />
    </RowButton>
    <RowButton
      v-if="melter.upgrade"
      :title="`Улучшить: ${melter.upgrade.title.toLowerCase()}`"
      :text="melter.upgrade.text"
      :price="melter.upgrade.price"
      :disabled="!ready || coins < melter.upgrade.price"
      @click="$emit('upgrade')"
    >
      <i class="game-icon game-icon--box" aria-hidden="true"></i>
    </RowButton>
    <p v-else class="game-panel__text">Максимальный уровень.</p>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
