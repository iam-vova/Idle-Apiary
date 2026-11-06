<script setup lang="ts">
import { Application } from 'pixi.js'
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { catchUp } from './game/clock'
import * as commands from './game/commands'
import { kindOf, objectAt } from './game/grid'
import { findSlot, freeSlots, isPlotOpen, occupant, plotIndexAt, slotAt } from './game/slots'
import { initializeGame } from './game/init'
import * as save from './game/save'
import { CONFIG, honeyCapacity, type Variety } from './game/config'
import type { BuildingType, Point } from './game/model'
import { loadArt } from './rendering/art'
import { ICON } from './ui/icons'
import { createScene, type Overlay } from './rendering/scene'
import { beeTargetHive, describeHover, describeSlotHover, describeOrders, describeSelection, ERROR_TEXT, shopItems, type Selection, type SelectionInfo, type ShopItem } from './ui/describe'
import { currentMission, type MissionView } from './game/missions'
import { currentHint, formatDuration, snapshot, summarize, type Hint, type OfflineSummary } from './ui/hints'
import { clearLog, logEvent, printLog } from './ui/playtest'
import SidePanel from './ui/SidePanel.vue'
import { startMusic } from './audio/music'
import { isMusicOn, isSoundOn, setBuzz, setMusic, setSound, sfx, suspendAudio, unlockAudio } from './audio/sfx'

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
const orders = shallowRef<ReturnType<typeof describeOrders>>({ active: null, offers: [] })

type Mode = { kind: 'idle' } | { kind: 'build'; type: BuildingType; variety?: Variety }
const mode = ref<Mode>({ kind: 'idle' })
const selection = shallowRef<Selection>(null)
const tip = shallowRef<Hint | null>(null)
const mission = shallowRef<MissionView | null>(null)
const offline = shallowRef<OfflineSummary | null>(null)
const confirmReset = ref(false)
const glade = reactive({ index: 0, reachable: 1 }) // поляна в кадре — для стрелок листания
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
    else if (what && !['hive', 'flower', 'extractor', 'shop'].includes(what)) sfx.build() // постройки звучат при приземлении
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
const musicOn = ref(isMusicOn())
/** Первый жест игрока: браузер разрешает звук, музыка начинается. */
function startAudio() {
  unlockAudio()
  startMusic()
}
function toggleMusic() {
  musicOn.value = !musicOn.value
  setMusic(musicOn.value)
  startAudio()
}
function toggleSound() {
  soundOn.value = !soundOn.value
  setSound(soundOn.value)
  startAudio()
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
const hover = shallowRef<{ lines: string[]; x: number; y: number; flip: boolean } | null>(null)
let cursor: Point | null = null // px канваса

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
  sampleRate(now)
  items.value = shopItems(state, selection.value)
  info.value = describeSelection(state, selection.value)
  orders.value = describeOrders(state)
  tip.value = currentHint(state, hintsDone)
  mission.value = currentMission(state)
  updateHover()
}

// ── действия игрока ──────────────────────────────────────────────────────────
const activeKey = computed(() => (mode.value.kind === 'build' ? mode.value.type + (mode.value.variety ?? '') : null))
/** Заказы показываем с задания «Первый заказ» — раньше новичку хватает улья и грядки. */
const ordersOpen = computed(() => (mission.value?.index ?? 99) >= 3 || state.stats.ordersShipped > 0 || orders.value.active !== null)
const hint = computed(() => (mode.value.kind === 'idle' ? null : 'Выбери подсвеченное место · ПКМ или Esc — отмена'))

function select(next: Selection) {
  selection.value = next
  sync()
}

function cancel() {
  mode.value = { kind: 'idle' }
}

