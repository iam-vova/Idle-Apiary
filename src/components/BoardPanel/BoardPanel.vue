<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { computed, ref, watch } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { GOODS_ICONS } from '../../services/goods-icons'
import { coins, type TradeView } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { useLocale } from '../../composables/useLocale'

const props = defineProps<{
  trade: TradeView
  /** Подсветить первое предложение: обучение ждёт, что игрок возьмёт заказ. */
  hintAccept: boolean
}>()
defineEmits<{ accept: [orderId: number]; cancel: []; upgrade: []; drop: [orderId: number]; close: [] }>()

const { t } = useLocale()
const STEPS = computed(() => [
  t('orders.board.steps.gather'),
  t('orders.board.steps.pack'),
  t('orders.board.steps.handover'),
])
const sub = computed(() =>
  props.trade.pending
    ? t('orders.board.installing')
    : props.trade.active
      ? t('orders.board.inProgress')
      : t('orders.board.available', { n: props.trade.offers.filter((o) => o.wait === 0).length }),
)
/** Уровень доски точками в шапке, как у ульев и цехов. */
const pips = computed(() =>
  props.trade.owned && !props.trade.pending
    ? {
        level: props.trade.level,
        max: props.trade.maxLevel,
        label: t('orders.board.level'),
        hint: t('orders.board.levelHint'),
      }
    : undefined,
)
/** «1:20» до прихода покупателя. */
const waitText = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
/** Свободные предложения первыми, покупатели ещё в пути — после них. */
// Порядок запоминаем: карточка, у которой кончился таймер, остаётся на месте и не прыгает под пальцем.
// Новые свободные встают перед ожидающими, новые ожидающие — в конец.
const order = ref<number[]>([])
watch(
  () => props.trade.offers.map((o) => o.id).join(),
  () => {
    const ids = new Set(props.trade.offers.map((o) => o.id))
    const kept = order.value.filter((id) => ids.has(id))
    for (const o of props.trade.offers)
      if (!kept.includes(o.id)) {
        const firstWaiting = kept.findIndex((id) => (props.trade.offers.find((x) => x.id === id)?.wait ?? 0) > 0)
        if (o.wait > 0 || firstWaiting < 0) kept.push(o.id)
        else kept.splice(firstWaiting, 0, o.id)
      }
    order.value = kept
  },
  { immediate: true },
)
const offers = computed(() => order.value.map((id) => props.trade.offers.find((o) => o.id === id)!).filter(Boolean))
/** Предложения видны, когда доска свободна или можно взять заказ в очередь. */
const showOffers = computed(
  () => props.trade.owned && !props.trade.pending && (!props.trade.active || props.trade.canQueue),
)
</script>

