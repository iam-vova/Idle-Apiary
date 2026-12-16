<script setup lang="ts">
// Читы для локальной разработки: монеты, мёд, полив, переход к следующей главе, котик и скорость игрового времени.
// Отдельное окошко под кнопкой с жуком в верхнем углу; в сборку не попадает.
export type Cheat =
  | 'coins100'
  | 'coins1000'
  | 'honey'
  | 'water'
  | 'chapter'
  | 'chapter2'
  | 'cat'
  | 'swarm'
  | 'comb'
  | 'buyer'
  | 'party'
  | 'wipe'

defineEmits<{ cheat: [kind: Cheat]; close: [] }>()
const speed = defineModel<number>('speed', { required: true })
const SPEEDS = [1, 5, 20]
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
      <button class="game-button game-button--plain" @click="$emit('cheat', 'chapter2')">Глава 2 с нуля</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'cat')">Запустить котика</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'swarm')">Дикий рой</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'comb')">Золотая сота</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'buyer')">Покупатель за посылкой</button>
      <button class="game-button game-button--plain" @click="$emit('cheat', 'party')">Гости праздника</button>
      <button class="game-button game-button--plain game-button--danger" @click="$emit('cheat', 'wipe')">
        Полный сброс (с нуля)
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
