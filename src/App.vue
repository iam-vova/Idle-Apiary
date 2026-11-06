<script setup lang="ts">
import { Application } from 'pixi.js'
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { startMusic } from './audio/music'
import { isMusicOn, isSoundOn, setBuzz, setMusic, setSound, sfx, suspendAudio, unlockAudio } from './audio/sfx'
import { createFeedback } from './app/feedback'
import { bindMapInput } from './app/mapInput'
import { createPersistence } from './app/storage'
import { catchUp } from './game/clock'
import * as commands from './game/commands'
import { CONFIG, honeyCapacity, type Variety } from './game/config'
import { drainEvents } from './game/events'
import { kindOf, objectAt } from './game/grid'
import { initializeGame } from './game/init'
import { currentMission, type MissionView } from './game/missions'
import type { BuildingType, Point } from './game/model'
import { findSlot, freeSlots, isPlotOpen, occupant, plotIndexAt, slotAt } from './game/slots'
import { loadArt } from './rendering/art'
import { createScene, type Overlay, type Scene } from './rendering/scene'
import ConfirmModal from './ui/ConfirmModal.vue'
import { beeTargetHive, describeHover, describeOrders, describeSelection, describeSlotHover, ERROR_TEXT, shopItems, type Selection, type SelectionInfo, type ShopItem } from './ui/describe'
import { flyCoins } from './ui/flyCoins'
import { currentHint, snapshot, summarize, type Hint, type OfflineSummary } from './ui/hints'
import HudBar, { type Hud } from './ui/HudBar.vue'
import MissionCard from './ui/MissionCard.vue'
import OfflineModal from './ui/OfflineModal.vue'
import { clearLog, printLog } from './ui/playtest'
import { createRateMeter } from './ui/rate'
import SidePanel from './ui/SidePanel.vue'

// Оркестрация: состояние игры, цикл кадра, режимы карты и действия игрока.
// Состояние игры — обычный объект вне реактивности Vue: его меняют только симуляция и команды.
// Во Vue уходят копии для панелей — после каждого тика и после каждого действия игрока.
// Звук и эффекты — не здесь: команды пишут события, их показывает app/feedback.ts.

const persistence = createPersistence(() => say('Не удалось сохранить прогресс'))
const { loaded } = persistence
const state = loaded.source === 'none' ? initializeGame(Date.now()) : loaded.data.state
const hintsDone = new Set(loaded.source === 'none' ? [] : loaded.data.hintsDone)
const persist = () => persistence.persist(state, hintsDone)

const host = ref<HTMLDivElement>()
const hudBar = ref<InstanceType<typeof HudBar>>()
const missionCard = ref<InstanceType<typeof MissionCard>>()
const hud = reactive<Hud>({ coins: 0, nectar: 0, honey: 0, honeyPerMin: 0, autoSell: false, storageFull: false })
const items = shallowRef<ShopItem[]>([])
const info = shallowRef<SelectionInfo | null>(null)
const orders = shallowRef<ReturnType<typeof describeOrders>>({ active: null, offers: [] })
const tip = shallowRef<Hint | null>(null)
const mission = shallowRef<MissionView | null>(null)
const offline = shallowRef<OfflineSummary | null>(null)
const confirmReset = ref(false)
const glade = reactive({ index: 0, reachable: 1 }) // поляна в кадре — для стрелок листания
const rate = createRateMeter()

type Mode = { kind: 'idle' } | { kind: 'build'; type: BuildingType; variety?: Variety }
const mode = ref<Mode>({ kind: 'idle' })
const selection = shallowRef<Selection>(null)
let pointer: Point | null = null // клетки мира, дробные; не реактивно — читается в кадре
let cursor: Point | null = null // px канваса
let scene: Scene | undefined

// ── сообщения ────────────────────────────────────────────────────────────────
const toast = ref<{ text: string; error: boolean } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | undefined
function say(text: string, error = true) {
  toast.value = { text, error }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = null), 2500)
}

/** Результат команды: отказ — текст и звук ошибки; успех — сохранить. Отклик на успех придёт событием. */
function act(result: commands.CommandResult): boolean {
  if (!result.ok) {
    say(ERROR_TEXT[result.error])
    sfx.error()
  } else persist()
  sync()
  return result.ok
}

// ── панели ───────────────────────────────────────────────────────────────────
const hover = shallowRef<{ lines: string[]; x: number; y: number; flip: boolean } | null>(null)

