<script setup lang="ts">
import { CONFIG, type Variety } from '../game/config'
import type { OrderView, SelectionInfo, ShopItem } from './describe'
import { ICON } from './icons'

defineProps<{
  items: ShopItem[]; info: SelectionInfo | null; activeKey: string | null; highlight: string | null; coins: number
  orders: { active: OrderView | null; offers: OrderView[] }; ordersOpen: boolean
}>()
const emit = defineEmits<{
  buy: [type: ShopItem['type'], variety: Variety | undefined]
  buyBee: [hiveId: number]
  build: [slotId: string, variety: Variety | undefined]
  unlock: [plotId: string]
  harvest: [hiveId: number]
  water: [flowerId: number]
  upgrade: [hiveId: number]
  variety: [hiveId: number, variety: Variety]
  accept: [orderId: number]
  ship: []
  cancel: []
}>()

/** Подпись цены на кнопке: если монет не хватает — сколько ещё накопить (кнопка при этом неактивна). */
const cost = (price: number, coins: number) => (coins < price ? `${price} (ещё ${price - coins})` : `${price}`)
const keyOf = (item: ShopItem) => item.type + (item.variety ?? '')
const vname = (v: Variety) => CONFIG.varieties[v].name

const TITLES: Record<SelectionInfo['kind'], string> = {
  hive: 'Улей', flower: 'Грядка', extractor: 'Медогонка', shop: 'Торговая лавка', plot: 'Новая поляна', slot: 'Пустое место',
}
</script>

