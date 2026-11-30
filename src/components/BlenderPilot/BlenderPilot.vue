<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createBlenderScene, type PilotOptions } from '../../rendering/blender/scene'
import { FLIGHT_SECONDS, PHASE_LABELS } from '../../rendering/blender/flight'
import { buildSlot, secondHive, type BuildKind, type SceneSelection } from '../../rendering/blender/farm-layout'
import type { PilotStatus } from '../../rendering/blender/scene'
import type { FlowerBed, Hive } from '../../game/model/state'
import { advanceBlenderProduction, buildBlenderBed, buildBlenderHive, createBlenderProduction, grantQuestReward, purchaseBlenderUpgrade } from '../../services/blender-production'
import { bedCapacity, bedSlots, bedUpgradePrice, CONFIG, hiveBees, honeyCapacity, honeyPriceOf, maxBedLevel, maxHiveLevel, nectarCapacity, processDuration } from '../../game/model/config'
import * as commands from '../../game/commands/commands'
import { drainEvents } from '../../game/commands/events'
import { ERROR_TEXT } from '../../view-models/errors'
import { hiveProblem, hiveStatus, hiveThroughput } from '../../view-models/hive-status'
import { BLENDER_QUESTS, QUEST_CHAPTERS, blenderQuest, chapterStart, createQuestCard, advanceQuestCard, questGuide, unclaimedReward, type QuestCardState } from '../../view-models/blender-quests'
import { availableCoins, boardPending, buildBoard, inspectBoard, reservedInHive, takeOrder, declineOrder, SLICE_RULES, phaseText as orderPhaseText } from '../../game/slice/homestead'
import { describeOrders } from '../../view-models/orders'
import { sliceOrderInfo, formatDuration } from '../../view-models/slice-orders'
import { sfx } from '../../audio/sfx'
import { useAudioControls } from '../../composables/useAudioControls'
import { decodeFarm, encodeFarm, savedQuestProgress } from '../../services/blender-save'
import { createSnapshotPersistence } from '../../services/storage'
import hiveIcon from '../../assets/blender/buildings/hive-pilot.png'

