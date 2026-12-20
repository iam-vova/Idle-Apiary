<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'

defineProps<{
  /** Сколько построек по карману — число на кнопке. */
  builds: number
  /** Сколько улучшений по карману; null — улучшений ещё нет (до второго улья), кнопки нет. */
  upgrades: number | null
  /** Какой раздел магазина открыт сейчас; null — магазин закрыт. */
  active: 'build' | 'upgrades' | null
  /** Обучение подсвечивает вход в магазин. */
  hint: boolean
  disabled: boolean
  /** Банка прошла отметку: счётчики на кнопках коротко подсвечиваются — открылось новое. */
  glow?: boolean
}>()
defineEmits<{ open: [tab: 'build' | 'upgrades'] }>()
const { t } = useLocale()
</script>

<template>
  <!-- Вход в магазин — шапка правого сайдбара, где магазин и открывается: мышь не ходит через весь экран. -->
  <nav
    class="shop-bar"
    :class="{ 'shop-bar--glow': glow, 'shop-bar--open': active }"
    :aria-label="t('hud.shopBar.aria')"
  >
    <button
      class="game-button game-button--pill shop-bar__button"
      :class="{ 'game-button--hint': hint, 'shop-bar__button--active': active === 'build' }"
      :aria-pressed="active === 'build'"
      :disabled="disabled"
      @click="$emit('open', 'build')"
    >
      <i class="game-icon game-icon--shop" aria-hidden="true"></i>
      {{ t('hud.shopBar.builds') }}
      <span v-if="builds" class="game-button__badge" :aria-label="t('hud.shopBar.buildsBadge', { n: String(builds) })">
        {{ builds }}
      </span>
    </button>
    <button
      v-if="upgrades !== null"
      class="game-button game-button--pill shop-bar__button"
      :class="{ 'shop-bar__button--active': active === 'upgrades' }"
      :aria-pressed="active === 'upgrades'"
      :disabled="disabled"
      @click="$emit('open', 'upgrades')"
    >
      <i class="game-icon game-icon--box" aria-hidden="true"></i>
      {{ t('hud.shopBar.upgrades') }}
      <span
        v-if="upgrades"
        class="game-button__badge"
        :aria-label="t('hud.shopBar.upgradesBadge', { n: String(upgrades) })"
      >
        {{ upgrades }}
      </span>
    </button>
  </nav>
</template>

<style lang="scss" src="./styles/component.scss"></style>
