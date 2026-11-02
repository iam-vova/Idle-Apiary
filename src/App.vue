<script setup lang="ts">
import { Application } from 'pixi.js'
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { catchUp } from './game/clock'
import * as commands from './game/commands'
import { checkPlacement, isCellUnlocked, kindOf, objectAt, plotAt } from './game/grid'
import { initializeGame } from './game/init'
import * as save from './game/save'
import { CONFIG, honeyCapacity } from './game/config'
import type { BuildingType, Point } from './game/model'
import { loadArt } from './rendering/art'
import { createScene, type Overlay } from './rendering/scene'
import { beeTargetHive, describeHover, describeSelection, ERROR_TEXT, shopItems, type Selection, type SelectionInfo, type ShopItem } from './ui/describe'
import { currentHint, formatDuration, snapshot, summarize, type Hint, type OfflineSummary } from './ui/hints'
import { clearLog, logEvent, printLog } from './ui/playtest'
import SidePanel from './ui/SidePanel.vue'
import { isSoundOn, setBuzz, setSound, sfx, suspendAudio, unlockAudio } from './audio/sfx'

// Состояние игры — обычный объект вне реактивности Vue: его меняют только симуляция и команды.
// Во Vue уходят копии для панелей — после каждого тика и после каждого действия игрока.
const store = safeStorage()
const loaded = save.load(store)
const state = loaded.source === 'none' ? initializeGame(Date.now()) : loaded.data.state
const hintsDone = new Set(loaded.source === 'none' ? [] : loaded.data.hintsDone)
const host = ref<HTMLDivElement>()
const hud = reactive({ coins: 0, nectar: 0, honey: 0, honeyPerMin: 0, autoSell: false, storageFull: false })
const items = shallowRef<ShopItem[]>([])
const info = shallowRef<SelectionInfo | null>(null)

type Mode = { kind: 'idle' } | { kind: 'build'; type: BuildingType } | { kind: 'move'; id: number }
const mode = ref<Mode>({ kind: 'idle' })
const selection = shallowRef<Selection>(null)
const tip = shallowRef<Hint | null>(null)
const offline = shallowRef<OfflineSummary | null>(null)
const confirmReset = ref(false)
let pointer: Point | null = null // клетки мира, дробные; не реактивно — читается в кадре

// ── сообщения ────────────────────────────────────────────────────────────────
const toast = ref<{ text: string; error: boolean } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | undefined
function say(text: string, error = true) {
  toast.value = { text, error }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = null), 2500)
}
/** what — подпись для журнала плейтеста (dev): bee, hive, flower, shop, plot north… */
function check(result: commands.CommandResult, what?: string): boolean {
  if (!result.ok) {
    say(ERROR_TEXT[result.error])
    sfx.error()
  } else {
    if (what === 'bee') sfx.bee()
    else if (what === 'upgrade') sfx.build()
    else if (what?.startsWith('plot')) sfx.expand()
    else if (what) sfx.build()
    persist()
    if (import.meta.env.DEV && what) logEvent(state, what)
  }
  sync()
  return result.ok
}

// ── сохранение ───────────────────────────────────────────────────────────────
/** localStorage может быть недоступен (приватный режим, iframe) — тогда играем без сохранения. */
function safeStorage(): save.KeyValueStore {
  try {
    const probe = '__apiary_probe__'
    localStorage.setItem(probe, probe)
    localStorage.removeItem(probe)
    return localStorage
  } catch {
    const memory = new Map<string, string>()
    return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) }
  }
}

let resetting = false
let saveFailed = false
function persist() {
  if (resetting) return
  const ok = save.write(store, { state, hintsDone: [...hintsDone] })
  if (!ok && !saveFailed) say('Не удалось сохранить прогресс')
  saveFailed = !ok
}

function resetProgress() {
  resetting = true
  save.clear(store)
  if (import.meta.env.DEV) clearLog()
  location.reload()
}

