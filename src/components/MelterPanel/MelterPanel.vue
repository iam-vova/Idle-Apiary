<script setup lang="ts">
import { BUILDING_ICONS } from '../../services/building-icons'
import { GOODS_ICONS, MELTER_UPGRADE_ICONS, RAW_ICONS } from '../../services/goods-icons'
import type { MelterView } from '../../view-models/melter-view'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

/**
 * Воскоплавка работает сама: воск приходит с мёда, изделия отливаются сначала для заказа, потом по очереди.
 * Панель только показывает: воск и сколько его приходит, строки изделий (склад, ход), что отливается и улучшение.
 * Строки постоянной высоты — панель не прыгает.
 */
defineProps<{ melter: MelterView; coins: number; ready: boolean }>()
defineEmits<{ close: []; upgrade: [] }>()
</script>

<template>
  <div class="melter-panel">
    <PanelHead
      title="Воскоплавка"
      :help="melter.help"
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
    <div class="game-panel__scroll">
      <div class="melter-panel__raw">
        <div class="melter-panel__res" title="Воск приходит с каждой банки мёда">
          <img :src="RAW_ICONS.wax" alt="" />
          <span>
            <small>Воск</small>
            <b>{{ melter.wax }}</b>
          </span>
          <em :class="{ 'melter-panel__wait': !melter.income }">{{ melter.income ?? 'ульи не варят мёд' }}</em>
        </div>
      </div>

      <div class="melter-panel__goods">
        <div
          v-for="g in melter.goods"
          :key="g.good"
          class="melter-panel__good"
          :class="{ 'melter-panel__good--casting': melter.casting === g.good }"
        >
          <img :src="GOODS_ICONS[g.good]" alt="" />
          <span class="melter-panel__info">
            <b>{{ g.name }}</b>
            <span class="melter-panel__recipe">
              <img :src="RAW_ICONS.wax" alt="воск" title="Воска на штуку" />
              {{ g.wax }}
              <span class="melter-panel__time">отливка {{ g.time }} сек</span>
            </span>
            <span class="game-bar melter-panel__cast" :class="{ 'melter-panel__cast--wax': g.bar?.kind === 'wax' }">
              <span class="game-bar__fill" :style="{ width: `${(g.bar?.value ?? 0) * 100}%` }"></span>
            </span>
          </span>
          <span class="melter-panel__stock" title="На складе">{{ g.stock }} / {{ g.cap }}</span>
        </div>
      </div>
      <p class="melter-panel__status">{{ melter.status }}</p>

      <h3 v-if="melter.upgrade" class="game-panel__label">Улучшения</h3>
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
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