function buy(type: ShopItem['type'], variety?: Variety) {
  if (type === 'bee') {
    const hive = beeTargetHive(state, selection.value)
    if (hive) check(commands.purchaseBee(state, hive.id), 'bee')
    return
  }
  if (activeKey.value === type + (variety ?? '')) return cancel()
  const free = freeSlots(state, type)
  if (free.length === 0) {
    if (!(type === 'extractor' && state.extractor) && !(type === 'shop' && state.shop)) {
      say(state.plots.every((p) => p.unlocked) ? 'Все места заняты' : 'Свободных мест нет — открой новую поляну')
      return sfx.error()
    }
    say(ERROR_TEXT.alreadyBuilt)
    return sfx.error()
  }
  if (free.length === 1) return build(free[0]!.id, variety) // единственное место — строим сразу
  mode.value = { kind: 'build', type, variety }
}

/** Забрать награду за задание: монеты вылетают из карточки, звук монет. */
function claim() {
  const reward = mission.value?.mission.reward ?? 0
  if (!check(commands.claimMission(state))) return
  sfx.coins(reward)
  say(`Задание выполнено! +${reward} монет`, false)
  const card = host.value?.getBoundingClientRect()
  if (card) flyCoins(card.left + 150, card.top + 70, Math.min(8, 3 + Math.floor(reward / 15))) // из карточки задания
}

/** Постройка на месте: из режима покупки, из панели пустого места или сразу, если место одно. */
function build(slotId: string, variety?: Variety) {
  const slot = findSlot(slotId)
  if (!slot) return
  if (check(commands.placeBuilding(state, slot.kind, slotId, CONFIG, variety), slot.kind)) {
    cancel()
    select({ kind: 'object', id: state.nextId - 1 })
  }
}

function unlock(plotId: string) {
  if (check(commands.unlockPlot(state, plotId), `plot ${plotId}`)) {
    say('Новая поляна открыта!', false)
    select(null)
    const index = state.plots.findIndex((p) => p.id === plotId)
    scene?.focus(index)
  }
}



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

/** Ручная работа: клик по улью собирает мёд, клик по цветнику поливает. Выбор объекта — как обычно. */
function handwork(id: number) {
  const kind = kindOf(state, id)
  const object = kind === 'hive' ? state.hives.find((h) => h.id === id) : state.flowers.find((f) => f.id === id)
  if (!object) return
  const top = { x: object.x + 1, y: object.y }
  if (kind === 'hive') harvest(id, top)
  else if (kind === 'flower') water(id, top)
}

// ── монетки летят в счётчик: доход виден, а не просто меняется число ─────────
const coinChip = ref<HTMLElement>()
const coinBump = ref(false)
let bumpTimer: ReturnType<typeof setTimeout> | undefined
function flyCoins(fromX: number, fromY: number, count: number) {
  const to = coinChip.value?.getBoundingClientRect()
  if (!to) return
  const tx = to.left + 18, ty = to.top + to.height / 2
  for (let i = 0; i < count; i++) {
    const coin = document.createElement('img')
    coin.src = ICON.coin
    coin.className = 'px fly-coin'
    const sx = fromX + (Math.random() - 0.5) * 30, sy = fromY + (Math.random() - 0.5) * 16
    coin.style.transform = `translate(${sx}px, ${sy}px)`
    document.body.appendChild(coin)
    const delay = i * 55
    setTimeout(() => {
      coin.style.transition = 'transform 0.55s cubic-bezier(.55,-0.25,.75,.7), opacity 0.55s ease-in'
      coin.style.transform = `translate(${tx}px, ${ty}px) scale(0.7)`
    }, 30 + delay)
    setTimeout(() => {
      coin.remove()
      coinBump.value = true
      clearTimeout(bumpTimer)
      bumpTimer = setTimeout(() => (coinBump.value = false), 160)
    }, 600 + delay)
  }
}