function updateHover() {
  if (!pointer || !cursor || mode.value.kind !== 'idle') return (hover.value = null)
  const object = objectAt(state, Math.floor(pointer.x), Math.floor(pointer.y))
  const slot = object ? undefined : freeSlotAt(pointer)
  const lines = object ? describeHover(state, object.id) : slot ? describeSlotHover(state, slot.id) : null
  if (!lines) return (hover.value = null)
  const flip = cursor.x > (host.value?.clientWidth ?? 0) - 340 // у правого края — подсказка слева от курсора
  hover.value = { lines, x: flip ? cursor.x - 16 : cursor.x + 16, y: cursor.y + 12, flip }
}

function sync(now = Date.now()) {
  hud.coins = state.coins
  hud.nectar = state.hives.reduce((s, h) => s + h.nectar, 0)
  hud.honey = state.hives.reduce((s, h) => s + h.honey, 0)
  hud.autoSell = state.shop !== null
  hud.storageFull = !state.shop && state.hives.some((h) => h.honey >= honeyCapacity(CONFIG, h))
  hud.honeyPerMin = rate.sample(now, state.stats.honeyProduced)
  items.value = shopItems(state, selection.value)
  info.value = describeSelection(state, selection.value)
  orders.value = describeOrders(state)
  tip.value = currentHint(state, hintsDone)
  mission.value = currentMission(state)
  updateHover()
}

const activeKey = computed(() => (mode.value.kind === 'build' ? mode.value.type + (mode.value.variety ?? '') : null))
/** Заказы показываем с задания «Первый заказ» — раньше новичку хватает улья и грядки. */
const ordersOpen = computed(() => (mission.value?.index ?? 99) >= 3 || state.stats.ordersShipped > 0 || orders.value.active !== null)
const buildHint = computed(() => (mode.value.kind === 'idle' ? null : 'Выбери подсвеченное место · ПКМ или Esc — отмена'))

// ── действия игрока ──────────────────────────────────────────────────────────
function select(next: Selection) {
  selection.value = next
  sync()
}

const cancel = () => (mode.value = { kind: 'idle' })

/** Покупка из магазина: пчела — в выбранный улей; постройка — сразу, если место одно, иначе выбор места. */
function buy(type: ShopItem['type'], variety?: Variety) {
  if (type === 'bee') {
    const hive = beeTargetHive(state, selection.value)
    if (hive) act(commands.purchaseBee(state, hive.id))
    return
  }
  if (activeKey.value === type + (variety ?? '')) return cancel()
  const free = freeSlots(state, type)
  if (free.length === 0) {
    say(state.plots.every((p) => p.unlocked) ? 'Все места заняты' : 'Свободных мест нет — открой новую поляну')
    return sfx.error()
  }
  if (free.length === 1) return build(free[0]!.id, variety)
  mode.value = { kind: 'build', type, variety }
}

function build(slotId: string, variety?: Variety) {
  const slot = findSlot(slotId)
  if (slot && act(commands.placeBuilding(state, slot.kind, slotId, CONFIG, variety))) {
    cancel()
    select({ kind: 'object', id: state.nextId - 1 })
  }
}

function unlock(plotId: string) {
  if (act(commands.unlockPlot(state, plotId))) select(null)
}

function harvest(hiveId: number) {
  if (!state.hives.find((h) => h.id === hiveId)?.honey) return
  commands.harvestHive(state, hiveId)
  persist()
  sync()
}

/** Ручная работа: клик по улью собирает мёд, клик по грядке поливает. Выбор объекта — как обычно. */
function handwork(id: number) {
  const kind = kindOf(state, id)
  if (kind === 'hive') harvest(id)
  else if (kind === 'flower') act(commands.waterFlower(state, id))
}

// ── карта ────────────────────────────────────────────────────────────────────
/** Свободное место открытой поляны под курсором. */
function freeSlotAt(p: Point | null) {
  const slot = p ? slotAt(Math.floor(p.x), Math.floor(p.y)) : undefined
  return slot && isPlotOpen(state, slot.plot) && !occupant(state, slot) ? slot : undefined
}

function overlay(): Overlay {
  const m = mode.value
  const object = pointer && m.kind === 'idle' ? objectAt(state, Math.floor(pointer.x), Math.floor(pointer.y)) : undefined
  return { hoverSlot: freeSlotAt(pointer)?.id ?? null, placing: m.kind === 'build' ? m.type : null, selection: selection.value, hoverId: object?.id ?? null }
}

function onMapClick() {
  if (!pointer) return
  const m = mode.value
  const slot = freeSlotAt(pointer)
  if (m.kind === 'build') {
    if (slot?.kind === m.type) build(slot.id, m.variety)
    else cancel()
    return
  }
  const cx = Math.floor(pointer.x)
  const cy = Math.floor(pointer.y)
  const object = objectAt(state, cx, cy)
  if (object) {
    handwork(object.id)
    return select({ kind: 'object', id: object.id })
  }
  if (slot) return select({ kind: 'slot', id: slot.id })
  const plot = state.plots[plotIndexAt(cx, cy)]
  select(plot && !plot.unlocked ? { kind: 'plot', id: plot.id } : null)
}

