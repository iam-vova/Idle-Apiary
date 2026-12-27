<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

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
    <GameButton
      pill
      :hint="hint"
      :badge="builds"
      :badge-label="t('hud.shopBar.buildsBadge', { n: String(builds) })"
      class="shop-bar__button"
      :class="{ 'shop-bar__button--active': active === 'build' }"
      :aria-pressed="active === 'build'"
      :disabled="disabled"
      @click="$emit('open', 'build')"
    >
      <GameIcon name="shop" />
      <span class="shop-bar__label">{{ t('hud.shopBar.builds') }}</span>
    </GameButton>
    <GameButton
      v-if="upgrades !== null"
      pill
      :badge="upgrades"
      :badge-label="t('hud.shopBar.upgradesBadge', { n: String(upgrades) })"
      class="shop-bar__button"
      :class="{ 'shop-bar__button--active': active === 'upgrades' }"
      :aria-pressed="active === 'upgrades'"
      :disabled="disabled"
      @click="$emit('open', 'upgrades')"
    >
      <GameIcon name="box" />
      <span class="shop-bar__label">{{ t('hud.shopBar.upgrades') }}</span>
    </GameButton>
  </nav>
</template>

<style lang="scss" src="./styles/component.scss"></style>
