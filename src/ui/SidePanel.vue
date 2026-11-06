<script setup lang="ts">
import { CONFIG } from '../game/config'
import type { ShopItem, SelectionInfo } from './describe'
import { ICON } from './icons'

defineProps<{ items: ShopItem[]; info: SelectionInfo | null; activeType: string | null; highlight: string | null; coins: number }>()
const emit = defineEmits<{
  buy: [type: ShopItem['type']]
  buyBee: [hiveId: number]
  build: [slotId: string]
  unlock: [plotId: string]
  harvest: [hiveId: number]
  water: [flowerId: number]
  upgrade: [hiveId: number]
}>()

/** Подпись цены на кнопке: если монет не хватает — сколько ещё накопить (кнопка при этом неактивна). */
const cost = (price: number, coins: number) => (coins < price ? `${price} (ещё ${price - coins})` : `${price}`)

const TITLES: Record<SelectionInfo['kind'], string> = {
  hive: 'Улей', flower: 'Цветник', extractor: 'Медогонка', shop: 'Торговая лавка', plot: 'Новая поляна', slot: 'Пустое место',
}
</script>

<template>
  <aside class="panel">
    <h3 class="ribbon">Магазин</h3>
    <button
      v-for="item in items"
      :key="item.type"
      class="item"
      :class="{ active: activeType === item.type, glow: highlight === item.type }"
      :disabled="item.disabled"
      :title="item.reason ?? ''"
      @click="emit('buy', item.type)"
    >
      <span class="thumb"><img class="px" :src="ICON[item.type]" alt="" /></span>
      <span class="name">{{ item.label }}<small>{{ item.reason ?? item.note }}</small></span>
      <span class="price"><img class="px coin" :src="ICON.coin" alt="" />{{ item.price }}</span>
    </button>

    <section v-if="info" class="info">
      <h3 class="ribbon">{{ info.kind === 'slot' ? info.label : info.kind === 'plot' ? info.name : TITLES[info.kind] }}</h3>

      <template v-if="info.kind === 'hive'">
        <p class="row"><img class="px ic" :src="ICON.bee" alt="" />Пчёлы <b>{{ info.bees }}/{{ CONFIG.hiveMaxBees }}</b><span v-if="info.bees" class="dim"> · в работе {{ info.working }}</span></p>
        <p class="row"><img class="px ic" :src="ICON.hive" alt="" />Уровень <b>{{ info.level }}/{{ info.maxLevel }}</b></p>
        <p class="row"><img class="px ic" :src="ICON.nectar" alt="" />Нектар <b>{{ info.nectar }}/{{ info.nectarCap }}</b><span v-if="info.inFlight" class="dim"> +{{ info.inFlight }} в пути</span></p>
        <p class="row"><img class="px ic" :src="ICON.honey" alt="" />Мёд <b>{{ info.honey }}/{{ info.honeyCap }}</b></p>
        <p class="dim">Переработка: {{ info.speed }}</p>
        <p v-if="info.status" class="status">{{ info.status }}</p>
        <button v-if="info.harvest" class="btn-wood action" @click="emit('harvest', info.id)">Собрать мёд · +{{ info.harvest }}</button>
        <button v-if="info.upgradePrice !== null" class="btn-wood action" :disabled="coins < info.upgradePrice" title="Новый корпус: больше нектара и мёда, переработка быстрее" @click="emit('upgrade', info.id)">Надставка · {{ cost(info.upgradePrice, coins) }}</button>
        <button class="btn-wood action" :disabled="info.bees >= CONFIG.hiveMaxBees || coins < info.beePrice" @click="emit('buyBee', info.id)">{{ info.bees >= CONFIG.hiveMaxBees ? 'Улей полон' : `Купить пчелу · ${cost(info.beePrice, coins)}` }}</button>
      </template>

      <template v-else-if="info.kind === 'flower'">
        <p class="row"><img class="px ic" :src="ICON.nectar" alt="" />Запас <b>{{ info.nectar }}/{{ CONFIG.flowerCapacity }}</b></p>
        <p class="row"><img class="px ic" :src="ICON.bee" alt="" />Собирают <b>{{ info.busy }}/{{ CONFIG.flowerSlots }}</b></p>
        <p class="dim">Восстановление: {{ info.regen }}</p>
        <p v-if="info.water" class="row"><img class="px ic" :src="ICON.water" alt="" />Полит: ещё {{ info.water }} с — сбор ×2</p>
        <button class="btn-wood action" @click="emit('water', info.id)">{{ info.water ? 'Полить ещё' : 'Полить' }}</button>
      </template>

      <template v-else-if="info.kind === 'plot'">
        <p class="row"><img class="px ic" :src="ICON.coin" alt="" />Стоимость <b>{{ info.price }}</b></p>
        <p v-if="!info.available" class="status">Сначала открой предыдущую поляну</p>
        <button class="btn-wood action" :disabled="!info.available || coins < info.price" @click="emit('unlock', info.id)">Открыть поляну · {{ cost(info.price, coins) }}</button>
      </template>

      <template v-else-if="info.kind === 'slot'">
        <div class="slot-preview"><img class="px" :src="ICON[info.type]" alt="" /></div>
        <p v-if="info.reason && coins >= info.price" class="status">{{ info.reason }}</p>
        <button class="btn-wood action" :disabled="info.reason !== null" @click="emit('build', info.id)">Построить · {{ cost(info.price, coins) }}</button>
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
  width: 320px; padding: 14px 14px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 7px;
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
.glow { animation: glow 1.2s ease-in-out infinite; }
@keyframes glow { 50% { box-shadow: 0 0 0 4px var(--gold); } }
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
</style>