const lab = new URLSearchParams(location.search).has('lab')
const persistence = lab ? null : createSnapshotPersistence({ main: 'idle-apiary.farm.save', backup: 'idle-apiary.farm.save.backup' }, { decode: decodeFarm })
const restored = persistence?.loaded?.data
const saveStatus = ref(persistence?.status ?? 'memory')
const saveLabel = computed(() => ({ ready: 'Автосохранение', saved: 'Сохранено', memory: 'Без сохранения · хранилище недоступно', blocked: 'Сохранение не прочитано · исходная запись защищена', conflict: 'Прогресс изменён в другой вкладке · обновите страницу', error: 'Не удалось сохранить прогресс' })[saveStatus.value])
const { musicOn, toggleMusic, soundOn, toggleSound } = useAudioControls()
const host = ref<HTMLElement>(), ready = ref(false), failure = ref('')
const playing = ref(restored?.progress.playing ?? !matchMedia('(prefers-reduced-motion: reduce)').matches)
const fps = ref<24 | 48>(48), count = ref<1 | 3>(1), route = ref(false)
const showHive = ref(true), showFlower = ref(true), showBoard = ref(true), showWater = ref(true)
const mode = ref<'production' | 'flight'>(lab ? 'flight' : 'production')
const status = ref<PilotStatus>({ phase: 'outbound', seconds: 1.6 })
const phaseText = computed(() => PHASE_LABELS[status.value.phase])
// Игра начинается с пустой поляны; лаборатория — с обжитого хозяйства, там проверяют сцену.
const session = restored?.session ?? createBlenderProduction(!lab), revision = ref(0), notice = ref('')
const selected = ref<SceneSelection | null>(session.game.hives[0] ? { kind: 'hive', id: session.game.hives[0].id } : null)
const building = ref(false), siteChosen = ref(false), guideHidden = ref(restored?.progress.guideHidden ?? false), markerPosition = ref({ x: 0, y: 0 })
const trade = computed(() => {
  revision.value
  const state = session.trade, orders = describeOrders(session.game), active = session.game.orders.active
  return { owned: state.board, pending: boardPending(state), unread: state.unread, phase: state.phase, phaseText: orderPhaseText[state.phase],
    active: orders.active && { ...orders.active, ...sliceOrderInfo(session.game, active!) },
    offers: orders.offers.map(o => ({ ...o, ...sliceOrderInfo(session.game, session.game.orders.offers.find(v => v.id === o.id)!) })),
    receipt: state.receipts[0], reservedCoins: session.game.coins - availableCoins(state),
  }
})
const questCard = ref<QuestCardState>({ ...createQuestCard(), index: restored?.progress.questIndex ?? 0, phase: restored?.progress.questIndex === BLENDER_QUESTS.length ? 'finished' as const : 'active' as const }), questLog = ref(false), largestOrder = ref(restored?.progress.largestOrder ?? 0)
watch(() => trade.value.receipt, receipt => { if (receipt) largestOrder.value = Math.max(largestOrder.value, receipt.amount) })
const guide = computed(() => { revision.value; return questGuide(session.game, trade.value.owned, questCard.value.index, largestOrder.value) })
const tutorialQuest = computed(() => !lab && questCard.value.phase === 'active' && !guideHidden.value && guide.value && guide.value.action !== 'journey' ? guide.value.id : '')
const questsDone = computed(() => Math.min(BLENDER_QUESTS.length, questCard.value.index + Number(questCard.value.phase === 'done' || questCard.value.phase === 'gap')))
const questList = computed(() => { revision.value; return BLENDER_QUESTS.map((_, i) => blenderQuest(session.game, trade.value.owned, i, largestOrder.value)!) })
const buildMenu = ref(false), buildKind = ref<BuildKind>('hive'), boardMarker = ref({ x: 0, y: 0 })
const buildName = computed(() => buildKind.value === 'board' ? 'Доска объявлений' : buildKind.value === 'flower' ? 'Цветник' : 'Улей')
const buildPrice = computed(() => buildKind.value === 'board' ? SLICE_RULES.boardPrice : buildKind.value === 'flower' ? farm.value.bedPrice : farm.value.hivePrice)
const hiveBuilt = computed(() => { revision.value; return buildSlot(session.game, 'hive') === null })
const bedBuilt = computed(() => { revision.value; return session.game.flowers.length > 0 })
const buildUnavailable = computed(() => buildKind.value === 'board' ? trade.value.owned || trade.value.pending : buildKind.value === 'flower' ? bedBuilt.value : hiveBuilt.value)
const extraHive = computed(() => { revision.value; return secondHive(session.game) })
const farm = computed(() => {
  revision.value
  const game = session.game, selection = selected.value
  // До первой постройки показывать нечего: панели улья и цветника закрыты, расчёты идут по пустышкам.
  const noHive: Hive = { id: -1, x: 0, y: 0, level: 1, variety: 'clover', nectar: 0, reservedNectar: 0, honey: 0, processingProgress: null }
  const noBed: FlowerBed = { id: -1, x: 0, y: 0, level: 1, variety: 'clover', nectar: 0, reservedNectar: 0, reservedSlots: 0, water: 0 }
  const hive = (selection?.kind === 'hive' ? game.hives.find(h => h.id === selection.id) : undefined) ?? game.hives[0] ?? noHive
  const flower = game.flowers[0] ?? noBed, flow = hiveThroughput(game, hive), upgrade = commands.upgradePrice(hive)
  const crew = game.bees.filter(b => b.hiveId === hive.id).length
  const problem = hiveProblem(game, hive)
  const bedLimited = crew > 0 && hive.honey < honeyCapacity(CONFIG, hive) && (flow.limit === 'beds' || problem === 'fewBeds')
  return {
    shortAdvice: bedLimited ? (game.flowers.length ? 'Мало нектара' : 'Нужен цветник') : problem === 'honeyFull' ? 'Склад полон' : problem === 'noBees' ? 'Нужны пчёлы' : problem === 'nectarFull' ? 'Нужна надставка' : flow.limit === 'bees' ? '' : flow.limit === 'beds' ? 'Улучшите цветник' : 'Улучшите улей',
    coins: availableCoins(session.trade), balance: game.coins, totalHoney: game.hives.reduce((n, h) => n + h.honey, 0), hiveId: hive.id, hiveNumber: game.hives.indexOf(hive) + 1,
    honey: hive.honey, honeyMax: honeyCapacity(CONFIG, hive), honeyReserved: reservedInHive(session.trade, hive.id), honeyValue: (hive.honey - reservedInHive(session.trade, hive.id)) * honeyPriceOf(CONFIG, hive.variety),
    nectar: hive.nectar, nectarMax: nectarCapacity(CONFIG, hive), reserved: hive.reservedNectar,
    crew, bedLimited, crewMax: hiveBees(CONFIG, hive), level: hive.level,
    nextCrewMax: upgrade === null ? null : hiveBees(CONFIG, { level: hive.level + 1 }), nextHoneyMax: upgrade === null ? null : honeyCapacity(CONFIG, { level: hive.level + 1 }), levelMax: maxHiveLevel(CONFIG),
    flowerLevel: flower.level, flowerLevelMax: maxBedLevel(CONFIG), nextFlowerMax: flower.level < maxBedLevel(CONFIG) ? bedCapacity(CONFIG, { variety: flower.variety, level: flower.level + 1 }) : null, nextFlowerSlots: flower.level < maxBedLevel(CONFIG) ? bedSlots(CONFIG, { level: flower.level + 1 }) : null,
    processing: hive.processingProgress === null ? null : Math.min(1, hive.processingProgress / processDuration(CONFIG, false, hive)),
    flowerNectar: flower.nectar, flowerMax: bedCapacity(CONFIG, flower), flowerSlots: bedSlots(CONFIG, flower), occupied: flower.reservedSlots, water: flower.water,
    beePrice: commands.beePrice(game), hivePrice: commands.hivePrice(game), bedPrice: commands.buildingPrice(game, 'flower', CONFIG, 'clover'), hiveUpgrade: upgrade, bedUpgrade: bedUpgradePrice(CONFIG, flower),
    varietyName: CONFIG.varieties[flower.variety].name, honeyName: CONFIG.varieties[hive.variety].honey,
    rate: flow.honeyPerMin, advice: bedLimited ? 'Цветник ограничивает сбор. Улучшите уход за цветником: он даст больше нектара и мест для пчёл.' : problem === 'honeyFull' ? 'Склад заполнен. Продайте готовый мёд.' : problem === 'nectarFull' ? 'Улей не успевает перерабатывать нектар. Надставка ускорит производство.' : hiveStatus(game, hive) ?? (flow.limit === 'bees' ? 'Ещё одна пчела увеличит сбор нектара.' : flow.limit === 'beds' ? 'Цветник ограничивает сбор. Улучшите уход за цветником.' : 'Надставка ускорит переработку нектара.'),
  }
})
const panelOpen = computed(() => lab || buildMenu.value || building.value || (!!selected.value && selected.value.kind !== 'site'))
// Значки над постройками: только то, что требует внимания — готовый мёд и цветник, который сдерживает сбор.
const markers = ref({ hives: [{ x: 0, y: 0 }, { x: 0, y: 0 }], flower: { x: 0, y: 0 } })
const honeyBubbles = computed(() => { revision.value; return session.game.hives.filter(h => h.honey > 0).map(h => ({ id: h.id, honey: h.honey, point: markers.value.hives[h.id === extraHive.value?.id ? 1 : 0]! })) })
const needsWater = computed(() => { revision.value; const game = session.game; return !!game.flowers[0] && game.flowers[0].water <= 0 && (tutorialQuest.value === 'water' || game.hives.some(h => game.bees.some(b => b.hiveId === h.id) && hiveThroughput(game, h).limit === 'beds')) })
// Подсказка обучения: какой элемент сейчас ведёт к цели. Только пока задания идут по порядку и карточка не скрыта.
const hint = computed(() => {
  const id = tutorialQuest.value, picked = selected.value?.kind
  if (!id || !ready.value) return ''
  const kind = ({ 'first-hive': 'hive', 'second-home': 'hive', 'first-bed': 'flower', board: 'board' } as Record<string, BuildKind>)[id]
  if (kind) return building.value && buildKind.value === kind ? 'site' : buildMenu.value || building.value ? `row-${kind}` : 'build'
  if (building.value || buildMenu.value) return ''
  if (id === 'bee' || id === 'upgrade') return picked === 'hive' ? id : 'map-hive'
  if (id === 'bed-care') return picked === 'flower' ? id : 'map-flower'
  if (id === 'accept') return picked === 'board' ? id : trade.value.unread ? 'alert' : 'map-board'
  return id === 'water' || id === 'harvest' ? id : ''
})
const pointer = computed(() => hint.value === 'map-hive' ? markers.value.hives[0] : hint.value === 'map-flower' ? markers.value.flower : hint.value === 'map-board' ? boardMarker.value : null)
const waterEffect = `Сбор ×${1 / CONFIG.waterCollectFactor}, нектар растёт ×${String(CONFIG.waterRegenFactor).replace('.', ',')}`
const orderStep = computed(() => trade.value.phase === 'gathering' ? 1 : trade.value.phase === 'packing' ? 2 : 3)
const openChapter = ref<number | null>(null)
const chapters = computed(() => QUEST_CHAPTERS.map((chapter, index) => {
  const start = chapterStart(index), finished = questCard.value.phase === 'finished'
  const done = chapter.count > 0 && questsDone.value >= start + chapter.count, current = !finished && !done && chapter.count > 0 && questCard.value.index >= start
  // В свободной главе цель засчитана, как только выполнена; в обучающей — по порядку.
  const quests = questList.value.slice(start, start + chapter.count).map((quest, i) => {
    const complete = done || (chapter.free ? current && quest.complete : start + i < questsDone.value)
    // В обучающих главах награды забираются по порядку, поэтому известно, за какие задания они ждут.
    return { ...quest, done: complete, current: current && !complete && (chapter.free || start + i === questCard.value.index), unpaid: !chapter.free && complete && start + i >= rewardsClaimed.value }
  })
  // В свободной главе награды одинаковые и считаются счётчиком: ждущими показываем последние выполненные по списку.
  if (chapter.free) {
    let waiting = quests.filter(q => q.done).length - Math.max(0, Math.min(chapter.count, rewardsClaimed.value - start))
    for (let i = quests.length - 1; i >= 0 && waiting > 0; i--) if (quests[i]!.done) { quests[i]!.unpaid = true; waiting-- }
  }
  return { index, name: chapter.name, free: !!chapter.free, quests, done, current, unpaid: quests.some(q => q.unpaid), soon: chapter.count === 0, locked: !done && !current, doneCount: quests.filter(q => q.done).length }
}))
// Общий прогресс считается по всем пяти главам: 100 % — только конец игры, а не конец готовых заданий.
const journey = computed(() => {
  const list = chapters.value, current = list.find(c => c.current), passed = list.filter(c => c.done).length
  const next = current ?? list[passed]
  return { chapter: next ? next.index + 1 : list.length, share: (passed + (current ? current.doneCount / current.quests.length : 0)) / list.length,
    label: current ? `Глава ${current.index + 1} · ${current.doneCount}/${current.quests.length}` : next ? `Глава ${next.index + 1} · скоро` : 'Путь пройден' }
})
// Сама раскрывается глава, где ждёт награда, иначе — текущая.
const shownChapter = computed(() => openChapter.value ?? (chapters.value.find(c => c.unpaid) ?? chapters.value.find(c => c.current))?.index ?? null)
const missing = (price: number | null) => price !== null && farm.value.coins < price ? `Не хватает ${price - farm.value.coins} монет` : ''
// Монеты летят от места, где заработаны, к счёту; вместо текстовых уведомлений.
const coinPlate = ref<HTMLElement>(), coinPulse = ref(false)
const coinFlights = ref<{ id: number; x: number; y: number; dx: number; dy: number; delay: number }[]>([]), coinGains = ref<{ id: number; x: number; y: number; amount: number }[]>([])
let flightId = 0, pulseTimer: ReturnType<typeof setTimeout> | undefined
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
function flyCoins(from: { x: number; y: number }, amount: number) {
  if (amount <= 0) return
  const gain = ++flightId
  coinGains.value = [...coinGains.value, { id: gain, ...from, amount }]
  setTimeout(() => { coinGains.value = coinGains.value.filter(g => g.id !== gain) }, 1100)
  const plate = coinPlate.value?.getBoundingClientRect(), root = host.value?.getBoundingClientRect()
  if (calm || !plate || !root) return
  const to = { x: plate.left - root.left + 23, y: plate.top - root.top + plate.height / 2 }
  coinFlights.value = [...coinFlights.value, ...Array.from({ length: Math.min(8, Math.max(3, Math.ceil(amount / 3))) }, (_, i) => {
    const x = from.x + (i % 3 - 1) * 14, y = from.y - Math.floor(i / 3) * 10
    return { id: ++flightId, x, y, dx: to.x - x, dy: to.y - y, delay: i * 60 }
  })]
  clearTimeout(pulseTimer); pulseTimer = setTimeout(() => { coinPulse.value = true; setTimeout(() => { coinPulse.value = false }, 450) }, 650)
}
const hivePoint = (hiveId: number) => markers.value.hives[hiveId === extraHive.value?.id ? 1 : 0]!
let scene: Awaited<ReturnType<typeof createBlenderScene>> | undefined, disposed = false
let saveTimer: ReturnType<typeof setInterval> | undefined
let clock = 0, previous: number | null = null, noticeTimer: ReturnType<typeof setTimeout> | undefined, sceneRequest = 0
const options = (): PilotOptions => ({ playing: playing.value, fps: fps.value, count: count.value, route: route.value, showHive: mode.value === 'production' || showHive.value, showFlower: mode.value === 'production' || showFlower.value, showBoard: mode.value === 'flight' && showBoard.value, showWater: mode.value === 'production' || showWater.value })
function syncProduction() { scene?.setProduction(mode.value === 'production' ? session.game : null, (session.elapsedMs - session.game.lastUpdatedAt) / 1000, revision.value) }
function syncInteraction() { scene?.setInteraction({ selection: mode.value === 'production' ? selected.value : null, building: building.value && mode.value === 'production', siteChosen: siteChosen.value, buildKind: buildKind.value, boardOwned: trade.value.owned, boardPending: trade.value.pending }) }
watch([playing, fps, count, route, mode, showHive, showFlower, showBoard, showWater], () => { previous = null; scene?.setOptions(options()); syncProduction(); syncInteraction() })
watch([selected, building, siteChosen, buildKind, revision], syncInteraction)
// Временно, для плейтестов: стирает сохранение и начинает с пустой поляны.
let resetting = false
function resetProgress() {
  if (!confirm('Сбросить прогресс и начать заново?')) return
  resetting = true
  for (const key of ['idle-apiary.farm.save', 'idle-apiary.farm.save.backup']) localStorage.removeItem(key)
  location.reload()
}
function persist() {
  if (!persistence || resetting) return
  persistence.persist(encodeFarm(session, savedQuestProgress(questCard.value, { largestOrder: largestOrder.value, guideHidden: guideHidden.value, playing: playing.value, rewardsClaimed: Math.min(rewardsClaimed.value, questsDone.value) })))
  saveStatus.value = persistence.status
}
watch([playing, guideHidden], persist)
const checkpoint = () => `${session.trade.board}:${boardPending(session.trade)}:${session.trade.phase}:${session.trade.receipts[0]?.id ?? ''}`
function seek(event: Event) { playing.value = false; scene?.seek(Number((event.target as HTMLInputElement).value)) }
function say(text: string) { notice.value = text; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { notice.value = '' }, 4000) }
function select(value: SceneSelection) {
  questLog.value = false; buildMenu.value = false; selected.value = value
  if (value.kind === 'board' && session.trade.board && session.trade.unread) { inspectBoard(session.trade); revision.value++ }
  if (value.kind === 'board') persist()
  if (value.kind === 'site') siteChosen.value = true
  else { building.value = false; siteChosen.value = false }
}
function openBuild(kind?: BuildKind) {
  questLog.value = false
  if (!kind) { buildMenu.value = true; building.value = false; siteChosen.value = false; selected.value = null; return }
  buildMenu.value = false; buildKind.value = kind
  building.value = true; siteChosen.value = false; selected.value = null; syncInteraction()
  const point = scene?.siteScreenPoint(); if (point) markerPosition.value = point
  scene?.focusSite()
}
function guideFlower() { const bed = session.game.flowers[0]; if (bed) { select({ kind: 'flower', id: bed.id }); scene?.zoomIn() } else openBuild('flower') }
function closePanel() { building.value = false; buildMenu.value = false; siteChosen.value = false; selected.value = null }
// Награды за засчитанные цели копятся; игрок забирает их в окне пути. Сюда же позже встанет удвоение за рекламу.
const rewardsClaimed = ref(Math.min(restored?.progress.rewardsClaimed ?? restored?.progress.questIndex ?? 0, restored?.progress.questIndex ?? 0))
const claimable = computed(() => Math.max(0, questsDone.value - rewardsClaimed.value))
const claimTotal = computed(() => unclaimedReward(rewardsClaimed.value, questsDone.value))
function claimRewards(event: MouseEvent) {
  const total = claimTotal.value
  if (!total) return
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect(), root = host.value!.getBoundingClientRect()
  grantQuestReward(session, total); sfx.coins(total); rewardsClaimed.value = questsDone.value; revision.value++
  flyCoins({ x: box.left - root.left + box.width / 2, y: box.top - root.top + box.height / 2 }, total)
  persist()
}
function guideAction() {
  const action = guide.value?.action
  if (action === 'journey') { questLog.value = true; openChapter.value = null; return }
  questLog.value = false
  if (action === 'build-board') {
    if (trade.value.owned || trade.value.pending) { select({ kind: 'board' }); scene?.focusBoard() }
    else openBuild('board')
  } else if (action === 'build-hive') {
    if (hiveBuilt.value) { const hive = extraHive.value ?? session.game.hives[0]!; select({ kind: 'hive', id: hive.id }) }
    else openBuild('hive')
  } else if (action === 'build-bed' || action === 'flower') {
    const bed = session.game.flowers[0]
    if (bed) { select({ kind: 'flower', id: bed.id }); scene?.zoomIn() } else openBuild('flower')
  } else if (action === 'board') { select({ kind: 'board' }); scene?.focusBoard() }
  else {
    const hive = action === 'second-hive' ? extraHive.value : action === 'weaker-hive' ? [...session.game.hives].sort((a, b) => a.level - b.level)[0] : session.game.hives[0]
    if (hive) { select({ kind: 'hive', id: hive.id }); if (hive !== extraHive.value) scene?.zoomIn() }
    else openBuild('hive')
  }
}
/** Место на карте одно, поэтому выбор и подтверждение — одно нажатие. */
function confirmBuild() {
  const slotId = buildSlot(session.game, buildKind.value)
  if (!slotId) return
  if (!siteChosen.value) select({ kind: 'site', slotId })
  build()
}
function build() {
  if (!siteChosen.value || buildUnavailable.value) return
  if (buildKind.value === 'board') {
    if (buildBoard(session.trade)) { revision.value++; select({ kind: 'board' }) }
    else say('Не удалось заказать доску. Проверьте свободные монеты.')
  } else if (buildKind.value === 'flower') {
    const result = buildBlenderBed(session); revision.value++
    if (result.ok) { select({ kind: 'flower', id: session.game.flowers[0]!.id }); sfx.build() }
    else say(ERROR_TEXT[result.error])
  } else {
    const result = buildBlenderHive(session); revision.value++
    if (result.ok) { select({ kind: 'hive', id: session.game.hives[session.game.hives.length - 1]!.id }); sfx.build() }
    else say(ERROR_TEXT[result.error])
  }
  syncProduction(); syncInteraction(); persist()
}
function accept(id: number) {
  if (takeOrder(session.trade, id)) revision.value++
  syncProduction(); syncInteraction(); persist()
}
function cancelOrder() {
  if (declineOrder(session.trade)) revision.value++
  syncProduction(); syncInteraction(); persist()
}
function act(kind: 'bee' | 'hive' | 'bed' | 'water' | 'harvest', hiveId = farm.value.hiveId) {
  const game = session.game, hive = game.hives.find(h => h.id === hiveId)!
  if (kind === 'harvest') {
    const before = game.coins
    commands.harvestHive(game, hive.id)
    if (game.coins > before) { sfx.coins(game.coins - before); flyCoins(hivePoint(hive.id), game.coins - before) }
  } else {
    const result = purchaseBlenderUpgrade(session, kind, hive.id)
    if (result.ok) { if (kind === 'water') sfx.splash(); else if (kind === 'bee') sfx.bee(); else sfx.build() }
    else { sfx.error(); say(ERROR_TEXT[result.error]) }
  }
  drainEvents(game); revision.value++; syncProduction(); persist()
}
function step(now: number) {
  if (disposed) return
  const beforeCheckpoint = checkpoint(), hadBoard = session.trade.board, receiptId = session.trade.receipts[0]?.id
  if (previous !== null && mode.value === 'production' && playing.value && !document.hidden) {
    if (advanceBlenderProduction(session, now - previous)) revision.value++
  }
  previous = now; syncProduction()
  const nextCard = advanceQuestCard(questCard.value, guide.value?.complete ?? false, now)
  if (nextCard !== questCard.value) {
    if (nextCard.index !== questCard.value.index) guideHidden.value = false
    questCard.value = nextCard
    if (nextCard.phase === 'done') sfx.quest() // награда не выдаётся сама: она ждёт в окне пути
    persist()
  }
  if (checkpoint() !== beforeCheckpoint) {
    if (!hadBoard && session.trade.board) sfx.build()
    const receipt = session.trade.receipts[0]
    if (receipt && receipt.id !== receiptId) { largestOrder.value = Math.max(largestOrder.value, receipt.amount); sfx.coins(receipt.reward); flyCoins(boardMarker.value, receipt.reward) }
    persist()
  }
  const points = scene?.markerPoints()
  if (points && [...points.hives, points.flower].some((p, i) => { const old = [...markers.value.hives, markers.value.flower][i]!; return Math.abs(p.x - old.x) > .1 || Math.abs(p.y - old.y) > .1 })) markers.value = points
  if (building.value) {
    const point = scene?.siteScreenPoint()
    if (point && (Math.abs(point.x - markerPosition.value.x) > .1 || Math.abs(point.y - markerPosition.value.y) > .1)) markerPosition.value = point
  }
  if (trade.value.owned || trade.value.pending) {
    const point = scene?.boardScreenPoint()
    if (point && (Math.abs(point.x - boardMarker.value.x) > .1 || Math.abs(point.y - boardMarker.value.y) > .1)) boardMarker.value = point
  }
  clock = requestAnimationFrame(step)
}
const visibility = () => { previous = null; if (document.hidden) persist() }
async function mountScene() {
  const request = ++sceneRequest
  ready.value = false; failure.value = ''; scene?.destroy(); scene = undefined
  try {
    const next = await createBlenderScene(host.value!, options(), value => { if (request === sceneRequest) status.value = value }, select)
    if (disposed || request !== sceneRequest) { next.destroy(); return }
    scene = next
    scene.setOptions(options()); syncProduction(); syncInteraction(); ready.value = true
  } catch (error) { if (!disposed && request === sceneRequest) failure.value = error instanceof Error ? error.message : String(error) }
}
onMounted(() => { void mountScene(); document.addEventListener('visibilitychange', visibility); window.addEventListener('pagehide', persist); saveTimer = setInterval(persist, 15_000); persist(); if (persistence?.loaded?.source === 'backup') say('Прогресс восстановлен из резервной копии'); clock = requestAnimationFrame(step) })
onBeforeUnmount(() => { persist(); clearInterval(saveTimer); window.removeEventListener('pagehide', persist); disposed = true; cancelAnimationFrame(clock); clearTimeout(noticeTimer); document.removeEventListener('visibilitychange', visibility); scene?.destroy() })
</script>

