<script setup lang="ts">
import { Application } from 'pixi.js'
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { catchUp } from './game/clock'
import * as commands from './game/commands'
import { checkPlacement, isCellUnlocked, kindOf, objectAt, plotAt } from './game/grid'
import { initializeGame } from './game/init'
import type { BuildingType, Point } from './game/model'
import { createScene, type Overlay } from './rendering/scene'
import { beeTargetHive, describeSelection, ERROR_TEXT, shopItems, type Selection, type SelectionInfo, type ShopItem } from './ui/describe'
import SidePanel from './ui/SidePanel.vue'

// Состояние игры — обычный объект вне реактивности Vue: его меняют только симуляция и команды.
// Во Vue уходят копии для панелей — после каждого тика и после каждого действия игрока.
const state = initializeGame(Date.now())
const host = ref<HTMLDivElement>()
const hud = reactive({ coins: 0, nectar: 0, honey: 0, honeyPerMin: 0, autoSell: false })
const items = shallowRef<ShopItem[]>([])
const info = shallowRef<SelectionInfo | null>(null)

type Mode = { kind: 'idle' } | { kind: 'build'; type: BuildingType } | { kind: 'move'; id: number }
const mode = ref<Mode>({ kind: 'idle' })
const selection = shallowRef<Selection>(null)
let pointer: Point | null = null // клетки мира, дробные; не реактивно — читается в кадре

// ── сообщения ────────────────────────────────────────────────────────────────
const toast = ref<{ text: string; error: boolean } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | undefined
function say(text: string, error = true) {
  toast.value = { text, error }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = null), 2500)
}
function check(result: commands.CommandResult): boolean {
  if (!result.ok) say(ERROR_TEXT[result.error])
  sync()
  return result.ok
}

// ── синхронизация панелей ────────────────────────────────────────────────────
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

function sync(now = Date.now()) {
  hud.coins = state.coins
  hud.nectar = state.hives.reduce((s, h) => s + h.nectar, 0)
  hud.honey = state.hives.reduce((s, h) => s + h.honey, 0)
  hud.autoSell = state.shop !== null
  sampleRate(now)
  items.value = shopItems(state, selection.value)
  info.value = describeSelection(state, selection.value)
}

// ── действия игрока ──────────────────────────────────────────────────────────
const activeType = computed(() => (mode.value.kind === 'build' ? mode.value.type : null))
const hint = computed(() => (mode.value.kind === 'idle' ? null : 'ЛКМ — поставить · ПКМ или Esc — отмена'))
const sellLabel = computed(() => (hud.autoSell ? 'Автопродажа включена' : `Продать мёд (${hud.honey})`))

function select(next: Selection) {
  selection.value = next
  sync()
}

function cancel() {
  mode.value = { kind: 'idle' }
}

function buy(type: ShopItem['type']) {
  if (type === 'bee') {
    const hive = beeTargetHive(state, selection.value)
    if (hive) check(commands.purchaseBee(state, hive.id))
    return
  }
  mode.value = activeType.value === type ? { kind: 'idle' } : { kind: 'build', type }
}

function unlock(plotId: string) {
  if (check(commands.unlockPlot(state, plotId))) {
    say('Новый участок открыт!', false)
    select(null)
  }
}

function sell() {
  commands.sellHoney(state)
  sync()
}

/** Левый верхний угол объекта 2×2 так, чтобы курсор был в его центре. */
const ghostOrigin = (p: Point) => ({ x: Math.round(p.x - 1), y: Math.round(p.y - 1) })

function overlay(): Overlay {
  const m = mode.value
  let ghost: Overlay['ghost'] = null
  if (pointer && m.kind !== 'idle') {
    const { x, y } = ghostOrigin(pointer)
    const type = m.kind === 'build' ? m.type : kindOf(state, m.id)
    if (type) ghost = { type, x, y, valid: checkPlacement(state, x, y, m.kind === 'move' ? m.id : undefined) === null }
  }
  // ТЗ 3.4: подсвечивается только пустая открытая клетка
  let hover: Point | null = null
  if (pointer) {
    const cx = Math.floor(pointer.x)
    const cy = Math.floor(pointer.y)
    if (isCellUnlocked(state, cx, cy) && !objectAt(state, cx, cy)) hover = pointer
  }
  return { hover, ghost, selection: selection.value }
}

