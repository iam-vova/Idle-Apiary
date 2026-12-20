<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { GOODS_ICONS } from '../../services/goods-icons'
import { coins, type TradeView } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

const props = defineProps<{
  trade: TradeView
  /** Подсветить первое предложение: обучение ждёт, что игрок возьмёт заказ. */
  hintAccept: boolean
}>()
defineEmits<{ accept: [orderId: number]; cancel: []; upgrade: []; drop: [orderId: number]; close: [] }>()

const STEPS = ['Сбор мёда', 'Упаковка', 'Передача']
const sub = computed(() =>
  props.trade.pending
    ? 'Устанавливается'
    : props.trade.active
      ? 'Заказ выполняется'
      : `Доступно заказов: ${props.trade.offers.length}`,
)
/** Уровень доски точками в шапке, как у ульев и цехов. */
const pips = computed(() =>
  props.trade.owned && !props.trade.pending
    ? {
        level: props.trade.level,
        max: props.trade.maxLevel,
        label: 'Уровень',
        hint: 'Новый уровень открывает другие сорта, воск и очередь заказов',
      }
    : undefined,
)
/** Самая высокая надбавка к лавке среди предложений — её подсвечиваем. */
const bestBonus = computed(() => Math.max(0, ...props.trade.offers.map((o) => o.bonus)))
/** Предложения видны, когда доска свободна или можно взять заказ в очередь. */
const showOffers = computed(
  () => props.trade.owned && !props.trade.pending && (!props.trade.active || props.trade.canQueue),
)
</script>

<template>
  <div class="board-panel">
    <PanelHead :help="BUILDING_HELP.board" title="Доска" :sub="sub" :pips="pips" @close="$emit('close')">
      <img :src="BUILDING_ICONS.board" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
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
            <i
              v-else
              class="game-icon game-icon--jar"
              :class="`board-panel__jar--${row.variety}`"
              aria-hidden="true"
            ></i>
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

      <section v-if="trade.queued.length" class="board-panel__queue" aria-label="Очередь заказов">
        <h3 class="game-panel__label">Очередь</h3>
        <article v-for="order in trade.queued" :key="order.id" class="board-panel__offer">
          <div class="board-panel__offer-body">
            <h3>{{ order.customer }}</h3>
            <p v-for="row in order.rows" :key="row.variety" class="board-panel__want">
              <img v-if="row.wax" class="board-panel__good" :src="GOODS_ICONS[row.wax]" alt="" />
              <i
                v-else
                class="game-icon game-icon--jar"
                :class="`board-panel__jar--${row.variety}`"
                aria-hidden="true"
              ></i>
              {{ row.honey }} × {{ row.want }}
            </p>
            <p class="board-panel__pay">
              Оплата {{ coins(order.reward) }}
              <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            </p>
          </div>
          <button
            class="game-button game-button--plain game-button--small"
            :aria-label="`Убрать из очереди: ${order.customer}`"
            @click="$emit('drop', order.id)"
          >
            Убрать
          </button>
        </article>
      </section>

      <template v-if="showOffers">
        <h3 class="game-panel__label">{{ trade.active ? 'Можно взять в очередь' : 'Заказы' }}</h3>
        <article v-for="(offer, i) in trade.offers" :key="offer.id" class="board-panel__offer">
          <div class="board-panel__offer-body">
            <h3>{{ offer.customer }}</h3>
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
            <p class="board-panel__pay">
              Оплата {{ coins(offer.reward) }}
              <i class="game-icon game-icon--coin" aria-hidden="true"></i>
              <small
                v-if="offer.bonus > 0"
                class="board-panel__bonus"
                :class="{ 'board-panel__bonus--best': offer.bonus === bestBonus }"
                title="Насколько дороже, чем продать тот же мёд в лавке"
              >
                +{{ offer.bonus }}% к лавке
              </small>
            </p>
          </div>
          <button
            class="game-button game-button--primary game-button--small"
            :class="{ 'game-button--hint': hintAccept && i === 0 }"
            :aria-label="`Взять заказ: ${offer.customer}`"
            @click="$emit('accept', offer.id)"
          >
            {{ trade.active ? 'В очередь' : 'Взять' }}
          </button>
        </article>
      </template>

      <template v-if="trade.owned && !trade.pending && trade.nextText && trade.upgradePrice !== null">
        <h3 class="game-panel__label">Улучшения</h3>
        <RowButton
          :title="`Уровень ${trade.level + 1}`"
          :text="trade.nextText"
          :price="trade.upgradePrice"
          :disabled="!trade.canUpgrade"
          @click="$emit('upgrade')"
        >
          <i class="game-icon game-icon--box" aria-hidden="true"></i>
        </RowButton>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