<template>
  <aside class="panel">
    <template v-if="ordersOpen">
      <h3 class="ribbon">Заказы</h3>
      <div v-if="orders.active" class="order active" :class="{ ready: orders.active.ready }">
        <div class="o-head"><span class="o-who">{{ orders.active.customer }}</span><span class="o-reward"><img class="px coin" :src="ICON.coin" alt="" />{{ orders.active.reward }}</span></div>
        <div v-for="row in orders.active.rows" :key="row.variety" class="o-row">
          <span class="o-honey">{{ row.honey }}</span>
          <span class="o-bar"><i :class="row.variety" :style="{ width: (100 * row.got) / row.want + '%' }" /><b>{{ row.got }} / {{ row.want }}</b></span>
        </div>
        <button v-if="orders.active.ready" class="btn-wood action" @click="emit('ship')">Отправить · +{{ orders.active.reward }}</button>
        <template v-else>
          <p v-if="orders.active.hint" class="status">{{ orders.active.hint }}</p>
          <p class="dim">Собранный мёд этих сортов идёт сюда. На рынке это стоило бы {{ orders.active.market }}</p>
          <button class="btn-wood plain small" @click="emit('cancel')">Отказаться (собранное — на рынок)</button>
        </template>
      </div>
      <template v-else>
        <p class="dim">Возьми заказ: за мёд заплатят больше рынка</p>
        <button v-for="offer in orders.offers" :key="offer.id" class="order offer" @click="emit('accept', offer.id)">
          <div class="o-head"><span class="o-who">{{ offer.customer }}</span><span class="o-reward"><img class="px coin" :src="ICON.coin" alt="" />{{ offer.reward }}</span></div>
          <div class="o-want"><span v-for="row in offer.rows" :key="row.variety" :class="'tag ' + row.variety">{{ row.want }} · {{ row.honey.toLowerCase() }}</span></div>
          <div class="o-gain">вместо {{ offer.market }} на рынке<template v-if="offer.hint"> · нужен улей этого сорта</template></div>
        </button>
      </template>
    </template>

    <h3 class="ribbon">Магазин</h3>
    <button
      v-for="item in items"
      :key="keyOf(item)"
      class="item"
      :class="{ active: activeKey === keyOf(item), glow: highlight === item.type && !item.disabled }"
      :disabled="item.disabled"
      :title="item.reason ?? ''"
      @click="emit('buy', item.type, item.variety)"
    >
      <span class="thumb" :class="item.variety"><img class="px" :src="ICON[item.type]" alt="" /></span>
      <span class="name">{{ item.label }}<small>{{ item.reason ?? item.note }}</small></span>
      <span class="price"><img class="px coin" :src="ICON.coin" alt="" />{{ item.price }}</span>
    </button>

    <section v-if="info" class="info">
      <h3 class="ribbon">{{ info.kind === 'slot' ? info.label : info.kind === 'plot' ? info.name : TITLES[info.kind] }}</h3>

      <template v-if="info.kind === 'hive'">
        <div v-if="info.varieties.length > 1" class="seg">
          <span class="seg-label">Сорт</span>
          <button v-for="v in info.varieties" :key="v" class="seg-btn" :class="[v, { on: info.variety === v }]" @click="emit('variety', info.id, v)">{{ vname(v) }}</button>
        </div>
        <p v-else class="row"><img class="px ic" :src="ICON.flower" alt="" />Сорт <b>{{ vname(info.variety) }}</b></p>
        <p class="row"><img class="px ic" :src="ICON.bee" alt="" />Пчёлы <b>{{ info.bees }}/{{ CONFIG.hiveMaxBees }}</b><span v-if="info.bees" class="dim"> · в работе {{ info.working }}</span></p>
        <p class="row"><img class="px ic" :src="ICON.hive" alt="" />Уровень <b>{{ info.level }}/{{ info.maxLevel }}</b></p>
        <p class="row"><img class="px ic" :src="ICON.nectar" alt="" />Нектар <b>{{ info.nectar }}/{{ info.nectarCap }}</b><span v-if="info.inFlight" class="dim"> +{{ info.inFlight }} в пути</span></p>
        <p class="row"><img class="px ic" :src="ICON.honey" alt="" />Мёд <b>{{ info.honey }}/{{ info.honeyCap }}</b></p>
        <p class="dim">Переработка: {{ info.speed }}</p>
        <p v-if="info.status" class="status">{{ info.status }}</p>
        <button v-if="info.harvest" class="btn-wood action" @click="emit('harvest', info.id)">Собрать мёд · {{ info.harvest }} баночек</button>
        <button v-if="info.upgradePrice !== null" class="btn-wood action" :disabled="coins < info.upgradePrice" title="Новый корпус: больше нектара и мёда, переработка быстрее" @click="emit('upgrade', info.id)">Надставка · {{ cost(info.upgradePrice, coins) }}</button>
        <button class="btn-wood action" :disabled="info.bees >= CONFIG.hiveMaxBees || coins < info.beePrice" @click="emit('buyBee', info.id)">{{ info.bees >= CONFIG.hiveMaxBees ? 'Улей полон' : `Купить пчелу · ${cost(info.beePrice, coins)}` }}</button>
      </template>

      <template v-else-if="info.kind === 'flower'">
        <p class="row"><img class="px ic" :src="ICON.flower" alt="" />Сорт <b>{{ vname(info.variety) }}</b></p>
        <p class="row"><img class="px ic" :src="ICON.nectar" alt="" />Запас <b>{{ info.nectar }}/{{ info.capacity }}</b></p>
        <p class="row"><img class="px ic" :src="ICON.bee" alt="" />Собирают <b>{{ info.busy }}/{{ CONFIG.flowerSlots }}</b></p>
        <p class="dim">Восстановление: {{ info.regen }}</p>
        <p v-if="info.water" class="row"><img class="px ic" :src="ICON.water" alt="" />Полит: ещё {{ info.water }} с — сбор ×2</p>
        <button class="btn-wood action" @click="emit('water', info.id)">{{ info.water ? 'Полить ещё' : 'Полить' }}</button>
      </template>

      <template v-else-if="info.kind === 'plot'">
        <p v-if="info.opens" class="row"><img class="px ic" :src="ICON.flower" alt="" />Откроет: <b>{{ info.opens }}</b></p>
        <p class="row"><img class="px ic" :src="ICON.hive" alt="" />Места: 4 улья, 8 грядок</p>
        <p v-if="!info.available" class="status">Сначала открой предыдущую поляну</p>
        <button class="btn-wood action" :disabled="!info.available || coins < info.price" @click="emit('unlock', info.id)">Открыть поляну · {{ cost(info.price, coins) }}</button>
      </template>

      <template v-else-if="info.kind === 'slot'">
        <div class="slot-preview"><img class="px" :src="ICON[info.type]" alt="" /></div>
        <template v-if="info.seeds.length">
          <button v-for="seed in info.seeds" :key="seed.variety" class="btn-wood action" :disabled="coins < seed.price" @click="emit('build', info.id, seed.variety)">Посадить: {{ vname(seed.variety).toLowerCase() }} · {{ cost(seed.price, coins) }}</button>
        </template>
        <template v-else>
          <p v-if="info.reason && coins >= info.price" class="status">{{ info.reason }}</p>
          <button class="btn-wood action" :disabled="info.reason !== null" @click="emit('build', info.id, undefined)">Построить · {{ cost(info.price, coins) }}</button>
        </template>
      </template>

      <template v-else>
        <p>{{ info.effect }}</p>
        <p class="dim">Статус: {{ info.status }}</p>
      </template>
    </section>
  </aside>
</template>