<template>
  <div class="blender-pilot" :class="{ 'blender-pilot--lab': lab, 'blender-pilot--panel': panelOpen }">
    <div ref="host" class="blender-pilot__canvas"></div>
    <div v-if="!ready" class="blender-pilot__loading" :role="failure ? 'alert' : 'status'">{{ failure || 'Открываем пасеку…' }}</div>

    <div class="blender-pilot__resources">
      <span ref="coinPlate" class="blender-pilot__plate" :class="{ 'blender-pilot__plate--pulse': coinPulse }" :aria-label="`Монеты: ${farm.balance}`"><i class="game-icon game-icon--coin" aria-hidden="true"></i>{{ farm.balance }}</span>
      <span class="blender-pilot__plate" :aria-label="`Мёд: ${farm.totalHoney}`"><i class="game-icon game-icon--jar" aria-hidden="true"></i>{{ farm.totalHoney }}</span>
    </div>
    <div class="blender-pilot__tools">
      <button v-if="!lab" class="game-button game-button--pill" :class="{ 'game-button--ready': claimable > 0 }" :aria-label="claimable ? `Открыть путь пасечника: наград ждёт ${claimable}` : 'Открыть путь пасечника'" @click="questLog = !questLog; guideHidden = false; openChapter = null"><i class="game-icon game-icon--star" aria-hidden="true"></i>{{ journey.label }}<span v-if="claimable" class="game-button__badge" aria-hidden="true">{{ claimable }}</span></button>
      <button v-if="!lab" class="game-button game-button--round" :aria-label="playing ? 'Пауза' : 'Продолжить'" @click="playing = !playing"><i class="game-icon" :class="playing ? 'game-icon--pause' : 'game-icon--play'" aria-hidden="true"></i></button>
      <button class="game-button game-button--round" :class="{ 'game-button--off': !musicOn }" :aria-label="musicOn ? 'Выключить музыку' : 'Включить музыку'" :aria-pressed="musicOn" @click="toggleMusic"><i class="game-icon game-icon--music" aria-hidden="true"></i></button>
      <button class="game-button game-button--round" :class="{ 'game-button--off': !soundOn }" :aria-label="soundOn ? 'Выключить звуки' : 'Включить звуки'" :aria-pressed="soundOn" @click="toggleSound"><i class="game-icon game-icon--sound" aria-hidden="true"></i></button>
      <button v-if="!lab" class="game-button game-button--plain game-button--danger" title="Временная кнопка для плейтестов" @click="resetProgress">Сброс</button>
      <a v-if="lab" class="game-button game-button--pill" href="/">К пасеке</a>
      <a v-else class="game-button game-button--round" href="/?lab=1" target="_blank" aria-label="Открыть лабораторию в новой вкладке"><i class="game-icon game-icon--gear" aria-hidden="true"></i></a>
    </div>

    <div v-if="!lab" class="blender-pilot__goals">
      <Transition name="quest-pop">
        <section v-if="guide && guide.action !== 'journey' && !guideHidden && questCard.phase !== 'gap'" :key="guide.id" class="blender-pilot__quest" :class="{ 'blender-pilot__quest--done': questCard.phase === 'done' }" aria-label="Текущая цель">
          <span class="blender-pilot__quest-ribbon">{{ questCard.phase === 'done' ? 'Выполнено' : `Задание ${questCard.index + 1}` }}</span>
          <button class="blender-pilot__quest-close" aria-label="Скрыть цель" @click="guideHidden = true"><i class="game-icon game-icon--close" aria-hidden="true"></i></button>
          <h2>{{ guide.title }}</h2>
          <div class="blender-pilot__quest-row">
            <div class="game-bar" role="progressbar" aria-label="Прогресс цели" :aria-valuenow="guide.progress" :aria-valuemax="guide.target" aria-valuemin="0"><span class="game-bar__fill" :style="{ width: `${guide.progress / guide.target * 100}%` }"></span><span class="game-bar__text">{{ guide.text }} · {{ guide.progress }}/{{ guide.target }}</span></div>
            <span class="blender-pilot__reward" :aria-label="`Награда: ${guide.reward} монет`">+{{ guide.reward }}<i class="game-icon game-icon--coin" aria-hidden="true"></i></span>
            <button v-if="questCard.phase !== 'done'" class="game-button game-button--go" :disabled="!ready" :aria-label="guide.actionText" :title="guide.actionText" @click="guideAction"><i class="game-icon game-icon--arrow" aria-hidden="true"></i></button>
          </div>
        </section>
      </Transition>
      <button v-if="trade.owned && trade.active" class="blender-pilot__order" :aria-label="`Заказ: ${trade.active.customer}. ${trade.phaseText}`" @click="select({ kind: 'board' }); scene?.focusBoard()">
        <i class="game-icon game-icon--board" aria-hidden="true"></i>
        <span class="blender-pilot__order-text"><b>{{ trade.active.customer }}</b><small>{{ trade.phaseText }}<template v-if="orderStep === 1"> · {{ trade.active.collected }}/{{ trade.active.amount }}</template></small></span>
        <span class="blender-pilot__order-dots" aria-hidden="true"><i v-for="n in 3" :key="n" :class="{ 'is-done': n < orderStep, 'is-current': n === orderStep }"></i></span>
      </button>
    </div>

    <template v-if="!lab && ready && !building">
      <button v-for="bubble in honeyBubbles" :key="bubble.id" class="blender-pilot__bubble" :class="{ 'blender-pilot__bubble--hint': hint === 'harvest' }" :style="{ left: `${bubble.point.x}px`, top: `${bubble.point.y}px` }" :aria-label="`Собрать мёд: ${bubble.honey}`" @click="act('harvest', bubble.id)"><i class="game-icon game-icon--jar" aria-hidden="true"></i>{{ bubble.honey }}</button>
      <button v-if="needsWater" class="blender-pilot__bubble blender-pilot__bubble--icon" :class="{ 'blender-pilot__bubble--hint': hint === 'water' }" :style="{ left: `${markers.flower.x}px`, top: `${markers.flower.y}px` }" aria-label="Полить цветник: сбор идёт медленно" @click="act('water')"><i class="game-icon game-icon--water" aria-hidden="true"></i></button>
      <button v-if="trade.owned && trade.unread && !trade.active" class="blender-pilot__bubble blender-pilot__bubble--alert" :class="{ 'blender-pilot__bubble--hint': hint === 'alert' }" :style="{ left: `${boardMarker.x}px`, top: `${boardMarker.y}px` }" aria-label="Доска объявлений: новые заказы" @click="select({ kind: 'board' })">!</button>
    </template>
    <i v-if="pointer" class="blender-pilot__pointer" :style="{ left: `${pointer.x}px`, top: `${pointer.y}px` }" aria-hidden="true"></i>
    <button v-if="building && !buildUnavailable && ready" class="game-button game-button--build blender-pilot__site" :class="{ 'game-button--hint': hint === 'site' }" :style="{ left: `${markerPosition.x}px`, top: `${markerPosition.y}px` }" :disabled="farm.coins < buildPrice" :aria-label="`Построить здесь: ${buildName} за ${buildPrice} монет`" @click="confirmBuild"><i class="game-icon game-icon--check" aria-hidden="true"></i>Построить · {{ buildPrice }}</button>

    <span v-for="gain in coinGains" :key="gain.id" class="blender-pilot__gain" :style="{ left: `${gain.x}px`, top: `${gain.y}px` }" aria-hidden="true">+{{ gain.amount }}</span>
    <i v-for="coin in coinFlights" :key="coin.id" class="game-icon game-icon--coin blender-pilot__coin-fly" :style="{ left: `${coin.x}px`, top: `${coin.y}px`, '--dx': `${coin.dx}px`, '--dy': `${coin.dy}px`, animationDelay: `${coin.delay}ms` }" aria-hidden="true" @animationend="coinFlights = coinFlights.filter(c => c.id !== coin.id)"></i>
    <p v-if="notice" class="blender-pilot__notice" role="alert">{{ notice }}</p>

    <div class="blender-pilot__dock">
      <button v-if="!lab" class="game-button game-button--build blender-pilot__build" :class="{ 'game-button--hint': hint === 'build' }" :disabled="!ready" @click="openBuild()"><i class="game-icon game-icon--hammer" aria-hidden="true"></i>Строить</button>
      <template v-if="ready">
        <button class="game-button game-button--round" aria-label="К дому" title="К дому" @click="scene?.startCamera()"><i class="game-icon game-icon--home" aria-hidden="true"></i></button>
        <button class="game-button game-button--round" aria-label="Вся пасека" title="Вся пасека" @click="scene?.resetCamera()"><i class="game-icon game-icon--expand" aria-hidden="true"></i></button>
        <button class="game-button game-button--round" aria-label="Приблизить" title="Приблизить" @click="scene?.zoomIn()"><i class="game-icon game-icon--zoom" aria-hidden="true"></i></button>
      </template>
    </div>
    <p v-if="!lab && ['blocked', 'conflict', 'error', 'memory'].includes(saveStatus)" class="blender-pilot__save blender-pilot__save--warning" role="status">{{ saveLabel }}</p>

    <aside v-if="panelOpen" class="blender-pilot__panel" aria-label="Выбранный объект">
      <template v-if="lab">
        <h2 class="blender-pilot__title">Лаборатория</h2>
        <nav class="blender-pilot__modes" aria-label="Режим сцены"><button class="game-button game-button--plain" :aria-pressed="mode === 'production'" @click="mode = 'production'">Производство</button><button class="game-button game-button--plain" :aria-pressed="mode === 'flight'" @click="mode = 'flight'">Тест полёта</button></nav>
      </template>

      <template v-if="mode === 'production'">
        <template v-if="buildMenu || building">
          <header class="blender-pilot__head"><span class="blender-pilot__avatar"><i class="game-icon game-icon--hammer-dark" aria-hidden="true"></i></span><div><h2 class="blender-pilot__title">Стройка</h2><p class="blender-pilot__sub">Выберите постройку</p></div><button class="game-button game-button--close" aria-label="Закрыть панель" @click="closePanel"><i class="game-icon game-icon--close" aria-hidden="true"></i></button></header>
          <button class="game-button game-button--row" :class="{ 'game-button--picked': building && buildKind === 'hive', 'game-button--hint': hint === 'row-hive' }" :aria-pressed="building && buildKind === 'hive'" :disabled="hiveBuilt" @click="openBuild('hive')"><img class="game-button__picture" :src="hiveIcon" alt=""><span class="game-button__text"><b>{{ session.game.hives.length ? 'Второй улей' : 'Улей' }}</b><small>{{ hiveBuilt ? 'Оба улья построены' : `Дом для пчёл, до ${hiveBees(CONFIG, { level: 1 })} пчёл` }}</small></span><span class="game-button__price"><template v-if="!hiveBuilt"><i class="game-icon game-icon--coin" aria-hidden="true"></i>{{ farm.hivePrice }}</template><i v-else class="game-icon game-icon--check" aria-hidden="true"></i></span></button>
          <button class="game-button game-button--row" :class="{ 'game-button--picked': building && buildKind === 'flower', 'game-button--hint': hint === 'row-flower' }" :aria-pressed="building && buildKind === 'flower'" :disabled="bedBuilt" @click="openBuild('flower')"><i class="game-icon game-icon--flower" aria-hidden="true"></i><span class="game-button__text"><b>Цветник</b><small>{{ bedBuilt ? 'Уже разбит' : 'Клевер: нектар для пчёл' }}</small></span><span class="game-button__price"><template v-if="!bedBuilt"><i class="game-icon game-icon--coin" aria-hidden="true"></i>{{ farm.bedPrice }}</template><i v-else class="game-icon game-icon--check" aria-hidden="true"></i></span></button>
          <button class="game-button game-button--row" :class="{ 'game-button--picked': building && buildKind === 'board', 'game-button--hint': hint === 'row-board' }" :aria-pressed="building && buildKind === 'board'" :disabled="trade.owned || trade.pending" @click="openBuild('board')"><i class="game-icon game-icon--board" aria-hidden="true"></i><span class="game-button__text"><b>Доска объявлений</b><small>{{ trade.owned ? 'Уже построена' : trade.pending ? 'Устанавливается' : 'Заказы жителей долины' }}</small></span><span class="game-button__price"><i class="game-icon game-icon--coin" aria-hidden="true"></i>{{ SLICE_RULES.boardPrice }}</span></button>
          <template v-if="building">
            <p class="blender-pilot__text">Место показано на карте. Нажмите на него или на кнопку ниже.</p>
            <button class="game-button game-button--build game-button--wide" :disabled="!ready || buildUnavailable || farm.coins < buildPrice" @click="confirmBuild">Построить · {{ buildPrice }} <i class="game-icon game-icon--coin" aria-hidden="true"></i></button>
            <p v-if="farm.coins < buildPrice" class="blender-pilot__warning">Не хватает {{ buildPrice - farm.coins }} монет</p>
          </template>
          <p v-if="!building && hiveBuilt && bedBuilt && (trade.owned || trade.pending)" class="blender-pilot__text">В этой главе всё построено.</p>
          <button class="game-button game-button--plain" @click="closePanel">{{ building ? 'Отмена' : 'Закрыть' }}</button>
        </template>

        <template v-else-if="selected?.kind === 'board'">
          <header class="blender-pilot__head"><span class="blender-pilot__avatar"><i class="game-icon game-icon--board" aria-hidden="true"></i></span><div><h2 class="blender-pilot__title">Доска</h2><p class="blender-pilot__sub">{{ trade.pending ? 'Устанавливается' : trade.active ? 'Заказ выполняется' : 'Заказы жителей долины' }}</p></div><button class="game-button game-button--close" aria-label="Закрыть панель" @click="closePanel"><i class="game-icon game-icon--close" aria-hidden="true"></i></button></header>
          <p v-if="trade.pending" class="blender-pilot__text">Устанавливаем доску…</p>
          <template v-else-if="trade.owned && trade.active">
            <ol class="blender-pilot__steps" :aria-label="`Этап ${orderStep} из 3`"><li v-for="(name, i) in ['Сбор мёда', 'Упаковка', 'Передача']" :key="name" :class="{ 'is-done': i + 1 < orderStep, 'is-current': i + 1 === orderStep }"><span><i v-if="i + 1 < orderStep" class="game-icon game-icon--check" aria-hidden="true"></i><template v-else>{{ i + 1 }}</template></span>{{ name }}</li></ol>
            <article class="blender-pilot__card">
              <h3>{{ trade.active.customer }}</h3>
              <p class="blender-pilot__text">{{ trade.phaseText }}</p>
              <div class="game-bar" role="progressbar" aria-label="Собрано для заказа" :aria-valuenow="trade.active.collected" :aria-valuemax="trade.active.amount" aria-valuemin="0"><span class="game-bar__fill" :style="{ width: `${trade.active.collected / trade.active.amount * 100}%` }"></span><span class="game-bar__text">Собрано {{ trade.active.collected }} из {{ trade.active.amount }} мёда</span></div>
              <p v-if="trade.active.stock || trade.active.missing" class="blender-pilot__text"><template v-if="trade.active.stock">Готово в ульях: {{ trade.active.stock }}. </template><template v-if="trade.active.missing">Осталось произвести: {{ trade.active.missing }}.</template></p>
              <p class="blender-pilot__pay">Оплата после передачи<b>{{ trade.active.reward }} <i class="game-icon game-icon--coin" aria-hidden="true"></i></b></p>
            </article>
            <button v-if="trade.phase === 'gathering'" class="game-button game-button--plain game-button--danger" @click="cancelOrder">Отказаться от заказа</button>
          </template>
          <template v-else-if="trade.owned">
            <p v-if="trade.receipt" class="blender-pilot__text">Выдан заказ: {{ trade.receipt.customer }}, получено {{ trade.receipt.reward }} монет.</p>
            <article v-for="offer in trade.offers" :key="offer.id" class="blender-pilot__offer">
              <div>
                <h3>{{ offer.customer }}</h3>
                <p v-for="row in offer.rows" :key="row.variety" class="blender-pilot__want"><i class="game-icon game-icon--jar" aria-hidden="true"></i>{{ row.want }} мёда · есть {{ Math.min(row.want, offer.stock) }}</p>
                <p class="blender-pilot__pay">Оплата {{ offer.reward }}<i class="game-icon game-icon--coin" aria-hidden="true"></i><span class="blender-pilot__tag blender-pilot__tag--bonus">+{{ offer.premium }} к продаже</span></p>
              </div>
              <button class="game-button game-button--primary game-button--small" :class="{ 'game-button--hint': hint === 'accept' && offer === trade.offers[0] }" :aria-label="`Взять заказ: ${offer.customer}`" @click="accept(offer.id)">Взять</button>
            </article>
          </template>
        </template>

        <template v-else-if="selected?.kind === 'flower'">
          <header class="blender-pilot__head"><span class="blender-pilot__avatar"><i class="game-icon game-icon--flower" aria-hidden="true"></i></span><div><h2 class="blender-pilot__title">{{ farm.varietyName }}</h2><p class="blender-pilot__sub">Цветник</p><div class="blender-pilot__pips" role="img" :aria-label="`Уход ${farm.flowerLevel} из ${farm.flowerLevelMax}`" :title="`Уход ${farm.flowerLevel} из ${farm.flowerLevelMax}. Улучшение даёт больше нектара и мест для сбора`"><span v-for="n in farm.flowerLevelMax" :key="n" :class="{ 'is-on': n <= farm.flowerLevel }"></span></div></div><button class="game-button game-button--close" aria-label="Закрыть панель" @click="closePanel"><i class="game-icon game-icon--close" aria-hidden="true"></i></button></header>
          <div class="blender-pilot__chips"><div><i class="game-icon game-icon--drop" aria-hidden="true"></i><b>{{ Math.floor(farm.flowerNectar) }}</b><small>/ {{ farm.flowerMax }}</small></div><div><i class="game-icon game-icon--bee" aria-hidden="true"></i><b>{{ farm.occupied }}</b><small>/ {{ farm.flowerSlots }} мест</small></div></div>
          <div v-if="farm.water > 0" class="blender-pilot__card blender-pilot__card--water"><h3>Полито: {{ waterEffect.toLowerCase() }}</h3><div class="game-bar game-bar--water" role="progressbar" aria-label="Действие полива" :aria-valuenow="Math.ceil(farm.water)" :aria-valuemax="CONFIG.waterDuration" aria-valuemin="0"><span class="game-bar__fill" :style="{ width: `${farm.water / CONFIG.waterDuration * 100}%` }"></span><span class="game-bar__text">Осталось {{ formatDuration(farm.water) }}</span></div></div>
          <p v-else class="blender-pilot__text">Полив: {{ waterEffect.toLowerCase() }} на {{ CONFIG.waterDuration }} с.</p>
          <button class="game-button game-button--primary game-button--wide" :class="{ 'game-button--hint': hint === 'water' }" :disabled="!ready || farm.water > 0" @click="act('water')">{{ farm.water > 0 ? 'Полито' : 'Полить цветник' }} <i v-if="farm.water <= 0" class="game-icon game-icon--water" aria-hidden="true"></i></button>
          <h3 class="blender-pilot__label">Улучшения</h3>
          <button class="game-button game-button--row" :class="{ 'game-button--hint': hint === 'bed-care' }" :disabled="!ready || farm.bedUpgrade === null || farm.coins < farm.bedUpgrade" @click="act('bed')"><i class="game-icon game-icon--flower" aria-hidden="true"></i><span class="game-button__text"><b>Улучшить уход</b><small>{{ farm.nextFlowerMax ? `Нектар до ${farm.nextFlowerMax}, мест до ${farm.nextFlowerSlots}` : 'Уход на максимуме' }}</small><em v-if="missing(farm.bedUpgrade)">{{ missing(farm.bedUpgrade) }}</em></span><span class="game-button__price"><template v-if="farm.bedUpgrade !== null"><i class="game-icon game-icon--coin" aria-hidden="true"></i>{{ farm.bedUpgrade }}</template><i v-else class="game-icon game-icon--check" aria-hidden="true"></i></span></button>
        </template>

        <template v-else-if="selected?.kind === 'hive' || lab">
          <header class="blender-pilot__head"><span class="blender-pilot__avatar"><img :src="hiveIcon" alt=""></span><div><h2 class="blender-pilot__title">Улей {{ farm.hiveNumber }}</h2><p class="blender-pilot__sub">{{ farm.honeyName }}</p><div class="blender-pilot__pips" role="img" :aria-label="`Уровень ${farm.level} из ${farm.levelMax}`" :title="`Уровень ${farm.level} из ${farm.levelMax}. Надставка добавляет места для пчёл и ускоряет переработку`"><span v-for="n in farm.levelMax" :key="n" :class="{ 'is-on': n <= farm.level }"></span></div></div><button v-if="!lab" class="game-button game-button--close" aria-label="Закрыть панель" @click="closePanel"><i class="game-icon game-icon--close" aria-hidden="true"></i></button></header>
          <div class="blender-pilot__chips"><div><i class="game-icon game-icon--bee" aria-hidden="true"></i><b>{{ farm.crew }}</b><small>/ {{ farm.crewMax }} пчёл</small></div><div><i class="game-icon game-icon--jar" aria-hidden="true"></i><b>{{ farm.honey }}</b><small>/ {{ farm.honeyMax }} мёда</small></div></div>
          <div class="blender-pilot__meter"><i class="game-icon game-icon--drop" aria-hidden="true"></i><div class="game-bar game-bar--nectar" role="progressbar" aria-label="Нектар" :aria-valuenow="farm.nectar" :aria-valuemax="farm.nectarMax" aria-valuemin="0"><span class="game-bar__fill" :style="{ width: `${farm.nectar / farm.nectarMax * 100}%` }"></span><span class="game-bar__text">Нектар {{ farm.nectar }}/{{ farm.nectarMax }}<template v-if="farm.reserved"> · ещё {{ farm.reserved }} в пути</template></span></div></div>
          <div class="blender-pilot__meter"><i class="game-icon game-icon--jar" aria-hidden="true"></i><div class="game-bar game-bar--honey" role="progressbar" aria-label="Переработка нектара" :aria-valuenow="Math.round((farm.processing ?? 0) * 100)" aria-valuemax="100" aria-valuemin="0"><span class="game-bar__fill" :style="{ width: `${(farm.processing ?? 0) * 100}%` }"></span><span class="game-bar__text">{{ farm.processing === null ? 'Ждём нектар' : 'Переработка в мёд' }}</span></div></div>
          <button class="game-button game-button--primary game-button--wide" :class="{ 'game-button--hint': hint === 'harvest' }" :disabled="!ready || farm.honey === 0" @click="act('harvest')">{{ farm.honeyReserved ? 'Собрать мёд' : 'Продать мёд' }} <span v-if="farm.honeyValue > 0">+{{ farm.honeyValue }} <i class="game-icon game-icon--coin" aria-hidden="true"></i></span></button>
          <p v-if="farm.honeyReserved" class="blender-pilot__text">В заказ уйдёт: {{ farm.honeyReserved }}</p>
          <p v-if="farm.shortAdvice" class="blender-pilot__advice" :title="farm.advice">{{ farm.shortAdvice }}<button v-if="farm.bedLimited" class="blender-pilot__link" @click="guideFlower">{{ bedBuilt ? 'К цветнику' : 'Построить' }} →</button></p>
          <h3 class="blender-pilot__label">Улучшения</h3>
          <button class="game-button game-button--row" :class="{ 'game-button--hint': hint === 'bee' }" :disabled="!ready || farm.coins < farm.beePrice || farm.crew >= farm.crewMax" @click="act('bee')"><i class="game-icon game-icon--bee" aria-hidden="true"></i><span class="game-button__text"><b>Добавить пчелу</b><small>{{ farm.crew >= farm.crewMax ? 'Улей полон' : `Сборщиц: ${farm.crew} → ${farm.crew + 1}` }}</small><em v-if="farm.crew < farm.crewMax && missing(farm.beePrice)">{{ missing(farm.beePrice) }}</em></span><span class="game-button__price"><i class="game-icon game-icon--coin" aria-hidden="true"></i>{{ farm.beePrice }}</span></button>
          <button class="game-button game-button--row" :class="{ 'game-button--hint': hint === 'upgrade' }" :disabled="!ready || farm.hiveUpgrade === null || farm.coins < farm.hiveUpgrade" @click="act('hive')"><i class="game-icon game-icon--box" aria-hidden="true"></i><span class="game-button__text"><b>Надставка</b><small>{{ farm.nextCrewMax ? `Пчёл до ${farm.nextCrewMax}, мёда до ${farm.nextHoneyMax}` : 'Улей полностью улучшен' }}</small><em v-if="missing(farm.hiveUpgrade)">{{ missing(farm.hiveUpgrade) }}</em></span><span class="game-button__price"><template v-if="farm.hiveUpgrade !== null"><i class="game-icon game-icon--coin" aria-hidden="true"></i>{{ farm.hiveUpgrade }}</template><i v-else class="game-icon game-icon--check" aria-hidden="true"></i></span></button>
        </template>
        <p v-if="trade.reservedCoins" class="blender-pilot__text">На установку отложено: {{ trade.reservedCoins }} монет</p>
      </template>

      <template v-else>
        <section class="blender-pilot__lab"><h3 class="blender-pilot__label">Рейс за нектаром</h3><p class="blender-pilot__text">{{ phaseText }} · улей → цветник → улей</p><div class="blender-pilot__modes"><button class="game-button game-button--plain" @click="playing = !playing">{{ playing ? 'Пауза' : 'Продолжить' }}</button><button class="game-button game-button--plain" @click="scene?.seek(0); playing = true">Сначала</button></div><label class="blender-pilot__field">Момент рейса: {{ status.seconds.toFixed(1) }} / {{ FLIGHT_SECONDS }} с<input aria-label="Момент рейса" type="range" min="0" :max="FLIGHT_SECONDS" step="0.01" :value="status.seconds" :disabled="!ready" @input="seek"></label></section>
        <section class="blender-pilot__lab"><h3 class="blender-pilot__label">Пчёлы</h3><label class="blender-pilot__field">Взмахи крыльев<select v-model.number="fps"><option :value="24">A · 3 взмаха/с</option><option :value="48">B · 6 взмахов/с</option></select></label><label class="blender-pilot__field">В полёте<select v-model.number="count"><option :value="1">Одна пчела</option><option :value="3">Три пчелы</option></select></label><label class="blender-pilot__check"><input v-model="route" type="checkbox"> Показать траекторию</label><h3 class="blender-pilot__label">Слои сцены</h3><label class="blender-pilot__check"><input v-model="showHive" type="checkbox"> Показать улей</label><label class="blender-pilot__check"><input v-model="showFlower" type="checkbox"> Показать цветник</label><label class="blender-pilot__check"><input v-model="showBoard" type="checkbox"> Показать доску</label><label class="blender-pilot__check"><input v-model="showWater" type="checkbox"> Показать воду</label></section>
      </template>
    </aside>

    <div v-if="questLog && !lab" class="blender-pilot__shade" @click.self="questLog = false">
      <section class="blender-pilot__journey" role="dialog" aria-modal="true" aria-label="Путь пасечника">
        <header class="blender-pilot__journey-head"><h2 class="blender-pilot__title">Путь пасечника</h2><div class="game-bar" role="progressbar" aria-label="Пройдено пути" :aria-valuenow="Math.round(journey.share * 100)" aria-valuemax="100" aria-valuemin="0"><span class="game-bar__fill" :style="{ width: `${journey.share * 100}%` }"></span><span class="game-bar__text">Глава {{ journey.chapter }} из {{ chapters.length }}</span></div><button class="game-button game-button--close" aria-label="Закрыть" @click="questLog = false"><i class="game-icon game-icon--close" aria-hidden="true"></i></button></header>
        <article v-for="chapter in chapters" :key="chapter.index" class="blender-pilot__chapter" :class="{ 'blender-pilot__chapter--done': chapter.done, 'blender-pilot__chapter--current': chapter.current, 'blender-pilot__chapter--locked': chapter.locked }">
          <button class="blender-pilot__chapter-head" :disabled="chapter.locked" :aria-expanded="shownChapter === chapter.index" @click="openChapter = shownChapter === chapter.index ? -1 : chapter.index">
            <span class="blender-pilot__chapter-badge"><i v-if="chapter.done" class="game-icon game-icon--check" aria-hidden="true"></i><template v-else>{{ chapter.index + 1 }}</template></span>
            <span class="blender-pilot__chapter-name"><small>Глава {{ chapter.index + 1 }}</small>{{ chapter.name }}</span>
            <span class="blender-pilot__chapter-note">{{ chapter.done ? 'Пройдена' : chapter.current ? `${chapter.doneCount} / ${chapter.quests.length}` : chapter.soon ? 'Скоро' : 'Закрыта' }}</span>
          </button>
          <p v-if="shownChapter === chapter.index && chapter.current && chapter.free" class="blender-pilot__text blender-pilot__chapter-hint">Цели можно выполнять в любом порядке.</p>
          <ul v-if="shownChapter === chapter.index && !chapter.locked" class="blender-pilot__tasks"><li v-for="quest in chapter.quests" :key="quest.id" :class="{ 'is-done': quest.done, 'is-current': quest.current, 'is-ready': quest.unpaid }"><span><i v-if="quest.done" class="game-icon game-icon--check" aria-hidden="true"></i></span>{{ quest.text }}<template v-if="quest.current"> · {{ quest.progress }}/{{ quest.target }}</template><template v-if="quest.unpaid"> · награда ждёт</template><b v-if="!quest.done || quest.unpaid">+{{ quest.reward }}<i class="game-icon game-icon--coin" aria-hidden="true"></i></b></li></ul>
        </article>
        <footer v-if="claimable"><button class="game-button game-button--primary game-button--wide" @click="claimRewards">{{ claimable > 1 ? `Забрать награды (${claimable})` : 'Забрать награду' }} <span>+{{ claimTotal }} <i class="game-icon game-icon--coin" aria-hidden="true"></i></span></button></footer>
        <footer v-else-if="guide && guide.action !== 'journey' && questCard.phase === 'active'"><button class="game-button game-button--build game-button--wide" @click="guideAction">К цели: {{ guide.text.toLowerCase() }}</button></footer>
      </section>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
