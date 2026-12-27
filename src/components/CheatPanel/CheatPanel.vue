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
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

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
      <GameButton close :aria-label="t('common.close')" @click="$emit('close')">
        <GameIcon name="close" />
      </GameButton>
    </header>
    <div class="cheat-panel__row">
      <GameButton plain @click="$emit('cheat', 'coins100')">
        {{ t('misc.cheats.coins100') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'coins1000')">
        {{ t('misc.cheats.coins1000') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'honey')">
        {{ t('misc.cheats.honey') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'water')">
        {{ t('misc.cheats.water') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'chapter')">
        {{ t('misc.cheats.chapter') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'cat')">{{ t('misc.cheats.cat') }}</GameButton>
      <GameButton plain @click="$emit('cheat', 'swarm')">
        {{ t('misc.cheats.swarm') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'comb')">
        {{ t('misc.cheats.comb') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'golden')">
        {{ t('misc.cheats.golden') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'crank')">
        {{ t('misc.cheats.crank') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'wax')">{{ t('misc.cheats.wax') }}</GameButton>
      <GameButton plain @click="$emit('cheat', 'buyer')">
        {{ t('misc.cheats.buyer') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'nearEnd')">
        {{ t('misc.cheats.nearEnd') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'partyIntro')">
        {{ t('misc.cheats.partyIntro') }}
      </GameButton>
      <GameButton plain @click="$emit('cheat', 'party')">
        {{ t('misc.cheats.party') }}
      </GameButton>
      <GameButton plain danger @click="$emit('cheat', 'wipe')">
        {{ t('misc.cheats.wipe') }}
      </GameButton>
    </div>
    <div class="cheat-panel__row" role="group" :aria-label="t('misc.cheats.startGroup')">
      <span class="cheat-panel__caption">{{ t('misc.cheats.start') }}</span>
      <GameButton
        plain
        v-for="n in STARTS"
        :key="n"
        :title="t('misc.cheats.startHint', { n })"
        @click="$emit('cheat', `chapter${n}`)"
      >
        {{ n }}
      </GameButton>
    </div>
    <div class="cheat-panel__row" role="group" :aria-label="t('misc.cheats.speedGroup')">
      <span class="cheat-panel__caption">{{ t('misc.cheats.speed') }}</span>
      <GameButton plain v-for="value in SPEEDS" :key="value" :aria-pressed="speed === value" @click="speed = value">
        ×{{ value }}
      </GameButton>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