<style scoped>
.panel {
  width: 320px; padding: 14px 14px 18px; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 7px;
  background: var(--parchment); color: var(--ink);
  border-left: 6px solid var(--wood-dark); box-shadow: inset 2px 0 0 var(--wood), inset 4px 0 0 var(--parchment-dark);
}
.ribbon {
  margin: 2px -4px 4px; padding: 6px 12px; font-size: 19px; font-weight: 700; letter-spacing: 1px;
  color: var(--cream); background: var(--wood); border: 2px solid var(--wood-deep); border-radius: 6px;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.2); text-shadow: 0 2px 0 var(--wood-deep);
}
.item {
  display: flex; align-items: center; gap: 8px; text-align: left; padding: 6px 8px;
  background: var(--cream); border: 2px solid var(--parchment-dark); border-radius: 8px;
  box-shadow: 0 2px 0 var(--parchment-dark); font: inherit; color: inherit; cursor: pointer;
}
.item:hover:not(:disabled) { border-color: var(--honey); }
.item.active { border-color: var(--leaf); background: #e3efc8; }
.item:disabled { opacity: 0.55; cursor: default; }
.item:disabled .thumb img { filter: grayscale(0.8); }
.thumb { width: 48px; height: 48px; flex: none; display: flex; align-items: center; justify-content: center; background: #ead7a8; border-radius: 6px; }
.thumb img { max-width: 44px; max-height: 44px; }
.name { flex: 1; display: flex; flex-direction: column; font-weight: 700; font-size: 19px; line-height: 1.1; }
.name small { font-weight: 400; font-size: 14px; opacity: 0.75; margin-top: 2px; }
.price { display: flex; align-items: center; gap: 4px; font-weight: 700; font-size: 19px; color: var(--wood-dark); }
.coin { width: 18px; height: 18px; }
.info { margin-top: 8px; display: flex; flex-direction: column; gap: 2px; }
.info p { margin: 3px 0; font-size: 17px; }
.row { display: flex; align-items: center; gap: 6px; }
.row b { margin-left: auto; }
.ic { width: 20px; height: 20px; }
.dim { opacity: 0.7; font-size: 15px !important; }
.status { color: var(--red); font-weight: 700; }
.slot-preview { display: flex; justify-content: center; padding: 6px; background: #ead7a8; border-radius: 8px; }
.slot-preview img { height: 64px; }
.action { display: block; width: 100%; margin-top: 8px; padding: 8px; font-size: 17px; }
/* пиксельный шрифт — заголовки разделов и цены; названия и пояснения — читаемым Nunito */
.ribbon, .price { font-family: var(--font-pixel); font-weight: 400; font-synthesis: none; }
.name { font-weight: 800; }
.row b { font-weight: 800; }
/* заказы */
/* карточка заказа — width 100% вместе с рамкой и отступами, иначе вылезает вправо и даёт горизонтальный скролл */
.order, .small { box-sizing: border-box; }
.o-head > *, .o-row > * { min-width: 0; }
.order { display: block; width: 100%; text-align: left; padding: 8px 10px; background: var(--cream); border: 2px solid var(--parchment-dark); border-radius: 8px; box-shadow: 0 2px 0 var(--parchment-dark); font: inherit; color: inherit; }
button.order { cursor: pointer; }
button.order:hover { border-color: var(--honey); }
.order.active { border-color: var(--wood); }
.order.ready { border-color: var(--leaf); animation: glow 1.2s ease-in-out infinite; }
.o-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.o-who { font-weight: 800; font-size: 16px; }
.o-reward { display: flex; align-items: center; gap: 4px; font-family: var(--font-pixel); font-size: 18px; color: var(--wood-dark); }
.o-row { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 14px; }
.o-honey { flex: 0 0 120px; }
.o-bar { position: relative; flex: 1; height: 16px; background: var(--parchment-dark); border: 2px solid var(--wood-dark); border-radius: 4px; overflow: hidden; }
.o-bar i { position: absolute; inset: 0 auto 0 0; background: var(--honey); }
.o-bar b { position: relative; display: block; text-align: center; font-size: 11px; line-height: 12px; }
.o-want { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.o-gain { margin-top: 4px; font-size: 13px; opacity: 0.65; }
.tag { padding: 1px 7px; border-radius: 999px; font-size: 13px; background: #f3e3b0; }
/* цвет сорта: клевер — медовый, лаванда — сиреневый, гречиха — тёмно-янтарный */
.tag.lavender, .o-bar i.lavender, .seg-btn.lavender.on { background: #d8c3f2; }
.tag.buckwheat, .o-bar i.buckwheat, .seg-btn.buckwheat.on { background: #e2b48a; }
.o-bar i.lavender { background: #b48ee0; }
.o-bar i.buckwheat { background: #c98a4f; }
.thumb.lavender { background: #e3d3f5; }
.thumb.buckwheat { background: #efd2b5; }
.small { display: block; width: 100%; margin-top: 6px; padding: 4px; font-size: 13px; }
/* выбор сорта улья */
.seg { display: flex; align-items: center; gap: 4px; margin: 4px 0; }
.seg-label { margin-right: 4px; font-size: 15px; }
.seg-btn { flex: 1; padding: 5px 4px; font: inherit; font-size: 14px; font-weight: 800; border: 2px solid var(--wood-dark); border-radius: 6px; background: var(--cream); cursor: pointer; }
.seg-btn.on { background: #f6d77c; box-shadow: inset 0 2px 0 rgba(0, 0, 0, 0.12); }
</style>
