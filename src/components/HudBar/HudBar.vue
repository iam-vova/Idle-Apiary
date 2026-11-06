<script setup lang="ts">
import { ref } from 'vue'
import { ICON } from '../../assets/icons'

// Верхняя панель: монеты, нектар, мёд, скорость, состояние склада и кнопки звука/сброса.

export interface Hud { coins: number; nectar: number; honey: number; honeyPerMin: number; autoSell: boolean; storageFull: boolean }

defineProps<{ hud: Hud; honeyGlow: boolean; musicOn: boolean; soundOn: boolean }>()
const emit = defineEmits<{ music: []; sound: []; reset: [] }>()

/** Чип монет — цель для летящих монеток; bump — «подпрыгнуть», когда монетка долетела. */
const coinChip = ref<HTMLElement>()
const bumped = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
function bump() {
  bumped.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (bumped.value = false), 160)
}
defineExpose({ coinChip, bump })
</script>

<template>
  <header class="hud-bar">
    <span class="hud-bar__logo"><img class="hud-bar__logo-icon pixel-img" :src="ICON.bee" alt="" />Пасека</span>
    <span ref="coinChip" class="hud-bar__chip" :class="{ 'hud-bar__chip--bump': bumped }" title="Монеты">
      <img class="hud-bar__chip-icon pixel-img" :src="ICON.coin" alt="" /><b class="hud-bar__chip-value">{{ hud.coins }}</b>
    </span>
    <span class="hud-bar__chip" title="Нектар в ульях">
      <img class="hud-bar__chip-icon pixel-img" :src="ICON.nectar" alt="" /><b class="hud-bar__chip-value">{{ hud.nectar }}</b>
    </span>
    <span class="hud-bar__chip" :class="{ 'hud-bar__chip--glow': honeyGlow }" title="Мёд в ульях">
      <img class="hud-bar__chip-icon pixel-img" :src="ICON.honey" alt="" /><b class="hud-bar__chip-value">{{ hud.honey }}</b>
    </span>
    <span class="hud-bar__chip hud-bar__chip--rate" title="Мёда в минуту">
      <img class="hud-bar__chip-icon pixel-img" :src="ICON.comb" alt="" /><b class="hud-bar__chip-value">+{{ hud.honeyPerMin.toFixed(1) }}</b>мёда/мин
    </span>
    <span v-if="hud.storageFull" class="hud-bar__chip hud-bar__chip--full">Склад мёда полон</span>
    <span class="hud-bar__spacer" />
    <span v-if="hud.autoSell" class="hud-bar__chip hud-bar__chip--note">Лавка продаёт мёд сама</span>
    <button class="hud-bar__icon-button wood-button wood-button--plain" :class="{ 'hud-bar__icon-button--muted': !musicOn }" :title="musicOn ? 'Выключить музыку' : 'Включить музыку'" @click="emit('music')">
      <img class="hud-bar__button-icon pixel-img" :src="ICON.sound" alt="" />
    </button>
    <button class="hud-bar__icon-button wood-button wood-button--plain" :class="{ 'hud-bar__icon-button--muted': !soundOn }" :title="soundOn ? 'Выключить звуки' : 'Включить звуки'" @click="emit('sound')">
      <img class="hud-bar__button-icon pixel-img" :src="ICON.speaker" alt="" />
    </button>
    <button class="hud-bar__icon-button wood-button wood-button--plain" title="Сбросить прогресс" @click="emit('reset')">
      <img class="hud-bar__button-icon pixel-img" :src="ICON.reset" alt="" />
    </button>
  </header>
</template>

<style lang="scss" src="./styles/component.scss"></style>
