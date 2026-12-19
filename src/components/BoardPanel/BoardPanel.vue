<script setup lang="ts">
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { GOODS_ICONS } from '../../services/goods-icons'
import { coins, type TradeView } from '../../view-models/blender-farm'
import { formatDuration } from '../../view-models/slice-orders'
import PanelHead from '../PanelHead/PanelHead.vue'

const props = defineProps<{
  trade: TradeView
  /** Подсветить первое предложение: обучение ждёт, что игрок возьмёт заказ. */
  hintAccept: boolean
  /** Монеты, которые можно потратить (без отложенного на работы). */
  spendable: number
}>()
defineEmits<{ accept: [orderId: number]; cancel: []; close: []; buyWax: [] }>()

const STEPS = ['Сбор мёда', 'Упаковка', 'Передача']
/** Сколько мёда для заказа уже есть в ульях и сколько примерно ждать остальное (по темпу ульев нужных сортов). */
function stockText(offer: TradeView['offers'][number]) {
  if (!offer.missing) return 'Всё уже есть — можно отдать сразу'
  const wait =
    offer.minutes === null ? 'нужный сорт пока не производится' : `ещё ≈ ${Math.max(1, Math.ceil(offer.minutes))} мин`
  return offer.stock ? `Есть ${offer.stock} из ${offer.amount} · ${wait}` : `Пока ничего нет · ${wait}`
}
/** Изделия из воска, которых заказу не хватает: «свеча × 2». */
const waxShortText = computed(() =>
  (props.trade.active?.waxShort.items ?? [])
    .map((i) => `${props.trade.active!.rows.find((r) => r.wax === i.good)?.honey.toLowerCase()} × ${i.count}`)
    .join(', '),
)
const sub = computed(() =>
  props.trade.pending
    ? 'Устанавливается'
    : props.trade.active
      ? 'Заказ выполняется'
      : `Доступно заказов: ${props.trade.offers.length}`,
)
</script>

<template>
  <div class="board-panel">
    <PanelHead title="Доска" :sub="sub" @close="$emit('close')">
      <img :src="BUILDING_ICONS.board" alt="" />
    </PanelHead>

    <p v-if="trade.pending" class="game-panel__text">Устанавливаем доску…</p>

    <template v-else-if="trade.owned && trade.active">
      <ol v-if="!trade.active.festival" class="board-panel__steps" :aria-label="`Этап ${trade.step} из 3`">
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
          <img v-if="row.wax" class="board-panel__good" :src="GOODS_ICONS[row.wax]" alt="" />
          <i v-else class="game-icon game-icon--jar" :class="`board-panel__jar--${row.variety}`" aria-hidden="true"></i>
          {{ row.honey }}
          <span class="board-panel__got" :class="{ 'board-panel__got--done': row.got >= row.want }">
            {{ row.got }} / {{ row.want }}
          </span>
        </p>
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
          <span class="game-bar__text">Собрано {{ trade.active.collected }} из {{ trade.active.amount }}</span>
        </div>
        <div v-if="trade.active.waxShort.count && trade.phase === 'gathering'" class="board-panel__short">
          <p>
            Воскоплавка ещё отливает: {{ waxShortText }}
            <template v-if="trade.active.minutes !== null">
              · ≈ {{ Math.max(1, Math.ceil(trade.active.minutes)) }} мин
            </template>
          </p>
          <button
            class="game-button game-button--small"
            :disabled="spendable < trade.active.waxShort.price"
            @click="$emit('buyWax')"
          >
            Докупить · {{ coins(trade.active.waxShort.price) }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          </button>
        </div>
        <p v-if="trade.active.rush !== null && trade.active.rushLeft !== null" class="board-panel__rush">
          <template v-if="trade.active.rushLeft > 0">
            Успеть за {{ formatDuration(trade.active.rushLeft) }} — оплата {{ coins(trade.active.rush) }}
          </template>
          <template v-else>Не успели — оплата обычная, без штрафа</template>
        </p>
        <p v-if="!trade.active.festival" class="board-panel__pay">
          Оплата после передачи
          <b>
            {{ coins(trade.active.reward) }}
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
      <article v-for="(offer, i) in trade.offers" :key="offer.id" class="board-panel__offer">
        <div class="board-panel__offer-body">
          <div class="board-panel__title">
            <h3>{{ offer.customer }}</h3>
            <span class="board-panel__kind">{{ offer.kind }}</span>
          </div>
          <p v-for="row in offer.rows" :key="row.variety" class="board-panel__want">
            <img v-if="row.wax" class="board-panel__good" :src="GOODS_ICONS[row.wax]" alt="" />
            <i
              v-else
              class="game-icon game-icon--jar"
              :class="`board-panel__jar--${row.variety}`"
              aria-hidden="true"
            ></i>
            {{ row.honey }} × {{ row.want }}
          </p>
          <p class="board-panel__stock" :class="{ 'board-panel__stock--ready': !offer.missing }">
            {{ stockText(offer) }}
          </p>
          <p class="board-panel__pay">
            Оплата {{ coins(offer.reward) }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            <span class="board-panel__bonus">+{{ offer.premium }} к продаже</span>
          </p>
          <p v-if="offer.rush !== null" class="board-panel__rush">
            Успеете за {{ formatDuration(offer.rushSeconds) }} — {{ coins(offer.rush) }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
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
