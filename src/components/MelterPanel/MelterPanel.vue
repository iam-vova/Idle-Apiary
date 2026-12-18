<script setup lang="ts">
import { BUILDING_ICONS } from '../../services/building-icons'
import { GOODS_ICONS, MELTER_UPGRADE_ICONS, RAW_ICONS } from '../../services/goods-icons'
import { coins as coinText } from '../../view-models/blender-farm'
import type { WaxGood } from '../../game/model/state'
import type { MelterView } from '../../view-models/melter-view'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

/** Воскоплавка: запасы сот и воска, карточки изделий (выбор, ход отливки, цена), улучшение. */
defineProps<{ melter: MelterView; coins: number; ready: boolean }>()
defineEmits<{ close: []; upgrade: []; mode: [WaxGood] }>()
</script>

<template>
  <div class="melter-panel">
    <PanelHead
      title="Воскоплавка"
      :sub="`Ур. ${melter.level}`"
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

    <div class="melter-panel__raw">
      <div class="melter-panel__res" title="Соты: приходят сами с каждой банки мёда">
        <img :src="RAW_ICONS.comb" alt="" />
        <span>
          <small>Соты</small>
          <b>{{ melter.comb }} / {{ melter.combCap }}</b>
        </span>
      </div>
      <div class="melter-panel__res" title="Воск: плавится из сот">
        <img :src="RAW_ICONS.wax" alt="" />
        <span>
          <small>Воск</small>
          <b>
            {{ melter.wax }}
            <em>+{{ melter.melt }}/с</em>
          </b>
        </span>
      </div>
      <button class="melter-panel__help" type="button" :title="melter.help" :aria-label="melter.help">
        <i class="game-icon game-icon--question" aria-hidden="true"></i>
      </button>
    </div>

    <h3 class="melter-panel__label">Производство</h3>
    <div class="melter-panel__goods">
      <button
        v-for="g in melter.goods"
        :key="g.good"
        class="melter-panel__good game-button"
        :class="{ 'melter-panel__good--picked': melter.mode === g.good }"
        :disabled="!ready"
        :aria-pressed="melter.mode === g.good"
        @click="$emit('mode', g.good)"
      >
        <i v-if="melter.mode === g.good" class="melter-panel__check game-icon game-icon--check" aria-hidden="true"></i>
        <span class="melter-panel__stock">{{ g.stock }} / {{ g.cap }}</span>
        <img :src="GOODS_ICONS[g.good]" alt="" />
        <b>{{ g.name }}</b>
        <span class="melter-panel__recipe">
          <img :src="RAW_ICONS.wax" alt="воск" />
          {{ g.wax }} · {{ g.time }} сек
        </span>
        <span class="melter-panel__price">
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          {{ coinText(g.price) }}
        </span>
        <span v-if="g.want" class="melter-panel__order" title="Принятый заказ">
          <i class="game-icon game-icon--board" aria-hidden="true"></i>
          {{ g.got }} / {{ g.want }}
        </span>
        <span v-if="melter.mode === g.good" class="game-bar melter-panel__cast" aria-hidden="true">
          <span class="game-bar__fill" :style="{ width: `${(g.progress ?? 0) * 100}%` }"></span>
        </span>
      </button>
    </div>
    <p v-if="melter.idle" class="melter-panel__idle">{{ melter.idle }}</p>

    <RowButton
      v-if="melter.upgrade"
      :title="melter.upgrade.title"
      text=""
      :price="melter.upgrade.price"
      :disabled="!ready || coins < melter.upgrade.price"
      @click="$emit('upgrade')"
    >
      <img :src="MELTER_UPGRADE_ICONS[melter.upgrade.icon]" alt="" />
      <template #text>
        <span v-for="line in melter.upgrade.lines" :key="line.label">
          {{ line.label }}: {{ line.from }} →
          <strong class="melter-panel__new">{{ line.to }}</strong>
        </span>
      </template>
    </RowButton>
    <p v-else class="game-panel__text">Максимальный уровень</p>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
