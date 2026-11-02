<script setup lang="ts">
import { CONFIG } from '../game/config'
import type { ShopItem, SelectionInfo } from './describe'

defineProps<{ items: ShopItem[]; info: SelectionInfo | null; activeType: string | null; highlight: string | null; coins: number }>()
const emit = defineEmits<{
  buy: [type: ShopItem['type']]
  buyBee: [hiveId: number]
  move: [id: number]
  unlock: [plotId: string]
  harvest: [hiveId: number]
  water: [flowerId: number]
  upgrade: [hiveId: number]
}>()

const TITLES: Record<SelectionInfo['kind'], string> = {
  hive: 'Улей', flower: 'Цветник', extractor: 'Медогонка', shop: 'Торговая лавка', plot: 'Закрытый участок',
}
</script>

<template>
  <aside class="panel">
    <h3>Магазин</h3>
    <button
      v-for="item in items"
      :key="item.type"
      class="item"
      :class="{ active: activeType === item.type, glow: highlight === item.type }"
      :disabled="item.disabled"
      :title="item.reason ?? ''"
      @click="emit('buy', item.type)"
    >
      <span class="name">{{ item.label }}<small>{{ item.reason ?? item.note }}</small></span>
      <span class="price">{{ item.price }}</span>
    </button>

    <section v-if="info" class="info">
      <h3>{{ TITLES[info.kind] }}</h3>

      <template v-if="info.kind === 'hive'">
        <p>Пчёлы: <b>{{ info.bees }}/{{ CONFIG.hiveMaxBees }}</b><span v-if="info.bees"> · в работе {{ info.working }}</span></p>
        <p>Уровень: <b>{{ info.level }}/{{ info.maxLevel }}</b></p>
        <p>Нектар: <b>{{ info.nectar }}/{{ info.nectarCap }}</b><span v-if="info.inFlight"> (+{{ info.inFlight }} в пути)</span></p>
        <p>Мёд: <b>{{ info.honey }}/{{ info.honeyCap }}</b></p>
        <p>Переработка: {{ info.speed }}</p>
        <p v-if="info.status" class="status">{{ info.status }}</p>
        <button v-if="info.harvest" class="action" @click="emit('harvest', info.id)">Собрать мёд · +{{ info.harvest }}</button>
        <button v-if="info.upgradePrice !== null" class="action" :disabled="coins < info.upgradePrice" title="Новый корпус: +15 нектара, +15 мёда, переработка быстрее" @click="emit('upgrade', info.id)">Надставка · {{ info.upgradePrice }}</button>
        <button class="action" :disabled="info.bees >= CONFIG.hiveMaxBees" @click="emit('buyBee', info.id)">Купить пчелу · {{ info.beePrice }}</button>
        <button class="action" @click="emit('move', info.id)">Переместить</button>
      </template>

      <template v-else-if="info.kind === 'flower'">
        <p>Запас: <b>{{ info.nectar }}/{{ CONFIG.flowerCapacity }}</b></p>
        <p>Собирают: <b>{{ info.busy }}/{{ CONFIG.flowerSlots }}</b></p>
        <p>Восстановление: {{ info.regen }}</p>
        <p v-if="info.water">Полит: ещё {{ info.water }} с — сбор вдвое быстрее</p>
        <button class="action" @click="emit('water', info.id)">{{ info.water ? 'Полить ещё' : 'Полить' }}</button>
        <button class="action" @click="emit('move', info.id)">Переместить</button>
      </template>

      <template v-else-if="info.kind === 'plot'">
        <p>Стоимость: <b>{{ info.price }}</b></p>
        <p v-if="!info.available" class="status">Можно купить только соседний участок</p>
        <button class="action" :disabled="!info.available" @click="emit('unlock', info.id)">Купить участок</button>
      </template>

      <template v-else>
        <p>{{ info.effect }}</p>
        <p>Статус: {{ info.status }}</p>
        <button class="action" @click="emit('move', info.id)">Переместить</button>
      </template>
    </section>
  </aside>
</template>

<style scoped>
.panel { width: 250px; padding: 12px; background: #fdf6e3; color: #2b1d14; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
h3 { margin: 4px 0; font-size: 14px; color: #2f5d2f; letter-spacing: 1px; text-transform: uppercase; }
.item { display: flex; justify-content: space-between; align-items: center; gap: 8px; text-align: left; padding: 8px 10px; border: 2px solid transparent; border-radius: 6px; background: #efe4c8; font: inherit; color: inherit; cursor: pointer; }
.item:hover:not(:disabled) { border-color: #c06a1e; }
.glow { animation: glow 1.2s ease-in-out infinite; }
@keyframes glow { 50% { box-shadow: 0 0 0 4px #ffcc33; } }
.item.active { border-color: #2f5d2f; background: #dcebc6; }
.item:disabled { opacity: 0.5; cursor: default; }
.name { display: flex; flex-direction: column; font-weight: bold; }
.name small { font-weight: normal; font-size: 11px; opacity: 0.75; }
.price { font-weight: bold; color: #8b5a2b; }
.info { margin-top: 10px; border-top: 2px dashed #d8c9a3; padding-top: 6px; }
.info p { margin: 4px 0; font-size: 13px; }
.status { color: #a8302c; font-weight: bold; }
.action { display: block; width: 100%; margin-top: 6px; padding: 7px; border: 2px solid #2b1d14; border-radius: 6px; background: #f0a020; font: inherit; font-weight: bold; cursor: pointer; }
.action:disabled { opacity: 0.5; cursor: default; }
</style>
