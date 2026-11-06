<script setup lang="ts">
import { ref } from 'vue'
import { ICON } from './icons'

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
  <header class="hud">
    <span class="logo"><img class="px" :src="ICON.bee" alt="" />Пасека</span>
    <span ref="coinChip" class="chip" :class="{ bump: bumped }" title="Монеты"><img class="px" :src="ICON.coin" alt="" /><b>{{ hud.coins }}</b></span>
    <span class="chip" title="Нектар в ульях"><img class="px" :src="ICON.nectar" alt="" /><b>{{ hud.nectar }}</b></span>
    <span class="chip" :class="{ glow: honeyGlow }" title="Мёд в ульях"><img class="px" :src="ICON.honey" alt="" /><b>{{ hud.honey }}</b></span>
    <span class="chip rate" title="Мёда в минуту"><img class="px" :src="ICON.comb" alt="" /><b>+{{ hud.honeyPerMin.toFixed(1) }}</b>мёда/мин</span>
    <span v-if="hud.storageFull" class="chip full">Склад мёда полон</span>
    <span class="spacer" />
    <span v-if="hud.autoSell" class="chip note">Лавка продаёт мёд сама</span>
    <button class="btn-wood plain icon-btn" :class="{ muted: !musicOn }" :title="musicOn ? 'Выключить музыку' : 'Включить музыку'" @click="emit('music')"><img class="px" :src="ICON.sound" alt="" /></button>
    <button class="btn-wood plain icon-btn" :class="{ muted: !soundOn }" :title="soundOn ? 'Выключить звуки' : 'Включить звуки'" @click="emit('sound')"><img class="px" :src="ICON.speaker" alt="" /></button>
    <button class="btn-wood plain icon-btn" title="Сбросить прогресс" @click="emit('reset')"><img class="px" :src="ICON.reset" alt="" /></button>
  </header>
</template>

<style scoped>
.hud {
  display: flex; gap: 8px; align-items: center; padding: 7px 12px; flex-wrap: wrap;
  background: var(--wood-dark); border-bottom: 4px solid var(--wood-deep); box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.12);
}
.logo { display: flex; align-items: center; gap: 6px; font-size: 20px; margin-right: 6px; color: var(--gold); text-shadow: 0 2px 0 var(--wood-deep); }
.logo img { width: 26px; height: 26px; }
.chip {
  display: flex; align-items: center; gap: 6px; padding: 3px 12px 3px 6px; font-size: 18px; transition: transform 0.12s;
  background: var(--wood-deep); border: 2px solid #c99a5b; border-radius: 999px; box-shadow: inset 0 2px 0 rgba(0, 0, 0, 0.3);
}
.chip img { width: 24px; height: 24px; }
.chip.bump { transform: scale(1.12); }
.chip b { color: var(--cream); min-width: 2ch; }
.chip.rate { font-size: 15px; color: #e6cfa3; }
.chip.rate b { color: var(--gold); }
.chip.full { background: var(--honey); color: var(--ink); border-color: var(--ink); font-weight: 700; padding: 4px 12px; } /* обычная часть цикла, не ошибка */
.chip.note { font-size: 14px; padding: 4px 12px; color: #e6cfa3; }
.spacer { flex: 1; }
.icon-btn { width: 36px; height: 34px; padding: 3px; display: flex; align-items: center; justify-content: center; }
.icon-btn img { width: 24px; height: 24px; }
.icon-btn.muted img { opacity: 0.35; }
/* пиксельный шрифт — только короткие надписи: логотип и цифры */
.logo, .chip b { font-family: var(--font-pixel); font-weight: 400; font-synthesis: none; }
</style>
