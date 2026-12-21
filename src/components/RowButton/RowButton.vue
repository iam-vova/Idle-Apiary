<script setup lang="ts">
import { coins } from '../../view-models/blender-farm'
// Булевы пропсы Vue без значения по умолчанию превращаются в false: цену показываем, пока её явно не скрыли.
withDefaults(
  defineProps<{
    title: string
    /** Пояснение; несколько характеристик — через перевод строки, каждая на своей строке. */
    text: string
    /** Цена в монетах; `null` — покупать больше нечего, вместо цены галочка. */
    price: number | null
    /** Скрыть блок цены, когда покупка недоступна по другому условию. */
    showPrice?: boolean
    /** Красная подпись, например «Не хватает 5 монет». */
    warning?: string
    picked?: boolean
    /** Подсветка обучения. */
    hint?: boolean
    /** Закрыто до главы или отметки цели: вместо цены замок. */
    locked?: boolean
  }>(),
  { showPrice: true },
)
</script>

<template>
  <button class="row-button game-button" :class="{ 'row-button--picked': picked, 'game-button--hint': hint }">
    <slot />
    <span class="row-button__text">
      <b>{{ title }}</b>
      <small>
        <slot name="text">
          <span v-for="line in text.split('\n')" :key="line">{{ line }}</span>
        </slot>
      </small>
      <em v-if="warning">{{ warning }}</em>
    </span>
    <span v-if="showPrice !== false" class="row-button__price">
      <i v-if="locked" class="game-icon game-icon--lock" aria-hidden="true"></i>
      <template v-else-if="price !== null">
        <i class="game-icon game-icon--coin" aria-hidden="true"></i>
        {{ coins(price) }}
      </template>
      <i v-else class="game-icon game-icon--check" aria-hidden="true"></i>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
