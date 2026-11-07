<script setup lang="ts">
import { ICON } from '../../assets/icons'
import { CONFIG, type Variety } from '../../game/model/config'
import type { SelectionInfo } from '../../view-models/selection'

// Панель выбранного: улей (сорт, пчёлы, склады, кнопки), грядка, закрытая поляна, пустое место, медогонка или лавка.

defineProps<{ info: SelectionInfo; coins: number }>()
const emit = defineEmits<{
  buyBee: [hiveId: number]
  build: [slotId: string, variety: Variety | undefined]
  unlock: [plotId: string]
  harvest: [hiveId: number]
  water: [flowerId: number]
  upgrade: [hiveId: number]
  upgradeBed: [flowerId: number]
  variety: [hiveId: number, variety: Variety]
  close: []
}>()

/** Подпись цены на кнопке: если монет не хватает — сколько ещё накопить (кнопка при этом неактивна). */
const cost = (price: number, coins: number) => (coins < price ? `${price} (ещё ${price - coins})` : `${price}`)
const vname = (v: Variety) => CONFIG.varieties[v].name

const TITLES: Record<SelectionInfo['kind'], string> = {
  hive: 'Улей', flower: 'Грядка', extractor: 'Медогонка', shop: 'Торговая лавка', plot: 'Новая поляна', slot: 'Пустое место',
}
</script>