function harvest(hiveId: number, at?: Point) {
  const hive = state.hives.find((h) => h.id === hiveId)
  const jars = hive?.honey ?? 0
  if (!hive || jars <= 0) return
  const order = state.orders.active
  const before = order ? (order.got[hive.variety] ?? 0) : 0
  const coins = commands.harvestHive(state, hiveId)
  const toOrder = order ? (order.got[hive.variety] ?? 0) - before : 0
  const top = at ?? { x: hive.x + 1, y: hive.y }
  scene?.honeyJar({ x: hive.x + 1.5, y: hive.y + 0.9 }, Date.now())
  if (toOrder > 0) {
    scene?.popup(`+${toOrder} в заказ`, coins ? { x: top.x, y: top.y - 0.7 } : top, Date.now(), 'comb')
    if (!coins) sfx.build()
  }
  if (coins) {
    sfx.coins(coins)
    scene?.popup(`+${coins}`, top, Date.now(), 'coin')
    scene?.burst('coins', { x: hive.x + 1, y: hive.y + 0.6 }, Date.now())
  }
  if (coins && scene && host.value) {
    const p = scene.cellToScreen({ x: hive.x + 1, y: hive.y + 0.8 })
    const rect = host.value.getBoundingClientRect()
    flyCoins(rect.left + p.x, rect.top + p.y, Math.min(8, 2 + Math.floor(coins / 6)))
  }
  persist()
  sync()
}

function water(flowerId: number, at?: Point) {
  if (!check(commands.waterFlower(state, flowerId))) return
  sfx.splash()
  const flower = state.flowers.find((f) => f.id === flowerId)!
  scene?.popup('сбор ×2 · 60 с', at ?? { x: flower.x + 1, y: flower.y }, Date.now(), 'drop')
  scene?.burst('water', { x: flower.x + 1, y: flower.y + 1.2 }, Date.now())
  scene?.waterCan({ x: flower.x + 0.5, y: flower.y + 0.4 }, Date.now())
}

