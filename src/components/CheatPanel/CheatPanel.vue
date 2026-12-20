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
  | 'crank'
  | 'wax'
  | 'roofcat'
  | 'buyer'
  | 'party'
  | 'wipe'

defineEmits<{ cheat: [kind: Cheat]; close: [] }>()
const speed = defineModel<number>('speed', { required: true })
const SPEEDS = [1, 5, 20]
/** Начать главу с нуля: хозяйство — как у игрока, прошедшего прошлые главы. */
const STARTS = [2, 3, 4, 5, 6] as const
</script>

<template>
  <div class="cheat-panel" role="dialog" aria-label="Читы">
    <header class="cheat-panel__head">
      <h3 class="game-panel__label">Читы · только в разработке</h3>
      <button class="game-button game-button--close" aria-label="Закрыть" @click="$emit('close')">
        <i class="game-icon game-icon--close" aria-hidden="true"></i>
      </button>
    </header>
    <div class="cheat-panel__row">
      <button class="game-button game-button--plain" @click="$emit('cheat', 'coins100')">+100 монет</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'coins1000')">+1000 монет</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'honey')">Ульи полны мёда</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'water')">Полить всё</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'chapter')">Следующая глава</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'cat')">Запустить котика</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'swarm')">Дикий рой</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'comb')">Золотая сота</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'crank')">Мини-игра «Медогонка»</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'wax')">Мини-игра «Отливка воска»</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'roofcat')">Котик на крыше</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'buyer')">Покупатель за посылкой</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'party')">Фестиваль</button>
      <button class="game-button game-button--plain game-button--danger" @click="$emit('cheat', 'wipe')">
        Полный сброс (с нуля)
      </button>
    </div>
    <div class="cheat-panel__row" role="group" aria-label="Начать главу с прокачанным хозяйством">
      <span class="cheat-panel__caption">Начать главу</span>
      <button
        v-for="n in STARTS"
        :key="n"
        class="game-button game-button--plain"
        :title="`Глава ${n}: постройки и уровни — как после прошлых глав`"
        @click="$emit('cheat', `chapter${n}`)"
      >
        {{ n }}
      </button>
    </div>
    <div class="cheat-panel__row" role="group" aria-label="Скорость времени">
      <span class="cheat-panel__caption">Скорость</span>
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