<template>
  <div class="board-panel">
    <PanelHead
      :help="BUILDING_HELP.board"
      :title="t('orders.board.title')"
      :sub="sub"
      :pips="pips"
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS.board" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <p v-if="trade.pending" class="game-panel__text">{{ t('orders.board.installingText') }}</p>

      <template v-else-if="trade.owned && trade.active">
        <ol
          v-if="!trade.active.festival"
          class="board-panel__steps"
          :aria-label="t('orders.board.stage', { step: trade.step })"
        >
          <li
            v-for="(name, i) in STEPS"
            :key="name"
            :class="{ 'is-done': i + 1 < trade.step, 'is-current': i + 1 === trade.step }"
          >
            <span>
              <i v-if="i + 1 < trade.step" class="game-icon game-icon--check" aria-hidden="true"></i>
              <template v-else>{{ i + 1 }}</template>
            </span>
            <em>{{ name }}</em>
          </li>
        </ol>
        <article class="game-panel__card">
          <h3>{{ trade.active.customer }}</h3>
          <p v-for="row in trade.active.rows" :key="row.variety" class="board-panel__want">
            <img v-if="row.wax" class="board-panel__good" :src="GOODS_ICONS[row.wax]" alt="" />
            <i v-else class="game-icon" :class="`game-icon--honey-${row.variety}`" aria-hidden="true"></i>
            {{ row.honey }}
            <span class="board-panel__got" :class="{ 'board-panel__got--done': row.got >= row.want }">
              {{ row.got }} / {{ row.want }}
            </span>
          </p>
          <!-- полоса — только пока идёт сбор: при упаковке и передаче этап виден в строке этапов -->
          <div
            v-if="trade.phase === 'gathering'"
            class="game-bar"
            role="progressbar"
            :aria-label="t('orders.board.collectedLabel')"
            :aria-valuenow="trade.active.collected"
            :aria-valuemax="trade.active.amount"
            aria-valuemin="0"
          >
            <span
              class="game-bar__fill"
              :style="{ width: `${(trade.active.collected / trade.active.amount) * 100}%` }"
            ></span>
            <span class="game-bar__text">
              {{
                t('orders.board.collected', {
                  collected: String(trade.active.collected),
                  amount: String(trade.active.amount),
                })
              }}
            </span>
          </div>
          <footer v-if="!trade.active.festival" class="board-panel__foot">
            <p class="board-panel__pay">
              <i class="game-icon game-icon--coin" aria-hidden="true"></i>
              {{ coins(trade.active.reward) }}
              <small>{{ t('orders.board.payAfter') }}</small>
            </p>
            <!-- отказ — тихая текстовая кнопка внутри карточки, пока заказ собирается -->
            <button v-if="trade.phase === 'gathering'" class="board-panel__quiet" @click="$emit('cancel')">
              {{ t('orders.board.decline') }}
            </button>
          </footer>
        </article>
      </template>

      <section v-if="trade.queued.length" class="board-panel__queue" :aria-label="t('orders.board.queueLabel')">
        <h3 class="game-panel__label">{{ t('orders.board.queue') }}</h3>
        <!-- очередь выполняется по порядку: номер перед покупателем -->
        <article
          v-for="(order, i) in trade.queued"
          :key="order.id"
          class="board-panel__offer board-panel__offer--queued"
        >
          <div class="board-panel__offer-body">
            <h3>
              <span class="board-panel__turn">{{ i + 1 }}</span>
              {{ order.customer }}
            </h3>
            <p v-for="row in order.rows" :key="row.variety" class="board-panel__want">
              <img v-if="row.wax" class="board-panel__good" :src="GOODS_ICONS[row.wax]" alt="" />
              <i v-else class="game-icon" :class="`game-icon--honey-${row.variety}`" aria-hidden="true"></i>
              {{ row.honey }} × {{ row.want }}
            </p>
          </div>
          <footer class="board-panel__foot">
            <p class="board-panel__pay" :aria-label="t('orders.board.payment', { coins: coins(order.reward) })">
              <i class="game-icon game-icon--coin" aria-hidden="true"></i>
              {{ coins(order.reward) }}
            </p>
            <button
              class="board-panel__quiet"
              :aria-label="t('orders.board.unqueueLabel', { customer: order.customer })"
              @click="$emit('drop', order.id)"
            >
              {{ t('orders.board.unqueue') }}
            </button>
          </footer>
        </article>
      </section>

      <template v-if="showOffers">
        <!-- заголовок нужен, только когда выше есть другие разделы: иначе хватает «Доступно: N» в шапке -->
        <h3 v-if="trade.active || trade.queued.length" class="game-panel__label">
          {{ trade.active ? t('orders.board.canQueue') : t('orders.board.offers') }}
        </h3>
        <article
          v-for="(offer, i) in offers"
          :key="offer.id"
          class="board-panel__offer"
          :class="{ 'board-panel__offer--waiting': offer.wait > 0 }"
        >
          <div class="board-panel__offer-body">
            <h3>{{ offer.customer }}</h3>
            <p v-for="row in offer.rows" :key="row.variety" class="board-panel__want">
              <img v-if="row.wax" class="board-panel__good" :src="GOODS_ICONS[row.wax]" alt="" />
              <i v-else class="game-icon" :class="`game-icon--honey-${row.variety}`" aria-hidden="true"></i>
              {{ row.honey }} × {{ row.want }}
            </p>
          </div>
          <footer class="board-panel__foot">
            <p class="board-panel__pay" :aria-label="t('orders.board.payment', { coins: coins(offer.reward) })">
              <i class="game-icon game-icon--coin" aria-hidden="true"></i>
              {{ coins(offer.reward) }}
            </p>
            <button
              class="game-button game-button--primary game-button--small"
              :class="{ 'game-button--hint': hintAccept && i === 0 }"
              :aria-label="t('orders.board.takeLabel', { customer: offer.customer })"
              :disabled="offer.wait > 0"
              :title="offer.wait > 0 ? t('orders.board.onTheWay') : undefined"
              @click="$emit('accept', offer.id)"
            >
              {{
                offer.wait > 0
                  ? t('orders.board.waitIn', { time: waitText(offer.wait) })
                  : trade.active
                    ? t('orders.board.toQueue')
                    : t('orders.board.take')
              }}
            </button>
          </footer>
        </article>
      </template>

      <template v-if="trade.owned && !trade.pending && trade.nextText && trade.upgradePrice !== null">
        <h3 class="game-panel__label">{{ t('orders.board.upgrades') }}</h3>
        <RowButton
          :title="t('orders.board.nextLevel', { level: trade.level + 1 })"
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
