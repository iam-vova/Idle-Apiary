<script setup lang="ts">
import { Application } from 'pixi.js'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { catchUp } from './game/clock'
import * as commands from './game/commands'
import { initializeGame } from './game/init'
import { createScene } from './rendering/scene'

// Состояние игры — обычный объект вне реактивности Vue: его трогают только симуляция и команды.
// В Vue уходят лишь числа для панелей, раз в кадр.
const state = initializeGame(Date.now())
const host = ref<HTMLDivElement>()
const hud = reactive({ coins: 0, nectar: 0, honey: 0, honeyPerMin: 0, autoSell: false })

// Средняя скорость мёда за последнюю минуту: одна выборка в секунду.
const samples: { t: number; produced: number }[] = []
function sampleRate(now: number) {
  const last = samples[samples.length - 1]
  if (last && now - last.t < 1000) return
  samples.push({ t: now, produced: state.stats.honeyProduced })
  if (samples.length > 61) samples.shift()
  const first = samples[0]!
  const minutes = (now - first.t) / 60_000
  hud.honeyPerMin = minutes > 0 ? (state.stats.honeyProduced - first.produced) / minutes : 0
}

function syncHud(now: number) {
  hud.coins = state.coins
  hud.nectar = state.hives.reduce((s, h) => s + h.nectar, 0)
  hud.honey = state.hives.reduce((s, h) => s + h.honey, 0)
  hud.autoSell = state.shop !== null
  sampleRate(now)
}

const sellLabel = computed(() => (hud.autoSell ? 'Автопродажа включена' : `Продать мёд (${hud.honey})`))
function sell() {
  commands.sellHoney(state)
  syncHud(Date.now())
}

let app: Application | undefined
let destroyed = false

onMounted(async () => {
  const pixi = new Application()
  await pixi.init({ resizeTo: host.value!, background: 0x2f6b2f, antialias: false, roundPixels: true })
  if (destroyed) return pixi.destroy(true)
  app = pixi
  host.value!.appendChild(pixi.canvas)

  const scene = createScene(pixi)
  // Один путь продвижения времени: кадр, возврат во вкладку и (позже) загрузка — всё через catchUp.
  pixi.ticker.add(() => {
    const now = Date.now()
    catchUp(state, now)
    scene.render(state, now)
    syncHud(now)
  })

  if (import.meta.env.DEV) Object.assign(window, { game: { state, commands } })
})

onBeforeUnmount(() => {
  destroyed = true
  app?.destroy(true, { children: true })
})
</script>

<template>
  <div class="layout">
    <header class="hud">
      <span class="title">IDLE APIARY</span>
      <span class="chip">Монеты <b>{{ hud.coins }}</b></span>
      <span class="chip">Нектар <b>{{ hud.nectar }}</b></span>
      <span class="chip">Мёд <b>{{ hud.honey }}</b></span>
      <span class="chip">+{{ hud.honeyPerMin.toFixed(1) }} мёда/мин</span>
      <button class="sell" :disabled="hud.autoSell || hud.honey === 0" @click="sell">{{ sellLabel }}</button>
    </header>
    <div ref="host" class="stage" />
  </div>
</template>

<style>
html, body, #app { margin: 0; height: 100%; background: #1f2a1c; }
</style>

<style scoped>
.layout { display: flex; flex-direction: column; height: 100%; font-family: ui-monospace, monospace; color: #fff1e8; }
.hud { display: flex; gap: 8px; align-items: center; padding: 8px 12px; background: #263b22; flex-wrap: wrap; }
.title { font-weight: bold; margin-right: 8px; letter-spacing: 1px; }
.chip { background: #3d5c35; padding: 4px 10px; border-radius: 6px; }
.chip b { color: #ffcc33; }
.sell { margin-left: auto; background: #f0a020; color: #2b1d14; border: 2px solid #2b1d14; border-radius: 6px; padding: 6px 14px; font: inherit; font-weight: bold; cursor: pointer; }
.sell:disabled { opacity: 0.55; cursor: default; }
.stage { flex: 1; min-height: 0; overflow: hidden; }
</style>
