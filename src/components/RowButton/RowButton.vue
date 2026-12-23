<script setup lang="ts">
import type { StatChip } from '../../view-models/upgrade-offers'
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
    /** Характеристики со значками (как в магазине) — вместо text, строкой на каждую. */
    chips?: StatChip[]
  }>(),
  { showPrice: true },
)
</script>

<template>
  <button
    class="row-button game-button"
    :class="{ 'row-button--picked': picked, 'game-button--hint': hint, 'row-button--chips': chips?.length }"
  >
    <slot />
    <span class="row-button__text">
      <b>{{ title }}</b>
      <small>
        <slot name="text">
          <template v-if="chips?.length">
            <span v-for="chip in chips" :key="chip.title" class="row-button__chip">
              <i class="game-icon" :class="`game-icon--${chip.icon}`" aria-hidden="true"></i>
              <span class="row-button__chip-name">{{ chip.name }}</span>
              <span class="row-button__chip-value">
                {{ chip.from }} →
                <strong>{{ chip.to }}</strong>
              </span>
            </span>
          </template>
          <template v-else>
            <span v-for="line in text.split('\n')" :key="line">{{ line }}</span>
          </template>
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