<template>
  <section class="selection-info">
    <h3 class="selection-info__title ribbon">
      {{ info.kind === 'slot' ? info.label : info.kind === 'plot' ? info.name : TITLES[info.kind] }}
      <button class="selection-info__close" title="Снять выбор (Esc)" @click="emit('close')">×</button>
    </h3>

    <template v-if="info.kind === 'hive'">
      <div v-if="info.varieties.length > 1" class="variety-switch">
        <span class="variety-switch__label">Сорт</span>
        <button
          v-for="v in info.varieties" :key="v"
          class="variety-switch__option" :class="[`variety-switch__option--${v}`, { 'variety-switch__option--selected': info.variety === v }]"
          @click="emit('variety', info.id, v)"
        >{{ vname(v) }}</button>
      </div>
      <p v-else class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.flower" alt="" />Сорт <b class="selection-info__value">{{ vname(info.variety) }}</b></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.bee" alt="" />Пчёлы <b class="selection-info__value">{{ info.bees }}/{{ info.maxBees }}</b><span v-if="info.bees" class="selection-info__note"> · в работе {{ info.working }}</span></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.hive" alt="" />Уровень <b class="selection-info__value">{{ info.level }}/{{ info.maxLevel }}</b></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.nectar" alt="" />Нектар <b class="selection-info__value">{{ info.nectar }}/{{ info.nectarCap }}</b><span v-if="info.inFlight" class="selection-info__note"> +{{ info.inFlight }} в пути</span></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.honey" alt="" />Мёд <b class="selection-info__value">{{ info.honey }}/{{ info.honeyCap }}</b></p>
      <div class="hive-flow">
        <div class="hive-flow__head">Темп: <b class="hive-flow__rate">≈ {{ info.honeyPerMin }} мёда/мин</b></div>
        <div v-for="row in info.flow" :key="row.limit" class="hive-flow__row" :class="{ 'hive-flow__row--limit': row.limit === info.limit }">
          <span class="hive-flow__label">{{ row.label }}</span>
          <span class="hive-flow__bar"><i class="hive-flow__fill" :style="{ width: (100 * row.value) / Math.max(1, ...info.flow.map((f) => f.value)) + '%' }" /></span>
          <span class="hive-flow__value">{{ row.value }}</span>
        </div>
        <div class="hive-flow__note">нектара в минуту · {{ info.speed }}</div>
        <div class="hive-flow__advice">{{ info.advice }}</div>
      </div>
      <p v-if="info.status" class="selection-info__warning">{{ info.status }}</p>
      <button v-if="info.harvest" class="wood-button wood-button--wide" @click="emit('harvest', info.id)">Собрать мёд · {{ info.harvest }} баночек</button>
      <button v-if="info.upgradePrice !== null" class="wood-button wood-button--wide" :disabled="coins < info.upgradePrice" title="Новый корпус: больше места для пчёл, нектара и мёда, переработка быстрее" @click="emit('upgrade', info.id)">Надставка · {{ cost(info.upgradePrice, coins) }}</button>
      <button class="wood-button wood-button--wide" :disabled="info.bees >= info.maxBees || coins < info.beePrice" @click="emit('buyBee', info.id)">{{ info.bees >= info.maxBees ? 'Улей полон — нужна надставка' : `Купить пчелу · ${cost(info.beePrice, coins)}` }}</button>
    </template>

    <template v-else-if="info.kind === 'flower'">
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.flower" alt="" />Сорт <b class="selection-info__value">{{ vname(info.variety) }}</b></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.nectar" alt="" />Запас <b class="selection-info__value">{{ info.nectar }}/{{ info.capacity }}</b></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.bee" alt="" />Собирают <b class="selection-info__value">{{ info.busy }}/{{ info.slots }}</b></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.flower" alt="" />Уход <b class="selection-info__value">{{ info.level }}/{{ info.maxLevel }}</b></p>
      <p class="selection-info__note">Восстановление: {{ info.regen }}</p>
      <p v-if="info.water" class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.water" alt="" />Полит: ещё {{ info.water }} с — сбор ×2</p>
      <button v-if="info.upgradePrice !== null" class="wood-button wood-button--wide" :disabled="coins < info.upgradePrice" title="Удобрить: больше нектара, восстанавливается быстрее, собирать может на одну пчелу больше" @click="emit('upgradeBed', info.id)">Удобрить · {{ cost(info.upgradePrice, coins) }}</button>
      <button class="wood-button wood-button--wide" :disabled="info.water > 0" @click="emit('water', info.id)">{{ info.water ? `Полить через ${info.water} с` : 'Полить' }}</button>
    </template>

    <template v-else-if="info.kind === 'plot'">
      <p v-if="info.opens" class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.flower" alt="" />Откроет: <b class="selection-info__value">{{ info.opens }}</b></p>
      <p class="selection-info__row"><img class="selection-info__icon pixel-img" :src="ICON.hive" alt="" />Места: 4 улья, 8 грядок</p>
      <p v-if="!info.available" class="selection-info__warning">Сначала открой предыдущую поляну</p>
      <button class="wood-button wood-button--wide" :disabled="!info.available || coins < info.price" @click="emit('unlock', info.id)">Открыть поляну · {{ cost(info.price, coins) }}</button>
    </template>

    <template v-else-if="info.kind === 'slot'">
      <div class="selection-info__preview"><img class="selection-info__preview-image pixel-img" :src="ICON[info.type]" alt="" /></div>
      <template v-if="info.seeds.length">
        <button v-for="seed in info.seeds" :key="seed.variety" class="wood-button wood-button--wide" :disabled="coins < seed.price" @click="emit('build', info.id, seed.variety)">Посадить: {{ vname(seed.variety).toLowerCase() }} · {{ cost(seed.price, coins) }}</button>
      </template>
      <template v-else>
        <p v-if="info.reason && coins >= info.price" class="selection-info__warning">{{ info.reason }}</p>
        <button class="wood-button wood-button--wide" :disabled="info.reason !== null" @click="emit('build', info.id, undefined)">Построить · {{ cost(info.price, coins) }}</button>
      </template>
    </template>

    <template v-else>
      <p class="selection-info__text">{{ info.effect }}</p>
      <p class="selection-info__note">Статус: {{ info.status }}</p>
    </template>
  </section>
</template>

<style lang="scss" src="./styles/component.scss"></style>