/** Точка страницы для монеток: клетка мира или карточка, откуда вылетает награда. */
function pageOf(from: Point | 'mission' | 'orders'): Point | null {
  if (from === 'mission' || from === 'orders') {
    const el = from === 'mission' ? missionCard.value?.root : document.querySelector('.panel')
    const r = el?.getBoundingClientRect()
    return r ? { x: r.left + Math.min(160, r.width / 2), y: r.top + 70 } : null
  }
  const r = host.value?.getBoundingClientRect()
  if (!r || !scene) return null
  const p = scene.cellToScreen(from)
  return { x: r.left + p.x, y: r.top + p.y }
}

// ── звук и сохранение ────────────────────────────────────────────────────────
const soundOn = ref(isSoundOn())
const musicOn = ref(isMusicOn())
/** Первый жест игрока: браузер разрешает звук, музыка начинается. */
function startAudio() {
  unlockAudio()
  startMusic()
}
function toggleMusic() {
  setMusic((musicOn.value = !musicOn.value))
  startAudio()
}
function toggleSound() {
  setSound((soundOn.value = !soundOn.value))
  startAudio()
}

function resetProgress() {
  persistence.clear()
  if (import.meta.env.DEV) clearLog()
  location.reload()
}

const onHidden = () => {
  const hidden = document.visibilityState === 'hidden'
  suspendAudio(hidden)
  if (hidden) persist()
}
const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (mode.value.kind !== 'idle' ? cancel() : select(null))

// ── PixiJS и кадр ────────────────────────────────────────────────────────────
let app: Application | undefined
let unbindInput: (() => void) | undefined
let destroyed = false
let autosave: ReturnType<typeof setInterval> | undefined

onMounted(async () => {
  const pixi = new Application()
  await pixi.init({ resizeTo: host.value!, background: 0x3d5a26, antialias: false, roundPixels: true, resolution: window.devicePixelRatio || 1, autoDensity: true })
  if (destroyed) return pixi.destroy(true)
  app = pixi
  host.value!.appendChild(pixi.canvas)
  await loadArt()
  const view = (scene = createScene(pixi, (e) => (e === 'comb' ? sfx.comb() : sfx.build())))
  const feedback = createFeedback({
    scene: view, say, pageOf,
    flyCoins: (x, y, count) => flyCoins(x, y, count, hudBar.value?.coinChip, () => hudBar.value?.bump()),
  })

  unbindInput = bindMapInput(pixi, view, {
    move: (cell, px) => {
      pointer = cell
      cursor = px
      updateHover()
    },
    click: onMapClick,
    cancel,
    canDrag: () => mode.value.kind === 'idle',
  })
  window.addEventListener('pointerdown', startAudio, { once: true }) // звук разрешён только после жеста
  window.addEventListener('keydown', onKey)
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', persist)
  autosave = setInterval(persist, 15_000)

  // Один путь продвижения времени: кадр, возврат во вкладку и загрузка — всё через catchUp.
  // Большой скачок (≥ 1 мин) показываем итогом «С возвращением», а его события не проигрываем.
  let flying = -1
  pixi.ticker.add(() => {
    glade.index = view.currentGlade()
    glade.reachable = view.reachable()
    const busy = state.bees.reduce((n, b) => n + (b.state === 'Idle' ? 0 : 1), 0)
    if (busy !== flying) setBuzz((flying = busy))
    const now = Date.now()
    const before = snapshot(state)
    const awayMs = now - state.lastUpdatedAt
    const ticks = catchUp(state, now)
    if (ticks > 0) {
      if (ticks * CONFIG.simulationDtMs >= 60_000) {
        offline.value = summarize(before, state, ticks, awayMs)
        rate.reset()
        drainEvents(state)
        persist()
      }
      sync(now)
    }
    feedback.play(state, drainEvents(state), now)
    view.render(state, now, overlay())
  })
  sync()
  if (loaded.source === 'backup') say('Основное сохранение повреждено — восстановлена резервная копия')
  if (loaded.source === 'none' && loaded.corrupted) say('Сохранение повреждено — начата новая игра')

  if (import.meta.env.DEV) Object.assign(window, { game: { state, commands, log: printLog, clearLog, scene } })
})

