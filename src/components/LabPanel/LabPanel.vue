<script setup lang="ts">
// Лаборатория: служебные настройки тестового рейса пчелы и слоёв сцены.
defineProps<{
  phaseText: string
  /** Момент рейса в секундах. */
  seconds: number
  duration: number
  ready: boolean
}>()
defineEmits<{ seek: [seconds: number]; restart: [] }>()

const playing = defineModel<boolean>('playing', { required: true })
const fps = defineModel<24 | 48>('fps', { required: true })
const count = defineModel<1 | 3>('count', { required: true })
const route = defineModel<boolean>('route', { required: true })
const showHive = defineModel<boolean>('showHive', { required: true })
const showFlower = defineModel<boolean>('showFlower', { required: true })
const showBoard = defineModel<boolean>('showBoard', { required: true })
const showWater = defineModel<boolean>('showWater', { required: true })
</script>

<template>
  <div class="lab-panel">
    <h3 class="game-panel__label">Рейс за нектаром</h3>
    <p class="game-panel__text">{{ phaseText }} · улей → цветник → улей</p>
    <div class="game-panel__modes">
      <button class="game-button game-button--plain" @click="playing = !playing">
        {{ playing ? 'Пауза' : 'Продолжить' }}
      </button>
      <button class="game-button game-button--plain" @click="$emit('restart')">Сначала</button>
    </div>
    <label class="lab-panel__field">
      Момент рейса: {{ seconds.toFixed(1) }} / {{ duration }} с
      <input
        aria-label="Момент рейса"
        type="range"
        min="0"
        :max="duration"
        step="0.01"
        :value="seconds"
        :disabled="!ready"
        @input="$emit('seek', Number(($event.target as HTMLInputElement).value))"
      />
    </label>

    <h3 class="game-panel__label">Пчёлы</h3>
    <label class="lab-panel__field">
      Взмахи крыльев
      <select v-model.number="fps">
        <option :value="24">A · 3 взмаха/с</option>
        <option :value="48">B · 6 взмахов/с</option>
      </select>
    </label>
    <label class="lab-panel__field">
      В полёте
      <select v-model.number="count">
        <option :value="1">Одна пчела</option>
        <option :value="3">Три пчелы</option>
      </select>
    </label>
    <label class="lab-panel__check">
      <input v-model="route" type="checkbox" />
      Показать траекторию
    </label>

    <h3 class="game-panel__label">Слои сцены</h3>
    <label class="lab-panel__check">
      <input v-model="showHive" type="checkbox" />
      Показать улей
    </label>
    <label class="lab-panel__check">
      <input v-model="showFlower" type="checkbox" />
      Показать цветник
    </label>
    <label class="lab-panel__check">
      <input v-model="showBoard" type="checkbox" />
      Показать доску
    </label>
    <label class="lab-panel__check">
      <input v-model="showWater" type="checkbox" />
      Показать воду
    </label>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