function accept(orderId: number) {
  if (check(commands.acceptOrder(state, orderId))) say('Заказ принят: собранный мёд пойдёт в него', false)
  sync()
}
function ship() {
  const reward = state.orders.active?.reward ?? 0
  if (!check(commands.shipOrder(state))) return
  sfx.coins(reward)
  say(`Заказ отправлен! +${reward} монет`, false)
  const panel = document.querySelector('.panel')?.getBoundingClientRect()
  if (panel) flyCoins(panel.left + 160, panel.top + 80, Math.min(8, 3 + Math.floor(reward / 20)))
  persist()
  sync()
}
function cancelOrder() {
  if (check(commands.cancelOrder(state))) say('Заказ отменён, собранное продано', false)
  sync()
}
function setVariety(hiveId: number, variety: Variety) {
  if (check(commands.setHiveVariety(state, hiveId, variety))) say(`Пчёлы улья летят на: ${CONFIG.varieties[variety].name.toLowerCase()}`, false)
  sync()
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
  scene = createScene(pixi, (e) => (e === 'comb' ? sfx.comb() : sfx.build()))
  window.addEventListener('pointerdown', startAudio, { once: true }) // звук разрешён только после жеста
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

  if (import.meta.env.DEV) Object.assign(window, { game: { state, commands, log: printLog, clearLog, scene } })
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
      <span class="logo"><img class="px" :src="ICON.bee" alt="" />Пасека</span>
      <span ref="coinChip" class="chip" :class="{ bump: coinBump }" title="Монеты"><img class="px" :src="ICON.coin" alt="" /><b>{{ hud.coins }}</b></span>
      <span class="chip" title="Нектар в ульях"><img class="px" :src="ICON.nectar" alt="" /><b>{{ hud.nectar }}</b></span>
      <span class="chip" :class="{ glow: tip?.target === 'honey' }" title="Мёд в ульях"><img class="px" :src="ICON.honey" alt="" /><b>{{ hud.honey }}</b></span>
      <span class="chip rate" title="Мёда в минуту"><img class="px" :src="ICON.comb" alt="" /><b>+{{ hud.honeyPerMin.toFixed(1) }}</b>мёда/мин</span>
      <span v-if="hud.storageFull" class="chip full">Склад мёда полон</span>
      <span class="spacer" />
      <span v-if="hud.autoSell" class="chip note">Лавка продаёт мёд сама</span>
      <button class="btn-wood plain icon-btn" :class="{ muted: !musicOn }" :title="musicOn ? 'Выключить музыку' : 'Включить музыку'" @click="toggleMusic"><img class="px" :src="ICON.sound" alt="" /></button>
      <button class="btn-wood plain icon-btn" :class="{ muted: !soundOn }" :title="soundOn ? 'Выключить звуки' : 'Включить звуки'" @click="toggleSound"><img class="px" :src="ICON.speaker" alt="" /></button>
      <button class="btn-wood plain icon-btn" title="Сбросить прогресс" @click="confirmReset = true"><img class="px" :src="ICON.reset" alt="" /></button>
    </header>
    <main class="main">
      <div class="stage-wrap">
        <div ref="host" class="stage" :class="{ building: mode.kind !== 'idle', pointing: hover !== null }" />
        <div class="glades">
          <button class="btn-wood plain arrow" :disabled="glade.index === 0" title="Предыдущая поляна" @click="scene?.focus(glade.index - 1)">‹</button>
          <span class="glade-name">{{ CONFIG.glades[glade.index]!.name }} · {{ glade.index + 1 }} из {{ CONFIG.glades.length }}</span>
          <button class="btn-wood plain arrow" :disabled="glade.index >= glade.reachable - 1" title="Следующая поляна" @click="scene?.focus(glade.index + 1)">›</button>
        </div>
        <div v-if="hint" class="hint">{{ hint }}</div>
        <div v-if="toast" class="toast" :class="{ ok: !toast.error }">{{ toast.text }}</div>
        <div v-if="hover" class="hover-tip" :style="{ left: hover.x + 'px', top: hover.y + 'px', transform: hover.flip ? 'translateX(-100%)' : undefined }">
          <div v-for="(line, i) in hover.lines" :key="i" :class="{ head: i === 0, act: line.startsWith('Клик') }">{{ line }}</div>
        </div>
        <div v-if="mission" class="mission parchment" :class="{ ready: mission.done }">
          <div class="m-head"><span class="m-title">{{ mission.mission.title }}</span><span class="m-reward"><img class="px" :src="ICON.coin" alt="" />{{ mission.mission.reward }}</span></div>
          <div class="m-goal">{{ mission.mission.goal }}</div>
          <div v-if="!mission.done" class="m-bar"><i :style="{ width: (100 * mission.progress) / mission.mission.target + '%' }" /><span>{{ mission.progress }} / {{ mission.mission.target }}</span></div>
          <div v-if="!mission.done" class="m-how">{{ mission.mission.how }}</div>
          <button v-else class="btn-wood m-claim" @click="claim">Забрать награду · +{{ mission.mission.reward }}</button>
        </div>
        <div v-if="tip" class="hint-bubble parchment">{{ tip.text }}</div>
        <div v-if="offline" class="modal-bg">
          <div class="modal parchment">
            <h2>С возвращением!</h2>
            <p v-if="offline.capped">Тебя не было больше {{ formatDuration(offline.seconds) }} — засчитано {{ formatDuration(offline.seconds) }}.</p>
            <p v-else>Тебя не было {{ formatDuration(offline.seconds) }}.</p>
            <p>Пчёлы сделали <b>{{ offline.honey }}</b> мёда<span v-if="offline.coins">, лавка выручила <b>{{ offline.coins }}</b> монет</span>.</p>
            <p v-if="offline.storageFull" class="warn">Склад мёда полон — собери мёд из ульев или построй лавку.</p>
            <button class="btn-wood" @click="offline = null">Продолжить</button>
          </div>
        </div>
        <div v-if="confirmReset" class="modal-bg">
          <div class="modal parchment">
            <h2>Сбросить прогресс?</h2>
            <p>Пасека начнётся заново. Это нельзя отменить.</p>
            <button class="btn-wood danger" @click="resetProgress">Сбросить</button>
            <button class="btn-wood plain" @click="confirmReset = false">Отмена</button>
          </div>
        </div>
      </div>
      <SidePanel :items="items" :info="info" :active-key="activeKey" :orders="orders" :orders-open="ordersOpen" @accept="accept" @ship="ship" @cancel="cancelOrder" @variety="setVariety" :highlight="mission && !mission.done ? mission.mission.highlight ?? null : null" @buy="buy" @buy-bee="(id) => check(commands.purchaseBee(state, id), 'bee')" @harvest="(id) => harvest(id)" @upgrade="(id) => check(commands.upgradeHive(state, id), 'upgrade')" :coins="hud.coins" @water="(id) => water(id)" @build="build" @unlock="unlock" />
    </main>
  </div>
</template>

<style scoped>
.layout { display: flex; flex-direction: column; height: 100%; color: var(--cream); }
.hud {
  display: flex; gap: 8px; align-items: center; padding: 7px 12px; flex-wrap: wrap;
  background: var(--wood-dark); border-bottom: 4px solid var(--wood-deep); box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.12);
}
.logo { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 20px; margin-right: 6px; color: var(--gold); text-shadow: 0 2px 0 var(--wood-deep); }
.logo img { width: 26px; height: 26px; }
.chip {
  display: flex; align-items: center; gap: 6px; padding: 3px 12px 3px 6px; font-size: 18px;
  background: var(--wood-deep); border: 2px solid #c99a5b; border-radius: 999px; box-shadow: inset 0 2px 0 rgba(0, 0, 0, 0.3);
}
.chip img { width: 24px; height: 24px; }
.chip { transition: transform 0.12s; }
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
.toast { top: 14px; background: var(--red); border: 2px solid var(--ink); font-weight: 700; color: var(--cream); }
.toast.ok { background: var(--honey); color: var(--ink); }
.glow { animation: glow 1.2s ease-in-out infinite; }
@keyframes glow { 50% { box-shadow: 0 0 0 4px var(--gold); } }
.hover-tip {
  position: absolute; pointer-events: none; z-index: 2; white-space: nowrap; font-size: 15px; line-height: 1.35;
  background: rgba(59, 36, 20, 0.94); color: var(--cream); border: 2px solid #c99a5b; border-radius: 8px; padding: 6px 10px;
}
.hover-tip .head { font-weight: 700; color: var(--gold); }
.hover-tip .act { color: #9fe0ff; }
.hint-bubble { position: absolute; right: 12px; top: 12px; max-width: 340px; padding: 8px 14px; font-size: 16px; line-height: 1.25; pointer-events: none; }
.mission { position: absolute; left: 12px; top: 12px; width: 270px; padding: 9px 12px 10px; font-size: 15px; line-height: 1.2; }
.mission.ready { animation: glow 1.2s ease-in-out infinite; }
.m-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.m-title { font-size: 17px; color: var(--leaf); }
.m-reward { display: flex; align-items: center; gap: 3px; color: var(--wood-dark); }
.m-reward img { width: 16px; height: 16px; }
.m-goal { margin-top: 3px; }
.m-bar { position: relative; height: 14px; margin-top: 6px; background: var(--parchment-dark); border: 2px solid var(--wood-dark); border-radius: 4px; overflow: hidden; }
.m-bar i { position: absolute; inset: 0 auto 0 0; background: var(--honey); }
.m-bar span { position: relative; display: block; text-align: center; font-size: 11px; line-height: 10px; }
.m-how { margin-top: 6px; font-size: 13px; opacity: 0.75; }
.m-claim { width: 100%; margin-top: 8px; padding: 6px; font-size: 15px; }
.modal-bg { position: absolute; inset: 0; background: rgba(31, 42, 28, 0.6); display: flex; align-items: center; justify-content: center; }
.modal { padding: 18px 24px; max-width: 380px; text-align: center; }
.modal h2 { margin: 0 0 10px; font-size: 24px; color: var(--leaf); }
.modal p { margin: 6px 0; font-size: 16px; }
.modal .warn { color: var(--red); font-weight: 700; }
.modal button { margin: 14px 4px 0; padding: 8px 20px; font-size: 16px; }
/* пиксельный шрифт — только короткие надписи: логотип и цифры */
.logo, .chip b, .m-reward { font-family: var(--font-pixel); font-weight: 400; font-synthesis: none; }
.m-title { font-weight: 800; }
.modal h2 { font-weight: 800; }
</style>