const onHidden = () => {
  const hidden = document.visibilityState === 'hidden'
  suspendAudio(hidden)
  if (hidden) persist()
}
const soundOn = ref(isSoundOn())
function toggleSound() {
  soundOn.value = !soundOn.value
  setSound(soundOn.value)
  unlockAudio()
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

// ── подсказка при наведении: цифры объекта и что даст клик ──────────────────
const hover = shallowRef<{ lines: string[]; x: number; y: number } | null>(null)
let cursor: Point | null = null // px канваса

function updateHover() {
  if (!pointer || !cursor || mode.value.kind !== 'idle') return (hover.value = null)
  const object = objectAt(state, Math.floor(pointer.x), Math.floor(pointer.y))
  if (!object) return (hover.value = null)
  hover.value = { lines: describeHover(state, object.id), x: cursor.x + 16, y: cursor.y + 12 }
}

function sync(now = Date.now()) {
  hud.coins = state.coins
  hud.nectar = state.hives.reduce((s, h) => s + h.nectar, 0)
  hud.honey = state.hives.reduce((s, h) => s + h.honey, 0)
  hud.autoSell = state.shop !== null
  hud.storageFull = !state.shop && state.hives.some((h) => h.honey >= honeyCapacity(CONFIG, h))
  sampleRate(now)
  items.value = shopItems(state, selection.value)
  info.value = describeSelection(state, selection.value)
  tip.value = currentHint(state, hintsDone)
  updateHover()
}

// ── действия игрока ──────────────────────────────────────────────────────────
const activeType = computed(() => (mode.value.kind === 'build' ? mode.value.type : null))
const hint = computed(() => (mode.value.kind === 'idle' ? null : 'ЛКМ — поставить · ПКМ или Esc — отмена'))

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
    if (hive) check(commands.purchaseBee(state, hive.id), 'bee')
    return
  }
  mode.value = activeType.value === type ? { kind: 'idle' } : { kind: 'build', type }
}

function unlock(plotId: string) {
  if (check(commands.unlockPlot(state, plotId), `plot ${plotId}`)) {
    say('Новый участок открыт!', false)
    select(null)
  }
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
    if (check(commands.placeBuilding(state, m.type, x, y), m.type)) {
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
  if (object) {
    handwork(object.id)
    return select({ kind: 'object', id: object.id })
  }
  const plot = plotAt(state, cx, cy)
  select(plot && !plot.unlocked ? { kind: 'plot', id: plot.id } : null)
}

/** Ручная работа: клик по улью собирает мёд, клик по цветнику поливает. Выбор объекта — как обычно. */
function handwork(id: number) {
  const kind = kindOf(state, id)
  const object = kind === 'hive' ? state.hives.find((h) => h.id === id) : state.flowers.find((f) => f.id === id)
  if (!object) return
  const top = { x: object.x + 1, y: object.y }
  if (kind === 'hive') harvest(id, top)
  else if (kind === 'flower') water(id, top)
}

function harvest(hiveId: number, at?: Point) {
  const coins = commands.harvestHive(state, hiveId)
  if (!coins) return
  sfx.coins(coins)
  const hive = state.hives.find((h) => h.id === hiveId)!
  const top = at ?? { x: hive.x + 1, y: hive.y }
  scene?.popup(`+${coins}`, top, Date.now(), 'coin')
  scene?.burst('coins', { x: hive.x + 1, y: hive.y + 0.6 }, Date.now())
  persist()
  sync()
}

function water(flowerId: number, at?: Point) {
  if (!check(commands.waterFlower(state, flowerId))) return
  sfx.splash()
  const flower = state.flowers.find((f) => f.id === flowerId)!
  scene?.popup('сбор ×2 · 60 с', at ?? { x: flower.x + 1, y: flower.y }, Date.now(), 'drop')
  scene?.burst('water', { x: flower.x + 1, y: flower.y + 1.2 }, Date.now())
}

const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (mode.value.kind !== 'idle' ? cancel() : select(null))

// ── PixiJS и кадр ────────────────────────────────────────────────────────────
let app: Application | undefined
let scene: ReturnType<typeof createScene> | undefined
let destroyed = false
let autosave: ReturnType<typeof setInterval> | undefined

onMounted(async () => {
  const pixi = new Application()
  await pixi.init({ resizeTo: host.value!, background: 0x3d5a26, antialias: false, roundPixels: true, resolution: window.devicePixelRatio || 1, autoDensity: true })
  if (destroyed) return pixi.destroy(true)
  app = pixi
  host.value!.appendChild(pixi.canvas)
  await loadArt()
  scene = createScene(pixi, (e) => e === 'comb' && sfx.comb())
  window.addEventListener('pointerdown', unlockAudio, { once: true }) // звук разрешён только после жеста
  const view = scene

  pixi.stage.eventMode = 'static'
  pixi.stage.hitArea = pixi.screen
  // Камера: колесо — зум к курсору; перетаскивание левой (в обычном режиме) или средней кнопкой — сдвиг.
  // Клик засчитывается, только если мышь почти не двигалась, — иначе это было перетаскивание.
  let drag: { x: number; y: number; moved: boolean } | null = null
  pixi.stage.on('pointerdown', (e) => {
    if (e.button === 1 || (e.button === 0 && mode.value.kind === 'idle')) drag = { x: e.global.x, y: e.global.y, moved: false }
  })
  pixi.stage.on('pointermove', (e) => {
    pointer = view.screenToCell(e.global.x, e.global.y)
    cursor = { x: e.global.x, y: e.global.y }
    updateHover()
    if (!drag) return
    const dx = e.global.x - drag.x
    const dy = e.global.y - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 6) return
    drag.moved = true
    view.panBy(dx, dy)
    drag.x = e.global.x
    drag.y = e.global.y
  })
  pixi.stage.on('pointerup', () => setTimeout(() => (drag = null)))
  pixi.stage.on('pointerupoutside', () => (drag = null))
  pixi.stage.on('pointertap', (e) => e.button === 0 && !drag?.moved && onMapClick())
  pixi.canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    const rect = pixi.canvas.getBoundingClientRect()
    view.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
  }, { passive: false })
  pixi.canvas.addEventListener('pointerleave', () => {
    pointer = null
    hover.value = null
  })
  pixi.canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    cancel()
  })
  window.addEventListener('keydown', onKey)
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', persist)
  autosave = setInterval(persist, 15_000)

  // Один путь продвижения времени: кадр, возврат во вкладку и (позже) загрузка — всё через catchUp.
  // Загрузка сохранения и возврат во вкладку — тот же catchUp; большой скачок показываем итогом.
  let flying = -1
  pixi.ticker.add(() => {
    const busy = state.bees.reduce((n, b) => n + (b.state === 'Idle' ? 0 : 1), 0)
    if (busy !== flying) setBuzz((flying = busy))
    const now = Date.now()
    const before = snapshot(state)
    const awayMs = now - state.lastUpdatedAt
    const ticks = catchUp(state, now)
    if (ticks > 0) {
      if (ticks * CONFIG.simulationDtMs >= 60_000) {
        offline.value = summarize(before, state, ticks, awayMs)
        samples.length = 0 // скорость «мёда/мин» считаем по живой игре, без офлайн-скачка
        persist()
      }
      sync(now)
    }
    view.render(state, now, overlay())
  })
  sync()
  if (loaded.source === 'backup') say('Основное сохранение повреждено — восстановлена резервная копия')
  if (loaded.source === 'none' && loaded.corrupted) say('Сохранение повреждено — начата новая игра')

  if (import.meta.env.DEV) Object.assign(window, { game: { state, commands, log: printLog, clearLog } })
})

