<script setup lang="ts">
import { FLOWER_ICON, ICON } from '../../assets/icons'
import type { ShopItem } from '../../view-models/shop'

// Строка магазина: картинка, название, что даст покупка (или почему недоступна), цена.

defineProps<{ item: ShopItem; active: boolean; highlighted: boolean }>()
const emit = defineEmits<{ buy: [] }>()
</script>

<template>
  <button
    class="shop-item"
    :class="{ 'shop-item--active': active, 'shop-item--highlighted': highlighted }"
    :disabled="item.disabled"
    :title="item.reason ?? ''"
    @click="emit('buy')"
  >
    <span class="shop-item__thumb" :class="item.variety && `shop-item__thumb--${item.variety}`"><img class="shop-item__image pixel-img" :src="item.type === 'flower' ? FLOWER_ICON[item.variety ?? 'clover'] : ICON[item.type]" alt="" /></span>
    <span class="shop-item__name">{{ item.label }}<small class="shop-item__note">{{ item.reason ?? item.note }}</small></span>
    <span class="shop-item__price"><img class="shop-item__coin pixel-img" :src="ICON.coin" alt="" />{{ item.price }}</span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
