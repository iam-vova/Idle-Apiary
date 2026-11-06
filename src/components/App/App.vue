<script setup lang="ts">
import { Application } from 'pixi.js'
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { setBuzz, sfx } from '../../audio/sfx'
import { useAudioControls } from '../../composables/useAudioControls'
import { useToast } from '../../composables/useToast'
import { createFeedback } from '../../services/feedback'
import { bindMapInput } from '../../services/map-input'
import { createPersistence } from '../../services/storage'
import { catchUp } from '../../game/systems/clock'
import * as commands from '../../game/commands/commands'
import { CONFIG, honeyCapacity, type Variety } from '../../game/model/config'
import { drainEvents } from '../../game/commands/events'
import { kindOf, objectAt } from '../../game/world/grid'
import { initializeGame } from '../../game/world/init'
import { currentMission, type MissionView } from '../../game/systems/missions'
import type { BuildingType, Point } from '../../game/model/state'
import { findSlot, freeSlots, isPlotOpen, occupant, plotIndexAt, slotAt } from '../../game/world/slots'
import { loadArt } from '../../rendering/draw/art'
import { createScene, type Overlay, type Scene } from '../../rendering/scene/scene'
import ConfirmModal from '../ConfirmModal/ConfirmModal.vue'
import { ERROR_TEXT } from '../../view-models/errors'
import { describeHover, describeSlotHover } from '../../view-models/hover'
import { describeOrders } from '../../view-models/orders'
import { describeSelection, type Selection, type SelectionInfo } from '../../view-models/selection'
import { beeTargetHive, shopItems, type ShopItem } from '../../view-models/shop'
import { flyCoins } from '../../services/fly-coins'
import { currentHint, snapshot, summarize, type Hint, type OfflineSummary } from '../../view-models/hints'
import HudBar, { type Hud } from '../HudBar/HudBar.vue'
import MissionCard from '../MissionCard/MissionCard.vue'
import OfflineModal from '../OfflineModal/OfflineModal.vue'
import { clearLog, printLog } from '../../services/playtest'
import { createRateMeter } from '../../view-models/rate'
import SidePanel from '../SidePanel/SidePanel.vue'

// Оркестрация: состояние игры, цикл кадра, режимы карты и действия игрока.
// Состояние игры — обычный объект вне реактивности Vue: его меняют только симуляция и команды.
// Во Vue уходят копии для панелей — после каждого тика и после каждого действия игрока.
// Звук и эффекты — не здесь: команды пишут события, их показывает app/feedback.ts.

const { toast, say } = useToast()
const { soundOn, musicOn, toggleMusic, toggleSound } = useAudioControls()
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
  else if (kind === 'flower' && !state.flowers.find((f) => f.id === id)?.water) act(commands.waterFlower(state, id)) // влажную — просто выбрать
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
    const el = from === 'mission' ? missionCard.value?.root : document.querySelector('.side-panel')
    const r = el?.getBoundingClientRect()
    return r ? { x: r.left + Math.min(160, r.width / 2), y: r.top + 70 } : null
  }
  const r = host.value?.getBoundingClientRect()
  if (!r || !scene) return null
  const p = scene.cellToScreen(from)
  return { x: r.left + p.x, y: r.top + p.y }
}

// ── сохранение ───────────────────────────────────────────────────────────────
function resetProgress() {
  persistence.clear()
  if (import.meta.env.DEV) clearLog()
  location.reload()
}

const onHidden = () => document.visibilityState === 'hidden' && persist()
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
  app?.destroy(true, { children: true })
})
</script>

<template>
  <div class="app">
    <HudBar ref="hudBar" :hud="hud" :honey-glow="tip?.target === 'honey'" :music-on="musicOn" :sound-on="soundOn" @music="toggleMusic" @sound="toggleSound" @reset="confirmReset = true" />
    <main class="app__main">
      <div class="app__map">
        <div ref="host" class="app__stage" :class="{ 'app__stage--building': mode.kind !== 'idle', 'app__stage--pointing': hover !== null }" />
        <nav class="glade-nav">
          <button class="glade-nav__arrow wood-button wood-button--plain" :disabled="glade.index === 0" title="Предыдущая поляна" @click="scene?.focus(glade.index - 1)">‹</button>
          <span class="glade-nav__name">{{ CONFIG.glades[glade.index]!.name }} · {{ glade.index + 1 }} из {{ CONFIG.glades.length }}</span>
          <button class="glade-nav__arrow wood-button wood-button--plain" :disabled="glade.index >= glade.reachable - 1" title="Следующая поляна" @click="scene?.focus(glade.index + 1)">›</button>
        </nav>
        <div v-if="buildHint" class="build-hint">{{ buildHint }}</div>
        <div v-if="toast" class="toast" :class="{ 'toast--ok': !toast.error }">{{ toast.text }}</div>
        <div v-if="hover" class="hover-tip" :class="{ 'hover-tip--flipped': hover.flip }" :style="{ left: hover.x + 'px', top: hover.y + 'px' }">
          <div
            v-for="(line, i) in hover.lines" :key="i"
            class="hover-tip__line" :class="{ 'hover-tip__line--head': i === 0, 'hover-tip__line--action': line.startsWith('Клик') }"
          >{{ line }}</div>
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
        @deselect="select(null)"
      />
    </main>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
