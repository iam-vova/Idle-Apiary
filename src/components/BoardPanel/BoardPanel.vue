<script setup lang="ts">
import { computed } from 'vue'
import type { TradeView } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'

const props = defineProps<{
  trade: TradeView
  /** Подсветить первое предложение: обучение ждёт, что игрок возьмёт заказ. */
  hintAccept: boolean
}>()
defineEmits<{ accept: [orderId: number]; cancel: []; close: [] }>()

const STEPS = ['Сбор мёда', 'Упаковка', 'Передача']
const stockText = computed(() => {
  const order = props.trade.active
  if (!order) return ''
  const parts = [
    order.stock ? `Готово в ульях: ${order.stock}.` : '',
    order.missing ? `Осталось произвести: ${order.missing}.` : '',
  ]
  return parts.filter(Boolean).join(' ')
})
const sub = computed(() =>
  props.trade.pending ? 'Устанавливается' : props.trade.active ? 'Заказ выполняется' : 'Заказы жителей долины',
)
</script>

<template>
  <div class="board-panel">
    <PanelHead title="Доска" :sub="sub" @close="$emit('close')">
      <i class="game-icon game-icon--board" aria-hidden="true"></i>
    </PanelHead>

    <p v-if="trade.pending" class="game-panel__text">Устанавливаем доску…</p>

    <template v-else-if="trade.owned && trade.active">
      <ol class="board-panel__steps" :aria-label="`Этап ${trade.step} из 3`">
        <li
          v-for="(name, i) in STEPS"
          :key="name"
          :class="{ 'is-done': i + 1 < trade.step, 'is-current': i + 1 === trade.step }"
        >
          <span>
            <i v-if="i + 1 < trade.step" class="game-icon game-icon--check" aria-hidden="true"></i>
            <template v-else>{{ i + 1 }}</template>
          </span>
          {{ name }}
        </li>
      </ol>
      <article class="game-panel__card">
        <h3>{{ trade.active.customer }}</h3>
        <p v-for="row in trade.active.rows" :key="row.variety" class="board-panel__want">
          <i class="game-icon game-icon--jar" :class="`board-panel__jar--${row.variety}`" aria-hidden="true"></i>
          {{ row.honey }} × {{ row.want }}
        </p>
        <p class="game-panel__text">{{ trade.phaseText }}</p>
        <div
          class="game-bar"
          role="progressbar"
          aria-label="Собрано для заказа"
          :aria-valuenow="trade.active.collected"
          :aria-valuemax="trade.active.amount"
          aria-valuemin="0"
        >
          <span
            class="game-bar__fill"
            :style="{ width: `${(trade.active.collected / trade.active.amount) * 100}%` }"
          ></span>
          <span class="game-bar__text">Собрано {{ trade.active.collected }} из {{ trade.active.amount }} мёда</span>
        </div>
        <p v-if="stockText" class="game-panel__text">{{ stockText }}</p>
        <p class="board-panel__pay">
          Оплата после передачи
          <b>
            {{ trade.active.reward }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          </b>
        </p>
      </article>
      <button
        v-if="trade.phase === 'gathering'"
        class="game-button game-button--plain game-button--danger"
        @click="$emit('cancel')"
      >
        Отказаться от заказа
      </button>
    </template>

    <template v-else-if="trade.owned">
      <p v-if="trade.receipt" class="game-panel__text">
        Выдан заказ: {{ trade.receipt.customer }}, получено {{ trade.receipt.reward }} монет.
      </p>
      <article v-for="(offer, i) in trade.offers" :key="offer.id" class="board-panel__offer">
        <div class="board-panel__offer-body">
          <span class="board-panel__kind">{{ offer.kind }}</span>
          <h3>{{ offer.customer }}</h3>
          <p v-for="row in offer.rows" :key="row.variety" class="board-panel__want">
            <i class="game-icon game-icon--jar" :class="`board-panel__jar--${row.variety}`" aria-hidden="true"></i>
            {{ row.honey }} × {{ row.want }}
          </p>
          <p class="board-panel__stock">Есть в ульях: {{ offer.stock }} из {{ offer.amount }}</p>
          <p class="board-panel__pay">
            Оплата {{ offer.reward }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            <span class="board-panel__bonus">+{{ offer.premium }} к продаже</span>
          </p>
        </div>
        <button
          class="game-button game-button--primary game-button--small"
          :class="{ 'game-button--hint': hintAccept && i === 0 }"
          :aria-label="`Взять заказ: ${offer.customer}`"
          @click="$emit('accept', offer.id)"
        >
          Взять
        </button>
      </article>
    </template>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
