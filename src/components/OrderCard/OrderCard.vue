<script setup lang="ts">
import { ICON } from '../../assets/icons'
import type { OrderView } from '../../view-models/orders'

// Карточка заказа. Предложение — кнопка «взять»; принятый заказ — прогресс по сортам, «Отправить» / «Отказаться».

defineProps<{ order: OrderView; active: boolean }>()
const emit = defineEmits<{ accept: [orderId: number]; ship: []; cancel: [] }>()
</script>

<template>
  <div v-if="active" class="order-card order-card--active" :class="{ 'order-card--ready': order.ready, 'order-card--generous': order.generous }">
    <span v-if="order.generous" class="order-card__badge">Щедрый заказ · почти ×2 к рынку</span>
    <div class="order-card__head">
      <span class="order-card__customer">{{ order.customer }}</span>
      <span class="order-card__reward"><img class="order-card__coin pixel-img" :src="ICON.coin" alt="" />{{ order.reward }}</span>
    </div>
    <div v-for="row in order.rows" :key="row.variety" class="order-card__row">
      <span class="order-card__honey">{{ row.honey }}</span>
      <span class="order-card__bar">
        <i class="order-card__bar-fill" :class="`order-card__bar-fill--${row.variety}`" :style="{ width: (100 * row.got) / row.want + '%' }" />
        <b class="order-card__bar-text">{{ row.got }} / {{ row.want }}</b>
      </span>
    </div>
    <button v-if="order.ready" class="order-card__ship wood-button wood-button--wide" @click="emit('ship')">Отправить · +{{ order.reward }}</button>
    <template v-else>
      <p v-if="order.hint" class="order-card__warning">{{ order.hint }}</p>
      <p class="order-card__note">Собранный мёд этих сортов идёт сюда. На рынке это стоило бы {{ order.market }}</p>
      <button class="order-card__cancel wood-button wood-button--plain" @click="emit('cancel')">Отказаться (собранное — на рынок)</button>
    </template>
  </div>

  <button v-else class="order-card order-card--offer" :class="{ 'order-card--generous': order.generous }" @click="emit('accept', order.id)">
    <span v-if="order.generous" class="order-card__badge">Щедрый заказ · почти ×2 к рынку</span>
    <div class="order-card__head">
      <span class="order-card__customer">{{ order.customer }}</span>
      <span class="order-card__reward"><img class="order-card__coin pixel-img" :src="ICON.coin" alt="" />{{ order.reward }}</span>
    </div>
    <div class="order-card__wants">
      <span v-for="row in order.rows" :key="row.variety" class="order-card__tag" :class="`order-card__tag--${row.variety}`">{{ row.want }} · {{ row.honey.toLowerCase() }}</span>
    </div>
    <div class="order-card__gain">вместо {{ order.market }} на рынке<template v-if="order.hint"> · нужен улей этого сорта</template></div>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
