<script setup lang="ts">
import type { Variety } from '../../game/model/config'
import type { OrderView } from '../../view-models/orders'
import type { SelectionInfo as Info } from '../../view-models/selection'
import type { ShopItem as Item } from '../../view-models/shop'
import OrderCard from '../OrderCard/OrderCard.vue'
import SelectionInfo from '../SelectionInfo/SelectionInfo.vue'
import ShopItem from '../ShopItem/ShopItem.vue'

// Правая панель: сверху задание и подсказка (слот top), под ними выбранный объект, ниже прокручиваются заказы и магазин.
// Двор целиком на экране, поэтому карточки не лежат поверх карты.
// Сама ничего не решает — передаёт действия наверх.

defineProps<{
  items: Item[]; info: Info | null; activeKey: string | null; highlight: string | null; coins: number
  orders: { active: OrderView | null; offers: OrderView[] }; ordersOpen: boolean
}>()
const emit = defineEmits<{
  buy: [type: Item['type'], variety: Variety | undefined]
  buyBee: [hiveId: number]
  build: [slotId: string, variety: Variety | undefined]
  unlock: [plotId: string]
  harvest: [hiveId: number]
  water: [flowerId: number]
  upgrade: [hiveId: number]
  upgradeBed: [flowerId: number]
  variety: [hiveId: number, variety: Variety]
  accept: [orderId: number]
  ship: []
  cancel: []
  deselect: []
}>()

const keyOf = (item: Item) => item.type + (item.variety ?? '')
</script>

<template>
  <aside class="side-panel">
    <div v-if="$slots.top" class="side-panel__top"><slot name="top" /></div>
    <SelectionInfo
      v-if="info" class="side-panel__selection" :info="info" :coins="coins"
      @buy-bee="(id) => emit('buyBee', id)" @build="(id, v) => emit('build', id, v)" @unlock="(id) => emit('unlock', id)"
      @harvest="(id) => emit('harvest', id)" @water="(id) => emit('water', id)" @upgrade="(id) => emit('upgrade', id)" @upgrade-bed="(id) => emit('upgradeBed', id)"
      @variety="(id, v) => emit('variety', id, v)" @close="emit('deselect')"
    />
    <div class="side-panel__scroll">
      <template v-if="ordersOpen">
        <h3 class="side-panel__title ribbon">Заказы</h3>
        <OrderCard v-if="orders.active" :order="orders.active" active @ship="emit('ship')" @cancel="emit('cancel')" />
        <template v-else>
          <p class="side-panel__note">Возьми заказ: за мёд заплатят больше рынка</p>
          <OrderCard v-for="offer in orders.offers" :key="offer.id" :order="offer" :active="false" @accept="(id) => emit('accept', id)" />
        </template>
      </template>

      <h3 class="side-panel__title ribbon">Магазин</h3>
      <ShopItem
        v-for="item in items" :key="keyOf(item)" :item="item"
        :active="activeKey === keyOf(item)" :highlighted="highlight === item.type"
        @buy="emit('buy', item.type, item.variety)"
      />
    </div>
  </aside>
</template>

<style lang="scss" src="./styles/component.scss"></style>
