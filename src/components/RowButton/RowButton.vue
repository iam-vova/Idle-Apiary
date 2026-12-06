<script setup lang="ts">
// Булевы пропсы Vue без значения по умолчанию превращаются в false: цену показываем, пока её явно не скрыли.
withDefaults(
  defineProps<{
    title: string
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
  }>(),
  { showPrice: true },
)
</script>

<template>
  <button class="row-button game-button" :class="{ 'row-button--picked': picked, 'game-button--hint': hint }">
    <slot />
    <span class="row-button__text">
      <b>{{ title }}</b>
      <small>{{ text }}</small>
      <em v-if="warning">{{ warning }}</em>
    </span>
    <span v-if="showPrice !== false" class="row-button__price">
      <template v-if="price !== null">
        <i class="game-icon game-icon--coin" aria-hidden="true"></i>
        {{ price }}
      </template>
      <i v-else class="game-icon game-icon--check" aria-hidden="true"></i>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
