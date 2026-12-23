<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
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
defineProps<{ melter: MelterView; coins: number; ready: boolean; sub?: string }>()
defineEmits<{ close: []; upgrade: [] }>()
const { t } = useLocale()
</script>

<template>
  <div class="melter-panel">
    <PanelHead
      :title="t('hive.melter.title')"
      :help="melter.help"
      :sub="sub ?? t('hive.melter.sub')"
      :pips="{
        level: melter.level,
        max: melter.maxLevel,
        label: t('hive.level'),
        hint: t('hive.melter.levelHint'),
      }"
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS.melter" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <div class="game-panel__chips" :title="t('hive.melter.waxTitle')">
        <div>
          <img :src="RAW_ICONS.wax" alt="" />
          <b>{{ melter.wax }}</b>
          <small>{{ t('hive.melter.waxUnit') }}</small>
          <small class="is-trend">{{ melter.income ?? t('hive.melter.idle') }}</small>
        </div>
      </div>

      <div class="melter-panel__goods">
        <div
          v-for="g in melter.goods"
          :key="g.good"
          class="game-panel__card game-panel__card--row"
          :class="{ 'game-panel__card--active': melter.casting === g.good }"
        >
          <img :src="GOODS_ICONS[g.good]" alt="" />
          <span class="melter-panel__info">
            <b>
              {{ g.name }}
              <em v-if="melter.casting === g.good" class="melter-panel__now">{{ t('hive.melter.castingNow') }}</em>
            </b>
            <span class="melter-panel__recipe">
              <img :src="RAW_ICONS.wax" :alt="t('hive.melter.wax')" :title="t('hive.melter.waxPerItem')" />
              {{ g.wax }}
              <span class="melter-panel__time">
                <i class="game-icon game-icon--stat-time" aria-hidden="true"></i>
                {{ t('hive.melter.castTime', { sec: String(g.time) }) }}
              </span>
            </span>
            <span
              class="game-bar game-bar--thin melter-panel__cast"
              :class="{ 'melter-panel__cast--wax': g.bar?.kind === 'wax' }"
            >
              <span class="game-bar__fill" :style="{ width: `${(g.bar?.value ?? 0) * 100}%` }"></span>
            </span>
          </span>
          <span class="melter-panel__stock" :title="t('hive.melter.stock')">
            {{ g.stock }}
            <template v-if="isFinite(g.cap)">/ {{ g.cap }}</template>
          </span>
        </div>
      </div>

      <h3 v-if="melter.upgrade" class="game-panel__label">{{ t('hive.upgrades') }}</h3>
      <RowButton
        v-if="melter.upgrade"
        :title="melter.upgrade.title"
        text=""
        :chips="
          melter.upgrade.lines.map((l) => ({
            icon: 'stat-wax-yield',
            name: l.label,
            from: String(l.from),
            to: String(l.to),
            title: `${l.label}: ${l.from} → ${l.to}`,
          }))
        "
        :price="melter.upgrade.price"
        :disabled="!ready || coins < melter.upgrade.price"
        @click="$emit('upgrade')"
      >
        <img :src="MELTER_UPGRADE_ICONS[melter.upgrade.icon]" alt="" />
      </RowButton>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