function onMapClick() {
  if (!pointer) return
  const m = mode.value
  if (m.kind === 'build') {
    const { x, y } = ghostOrigin(pointer)
    if (check(commands.placeBuilding(state, m.type, x, y))) {
      cancel()
      select({ kind: 'object', id: state.nextId - 1 })
    }
    return
  }
  if (m.kind === 'move') {
    const { x, y } = ghostOrigin(pointer)
    if (check(commands.moveBuilding(state, m.id, x, y))) cancel()
    return
  }
  const cx = Math.floor(pointer.x)
  const cy = Math.floor(pointer.y)
  const object = objectAt(state, cx, cy)
  if (object) return select({ kind: 'object', id: object.id })
  const plot = plotAt(state, cx, cy)
  select(plot && !plot.unlocked ? { kind: 'plot', id: plot.id } : null)
}

const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (mode.value.kind !== 'idle' ? cancel() : select(null))

// ── PixiJS и кадр ────────────────────────────────────────────────────────────
let app: Application | undefined
let destroyed = false

onMounted(async () => {
  const pixi = new Application()
  await pixi.init({ resizeTo: host.value!, background: 0x2f6b2f, antialias: false, roundPixels: true })
  if (destroyed) return pixi.destroy(true)
  app = pixi
  host.value!.appendChild(pixi.canvas)
  const scene = createScene(pixi)

  pixi.stage.eventMode = 'static'
  pixi.stage.hitArea = pixi.screen
  pixi.stage.on('pointermove', (e) => (pointer = scene.screenToCell(e.global.x, e.global.y)))
  pixi.stage.on('pointertap', (e) => e.button === 0 && onMapClick())
  pixi.canvas.addEventListener('pointerleave', () => (pointer = null))
  pixi.canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    cancel()
  })
  window.addEventListener('keydown', onKey)

  // Один путь продвижения времени: кадр, возврат во вкладку и (позже) загрузка — всё через catchUp.
  pixi.ticker.add(() => {
    const now = Date.now()
    if (catchUp(state, now) > 0) sync(now)
    scene.render(state, now, overlay())
  })
  sync()

  if (import.meta.env.DEV) Object.assign(window, { game: { state, commands } })
})

onBeforeUnmount(() => {
  destroyed = true
  window.removeEventListener('keydown', onKey)
  clearTimeout(toastTimer)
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
    <main class="main">
      <div class="stage-wrap">
        <div ref="host" class="stage" :class="{ building: mode.kind !== 'idle' }" />
        <div v-if="hint" class="hint">{{ hint }}</div>
        <div v-if="toast" class="toast" :class="{ ok: !toast.error }">{{ toast.text }}</div>
      </div>
      <SidePanel :items="items" :info="info" :active-type="activeType" @buy="buy" @buy-bee="(id) => check(commands.purchaseBee(state, id))" @move="(id) => (mode = { kind: 'move', id })" @unlock="unlock" />
    </main>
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
.main { flex: 1; min-height: 0; display: flex; }
.stage-wrap { flex: 1; min-width: 0; position: relative; }
.stage { position: absolute; inset: 0; overflow: hidden; }
.stage.building { cursor: crosshair; }
.hint, .toast { position: absolute; left: 50%; transform: translateX(-50%); padding: 6px 14px; border-radius: 6px; pointer-events: none; }
.hint { bottom: 12px; background: rgba(43, 29, 20, 0.8); }
.toast { top: 12px; background: #a8302c; font-weight: bold; }
.toast.ok { background: #f0a020; color: #2b1d14; }
</style>