onBeforeUnmount(() => {
  destroyed = true
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('visibilitychange', onHidden)
  window.removeEventListener('pagehide', persist)
  clearInterval(autosave)
  persist()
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
      <span class="chip" :class="{ glow: tip?.target === 'honey' }">Мёд <b>{{ hud.honey }}</b></span>
      <span class="chip">+{{ hud.honeyPerMin.toFixed(1) }} мёда/мин</span>
      <span v-if="hud.storageFull" class="chip full">Склад мёда полон</span>
      <span class="spacer" />
      <span v-if="hud.autoSell" class="chip">Лавка продаёт мёд сама</span>
      <button class="reset" :class="{ muted: !soundOn }" :title="soundOn ? 'Выключить звук' : 'Включить звук'" @click="toggleSound">♪</button>
      <button class="reset" title="Сбросить прогресс" @click="confirmReset = true">⟲</button>
    </header>
    <main class="main">
      <div class="stage-wrap">
        <div ref="host" class="stage" :class="{ building: mode.kind !== 'idle' }" />
        <div v-if="hint" class="hint">{{ hint }}</div>
        <div v-if="toast" class="toast" :class="{ ok: !toast.error }">{{ toast.text }}</div>
        <div v-if="hover" class="hover-tip" :style="{ left: hover.x + 'px', top: hover.y + 'px' }">
          <div v-for="(line, i) in hover.lines" :key="i" :class="{ head: i === 0, act: line.startsWith('Клик') }">{{ line }}</div>
        </div>
        <div v-if="tip" class="hint-bubble" :class="'to-' + tip.target">{{ tip.text }}</div>
        <div v-if="offline" class="modal-bg">
          <div class="modal">
            <h2>С возвращением!</h2>
            <p v-if="offline.capped">Тебя не было больше {{ formatDuration(offline.seconds) }} — засчитано {{ formatDuration(offline.seconds) }}.</p>
            <p v-else>Тебя не было {{ formatDuration(offline.seconds) }}.</p>
            <p>Пчёлы сделали <b>{{ offline.honey }}</b> мёда<span v-if="offline.coins">, лавка выручила <b>{{ offline.coins }}</b> монет</span>.</p>
            <p v-if="offline.storageFull" class="warn">Склад мёда полон — собери мёд из ульев или построй лавку.</p>
            <button class="primary" @click="offline = null">Продолжить</button>
          </div>
        </div>
        <div v-if="confirmReset" class="modal-bg">
          <div class="modal">
            <h2>Сбросить прогресс?</h2>
            <p>Пасека начнётся заново. Это нельзя отменить.</p>
            <button class="danger" @click="resetProgress">Сбросить</button>
            <button class="primary" @click="confirmReset = false">Отмена</button>
          </div>
        </div>
      </div>
      <SidePanel :items="items" :info="info" :active-type="activeType" :highlight="tip?.target === 'bee' ? 'bee' : null" @buy="buy" @buy-bee="(id) => check(commands.purchaseBee(state, id), 'bee')" @harvest="(id) => harvest(id)" @upgrade="(id) => check(commands.upgradeHive(state, id), 'upgrade')" :coins="hud.coins" @water="(id) => water(id)" @move="(id) => (mode = { kind: 'move', id })" @unlock="unlock" />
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
.chip.full { background: #f0a020; color: #2b1d14; font-weight: bold; } /* обычная часть цикла, не ошибка */
.spacer { flex: 1; }
.main { flex: 1; min-height: 0; display: flex; }
.stage-wrap { flex: 1; min-width: 0; position: relative; }
.stage { position: absolute; inset: 0; overflow: hidden; }
.stage.building { cursor: crosshair; }
.hint, .toast { position: absolute; left: 50%; transform: translateX(-50%); padding: 6px 14px; border-radius: 6px; pointer-events: none; }
.hint { bottom: 12px; background: rgba(43, 29, 20, 0.8); }
.toast { top: 12px; background: #a8302c; font-weight: bold; }
.reset { background: transparent; color: #fff1e8; border: 1px solid #5c7a52; border-radius: 6px; padding: 4px 8px; font: inherit; cursor: pointer; opacity: 0.6; }
.reset:hover { opacity: 1; }
.reset.muted { text-decoration: line-through; opacity: 0.35; }
.glow { animation: glow 1.2s ease-in-out infinite; }
@keyframes glow { 50% { box-shadow: 0 0 0 4px #ffcc33; } }
.hover-tip { position: absolute; pointer-events: none; background: rgba(43, 29, 20, 0.92); color: #fff1e8; border-radius: 6px; padding: 6px 9px; font-size: 12px; line-height: 1.45; white-space: nowrap; z-index: 2; }
.hover-tip .head { font-weight: bold; color: #ffcc33; }
.hover-tip .act { color: #8fd8ff; }
.hint-bubble { position: absolute; left: 12px; top: 12px; max-width: 320px; padding: 8px 12px; border-radius: 8px; background: #fff1e8; color: #2b1d14; border: 2px solid #2b1d14; font-size: 13px; pointer-events: none; }
.hint-bubble.to-honey { left: auto; right: 12px; }
.hint-bubble.to-bee { left: auto; right: 12px; top: 60px; }
.hint-bubble.to-honey::before { content: '▲ '; }
.hint-bubble.to-bee::after { content: ' ▶'; }
.modal-bg { position: absolute; inset: 0; background: rgba(31, 42, 28, 0.6); display: flex; align-items: center; justify-content: center; }
.modal { background: #fdf6e3; color: #2b1d14; border: 3px solid #2b1d14; border-radius: 10px; padding: 18px 22px; max-width: 360px; text-align: center; }
.modal h2 { margin: 0 0 10px; font-size: 18px; color: #2f5d2f; }
.modal p { margin: 6px 0; font-size: 14px; }
.modal .warn { color: #a8302c; font-weight: bold; }
.modal button { margin: 12px 4px 0; padding: 8px 18px; border: 2px solid #2b1d14; border-radius: 6px; font: inherit; font-weight: bold; cursor: pointer; }
.primary { background: #f0a020; }
.danger { background: #e8504a; color: #fff1e8; }
.toast.ok { background: #f0a020; color: #2b1d14; }
</style>
