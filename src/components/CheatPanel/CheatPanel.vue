<script setup lang="ts">
// Читы для локальной разработки: монеты, мёд, полив, переход к следующей главе, начало любой главы с прокачанным
// хозяйством, котик, мини-игра медогонки и скорость игрового времени.
// Отдельное окошко под кнопкой с жуком в верхнем углу; в сборку не попадает.
export type Cheat =
  | 'coins100'
  | 'coins1000'
  | 'honey'
  | 'water'
  | 'chapter'
  | 'chapter2'
  | 'chapter3'
  | 'chapter4'
  | 'chapter5'
  | 'chapter6'
  | 'cat'
  | 'swarm'
  | 'comb'
  | 'golden'
  | 'crank'
  | 'wax'
  | 'buyer'
  | 'party'
  | 'partyIntro'
  | 'nearEnd'
  | 'wipe'

import { useLocale } from '../../composables/useLocale'

defineEmits<{ cheat: [kind: Cheat]; close: [] }>()
const speed = defineModel<number>('speed', { required: true })
const SPEEDS = [1, 5, 20]
/** Начать главу с нуля: хозяйство — как у игрока, прошедшего прошлые главы. */
const STARTS = [2, 3, 4, 5, 6] as const
const { t } = useLocale()
</script>

<template>
  <div class="cheat-panel" role="dialog" :aria-label="t('misc.cheats.title')">
    <header class="cheat-panel__head">
      <h3 class="game-panel__label">{{ t('misc.cheats.heading') }}</h3>
      <button class="game-button game-button--close" :aria-label="t('common.close')" @click="$emit('close')">
        <i class="game-icon game-icon--close" aria-hidden="true"></i>
      </button>
    </header>
    <div class="cheat-panel__row">
      <button class="game-button game-button--plain" @click="$emit('cheat', 'coins100')">
        {{ t('misc.cheats.coins100') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'coins1000')">
        {{ t('misc.cheats.coins1000') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'honey')">
        {{ t('misc.cheats.honey') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'water')">
        {{ t('misc.cheats.water') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'chapter')">
        {{ t('misc.cheats.chapter') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'cat')">{{ t('misc.cheats.cat') }}</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'swarm')">
        {{ t('misc.cheats.swarm') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'comb')">
        {{ t('misc.cheats.comb') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'golden')">
        {{ t('misc.cheats.golden') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'crank')">
        {{ t('misc.cheats.crank') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'wax')">{{ t('misc.cheats.wax') }}</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'buyer')">
        {{ t('misc.cheats.buyer') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'nearEnd')">
        {{ t('misc.cheats.nearEnd') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'partyIntro')">
        {{ t('misc.cheats.partyIntro') }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'party')">
        {{ t('misc.cheats.party') }}
      </button>
      <button class="game-button game-button--plain game-button--danger" @click="$emit('cheat', 'wipe')">
        {{ t('misc.cheats.wipe') }}
      </button>
    </div>
    <div class="cheat-panel__row" role="group" :aria-label="t('misc.cheats.startGroup')">
      <span class="cheat-panel__caption">{{ t('misc.cheats.start') }}</span>
      <button
        v-for="n in STARTS"
        :key="n"
        class="game-button game-button--plain"
        :title="t('misc.cheats.startHint', { n })"
        @click="$emit('cheat', `chapter${n}`)"
      >
        {{ n }}
      </button>
    </div>
    <div class="cheat-panel__row" role="group" :aria-label="t('misc.cheats.speedGroup')">
      <span class="cheat-panel__caption">{{ t('misc.cheats.speed') }}</span>
      <button
        v-for="value in SPEEDS"
        :key="value"
        class="game-button game-button--plain"
        :aria-pressed="speed === value"
        @click="speed = value"
      >
        ×{{ value }}
      </button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