onBeforeUnmount(() => {
  destroyed = true
  unbindInput?.()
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
    <HudBar ref="hudBar" :hud="hud" :honey-glow="tip?.target === 'honey'" :music-on="musicOn" :sound-on="soundOn" @music="toggleMusic" @sound="toggleSound" @reset="confirmReset = true" />
    <main class="main">
      <div class="stage-wrap">
        <div ref="host" class="stage" :class="{ building: mode.kind !== 'idle', pointing: hover !== null }" />
        <div class="glades">
          <button class="btn-wood plain arrow" :disabled="glade.index === 0" title="Предыдущая поляна" @click="scene?.focus(glade.index - 1)">‹</button>
          <span class="glade-name">{{ CONFIG.glades[glade.index]!.name }} · {{ glade.index + 1 }} из {{ CONFIG.glades.length }}</span>
          <button class="btn-wood plain arrow" :disabled="glade.index >= glade.reachable - 1" title="Следующая поляна" @click="scene?.focus(glade.index + 1)">›</button>
        </div>
        <div v-if="buildHint" class="hint">{{ buildHint }}</div>
        <div v-if="toast" class="toast" :class="{ ok: !toast.error }">{{ toast.text }}</div>
        <div v-if="hover" class="hover-tip" :style="{ left: hover.x + 'px', top: hover.y + 'px', transform: hover.flip ? 'translateX(-100%)' : undefined }">
          <div v-for="(line, i) in hover.lines" :key="i" :class="{ head: i === 0, act: line.startsWith('Клик') }">{{ line }}</div>
        </div>
        <MissionCard v-if="mission" ref="missionCard" :mission="mission" @claim="act(commands.claimMission(state))" />
        <div v-if="tip" class="hint-bubble parchment">{{ tip.text }}</div>
        <OfflineModal v-if="offline" :summary="offline" @close="offline = null" />
        <ConfirmModal v-if="confirmReset" title="Сбросить прогресс?" text="Пасека начнётся заново. Это нельзя отменить." confirm="Сбросить" @yes="resetProgress" @no="confirmReset = false" />
      </div>
      <SidePanel
        :items="items" :info="info" :active-key="activeKey" :coins="hud.coins" :orders="orders" :orders-open="ordersOpen"
        :highlight="mission && !mission.done ? mission.mission.highlight ?? null : null"
        @buy="buy" @build="build" @unlock="unlock" @harvest="harvest"
        @buy-bee="(id) => act(commands.purchaseBee(state, id))"
        @water="(id) => act(commands.waterFlower(state, id))"
        @upgrade="(id) => act(commands.upgradeHive(state, id))"
        @variety="(id, v) => act(commands.setHiveVariety(state, id, v))"
        @accept="(id) => act(commands.acceptOrder(state, id))"
        @ship="act(commands.shipOrder(state))"
        @cancel="act(commands.cancelOrder(state))"
      />
    </main>
  </div>
</template>

<style scoped>
.layout { display: flex; flex-direction: column; height: 100%; color: var(--cream); }
.main { flex: 1; min-height: 0; display: flex; }
.stage-wrap { flex: 1; min-width: 0; position: relative; overflow: hidden; }
.stage { position: absolute; inset: 0; overflow: hidden; }
.stage.building { cursor: crosshair; }
.stage.pointing { cursor: pointer; }
.glades { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; }
.glade-name { padding: 5px 14px; font-size: 15px; background: rgba(59, 36, 20, 0.88); border: 2px solid #c99a5b; border-radius: 8px; white-space: nowrap; }
.arrow { width: 34px; height: 32px; font-size: 22px; line-height: 1; padding: 0; }
.hint, .toast { position: absolute; left: 50%; transform: translateX(-50%); padding: 6px 16px; border-radius: 8px; pointer-events: none; font-size: 16px; }
.hint { bottom: 56px; background: rgba(59, 36, 20, 0.88); border: 2px solid #c99a5b; }
.toast { top: 14px; z-index: 3; background: var(--red); border: 2px solid var(--ink); font-weight: 700; color: var(--cream); }
.toast.ok { background: var(--honey); color: var(--ink); }
.hover-tip {
  position: absolute; pointer-events: none; z-index: 2; white-space: nowrap; font-size: 15px; line-height: 1.35;
  background: rgba(59, 36, 20, 0.94); color: var(--cream); border: 2px solid #c99a5b; border-radius: 8px; padding: 6px 10px;
}
.hover-tip .head { font-weight: 700; color: var(--gold); }
.hover-tip .act { color: #9fe0ff; }
.hint-bubble { position: absolute; right: 12px; top: 12px; max-width: 340px; padding: 8px 14px; font-size: 16px; line-height: 1.25; pointer-events: none; }
</style>
