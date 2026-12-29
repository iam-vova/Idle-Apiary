<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { sfx } from '../../audio/sfx'
import { useCoinFlights } from '../../composables/useCoinFlights'
import { useQuestJourney } from '../../composables/useQuestJourney'
import * as commands from '../../game/commands/commands'
import { drainEvents, type GameEvent } from '../../game/commands/events'
import { CONFIG, VARIETIES, honeyCapacity, waterDurationOf, type Variety } from '../../game/model/config'
import type { Good } from '../../game/model/state'
import {
  boardPending,
  buyerEta,
  declineOrder,
  inspectBoard,
  isFestivalOrder,
  refreshOffers,
  startFestival,
  buildFestival,
  festivalHoney,
  FESTIVAL,
  takeOrder,
  upgradeBoard,
  dropQueued,
  SLICE_RULES,
} from '../../game/slice/homestead'
import { layerOf, secondHive, type SceneSelection } from '../../rendering/blender/farm-layout'
import { buildSlot, type BuildKind } from '../../game/world/build-sites'
import { createBlenderScene, type SceneOptions, type SceneSound } from '../../rendering/blender/scene'
import {
  advanceBlenderProduction,
  createBlenderProduction,
  buyLavenderSeeds,
  buyBuckwheatSeeds,
} from '../../services/blender-production'
import { upgradeCards, upgradeRows, type FarmAction, type UpgradeAction } from '../../view-models/upgrade-offers'
import { chapterPreset } from '../../services/chapter-preset'
import { CAMPAIGN_RULES, JAR_SCENARIO_RULES, STATUE_SCENARIO_RULES } from '../../services/scenario-rules'
import { buildOptions } from '../../services/blender-build'
import { decodeFarm, encodeFarm, savedQuestProgress, type FarmProgress } from '../../services/blender-save'
import { createSnapshotPersistence } from '../../services/storage'
import { currentScenario, skipMenuOnce, switchScenario, takeSkipMenu } from '../../services/scenario-choice'
import {
  jarUnlockAt,
  createJarProduction,
  goalCaps,
  jarBuildOptions,
  jarFill,
  setJarShare,
} from '../../services/jar-production'
import { decodeJar, encodeJar } from '../../services/jar-save'
import { jarMilestoneText, jarView } from '../../view-models/jar-view'
import { goalCapsOf, grantJarRewards } from '../../game/slice/jar'
import JarCard from '../JarCard/JarCard.vue'
import JarPanel from '../JarPanel/JarPanel.vue'
import StatuePanel from '../StatuePanel/StatuePanel.vue'
import { barsRate, statueMelterView, statueView } from '../../view-models/statue-view'
import { STATUE_PARTS, buildPedestal, partOf, revealStatue, startPart, upgradeWorkshop } from '../../game/slice/statue'
import JarFinale from '../JarFinale/JarFinale.vue'
import { farmView, tradeView, coins } from '../../view-models/blender-farm'
import { BUILD_QUESTS, hintText, tutorialHint } from '../../view-models/blender-hint'
import { ERROR_TEXT } from '../../view-models/errors'
import { FESTIVAL_QUESTS, blenderQuest, chapterStart } from '../../view-models/blender-quests'
import BoardPanel from '../BoardPanel/BoardPanel.vue'
import BuildPanel from '../BuildPanel/BuildPanel.vue'
import FlowerPanel from '../FlowerPanel/FlowerPanel.vue'
import { GLADE, type Guest } from '../../game/model/glade'
import { useGlade } from '../../composables/useGlade'
import GameTools from '../GameTools/GameTools.vue'
import BeeBook from '../BeeBook/BeeBook.vue'
import AwayReport from '../AwayReport/AwayReport.vue'
import { awayMs, stampAway } from '../../services/away'
import { awayCoins } from '../../view-models/away'
import { addCandles, discoverBee, discoverHoney, loadCollection, type BeeKind } from '../../services/bee-collection'
import {
  BEE_SKIN,
  WAX_CANDLES,
  bookCells,
  bookNews,
  dewReady,
  hasNews,
  rareCandidates,
} from '../../view-models/bee-book'
import { availableLooks, hiveLook } from '../../view-models/hive-looks'
import { beeLookPage } from '../../rendering/spine/assets'
import type { RareBeeKind } from '../../game/model/state'
import HivePanel from '../HivePanel/HivePanel.vue'
import WellPanel from '../WellPanel/WellPanel.vue'
import FestivalPanel from '../FestivalPanel/FestivalPanel.vue'
import WorkshopPanel from '../WorkshopPanel/WorkshopPanel.vue'
import MelterPanel from '../MelterPanel/MelterPanel.vue'
import { melterView } from '../../view-models/melter-view'
import { formatDuration } from '../../view-models/slice-orders'
import { upgradeBlenderMelter } from '../../services/blender-production'
import { crazyCompletion, crazyGameplay, crazyHappytime, crazyLoading } from '../../services/crazygames'
import { yandexGameplay, yandexReady } from '../../services/yandex-games'
import ShopBar from '../ShopBar/ShopBar.vue'
import FestivalFinale, { type FinaleStats } from '../FestivalFinale/FestivalFinale.vue'
import FestivalShow from '../FestivalShow/FestivalShow.vue'
import LoadingScreen from '../LoadingScreen/LoadingScreen.vue'
import KeeperDialog from '../KeeperDialog/KeeperDialog.vue'
import KeeperLine from '../KeeperLine/KeeperLine.vue'
import ChapterBanner from '../ChapterBanner/ChapterBanner.vue'
import KeeperPanel from '../KeeperPanel/KeeperPanel.vue'
import HousePanel from '../HousePanel/HousePanel.vue'
import { keeperAdvice, type AdviceTarget, type KeeperAdvice } from '../../view-models/blender-bottleneck'
import { bedKindOf } from '../../view-models/hive-status'
import { houseJournal } from '../../view-models/blender-house'
import TutorialCoach from '../TutorialCoach/TutorialCoach.vue'
import {
  chapterLine,
  introOf,
  markSeen,
  skipTutorial,
  tutorialSkipped,
  wasSeen,
  type IntroId,
} from '../../services/onboarding'
import { useLocale } from '../../composables/useLocale'
import type { MessageKey } from '../../i18n'
import JourneyModal from '../JourneyModal/JourneyModal.vue'
import SettingsModal from '../SettingsModal/SettingsModal.vue'
import { useAudioGestures } from '../../composables/useAudioControls'
import type { ScenarioState } from '../ScenarioMenu/ScenarioMenu.vue'
import { formatPlayTime, loadRecords, recordFinish, type ScenarioId } from '../../services/scenario-records'
import {
  achievementProgress,
  loadAchievements,
  loadAchievementsSeen,
  saveAchievements,
  unlockAchievements,
  unlockTapAchievement,
  type TapAchievementId,
  type Achievement,
} from '../../services/achievements'
import AchievementToast from '../AchievementToast/AchievementToast.vue'
import type { Cheat } from '../CheatPanel/CheatPanel.vue'
import MapMarkers from '../MapMarkers/MapMarkers.vue'
import GoldenComb from '../GoldenComb/GoldenComb.vue'
import DewDrop from '../DewDrop/DewDrop.vue'
import MiniGameBadge from '../MiniGameBadge/MiniGameBadge.vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import WaxPourGame from '../WaxPourGame/WaxPourGame.vue'
import { type WaxItem } from '../../services/wax-pour-game'
import { grantWaxGoods, isWaxGood } from '../../game/slice/melter'
import CrankGame from '../CrankGame/CrankGame.vue'
import { CRANK_COOLDOWN_SEC, CRANK_FIRST_SEC, crankBoostSec } from '../../services/crank-game'
import {
  COMB_BOOST_SEC,
  COMB_LIFETIME_SEC,
  EVENT_EVERY_SEC,
  EVENT_FIRST_SEC,
  availableEvents,
  boostLeft,
  catCoins,
  catJarHoney,
  catStatueBars,
  catchSwarm as catchSwarmEvent,
  collectComb,
  collectCrank,
  eventDelay,
  pickEvent,
  type MapEvent,
} from '../../services/map-events'
import OrderTracker from '../OrderTracker/OrderTracker.vue'
import QuestCard from '../QuestCard/QuestCard.vue'
import FestivalHoney from '../FestivalHoney/FestivalHoney.vue'
import { festivalStepTitle } from '../../view-models/festival-steps'
import { questIcon } from '../../services/quest-icons'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GamePanel from '../../ui/GamePanel/GamePanel.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

type Scene = Awaited<ReturnType<typeof createBlenderScene>>
type Point = { x: number; y: number }

/** Загруженный сценарий: «Маленькая пасека» (кампания), «Большая банка» или «Восковой шедевр». Смена — перезагрузка. */
const SCENARIO = currentScenario()
// звук и музыка включаются первым жестом игрока в любом месте, а не только в окне настроек
useAudioGestures()
/** Сценарий с целью на карте (банка или статуя): у них общий двигатель, отметки открытий и плашка цели. */
const JAR = SCENARIO !== 'apiary'
const GOAL = SCENARIO === 'statue' ? 'statue' : 'jar'
/** Слова плашки, карточки и подсказок: банка или статуя. */
const { t } = useLocale()
const goalText = () =>
  GOAL === 'statue'
    ? { of: t('hud.pilot.goal.statueOf'), unlock: t('hud.pilot.goal.statueUnlock') }
    : { of: t('hud.pilot.goal.jarOf'), unlock: t('hud.pilot.goal.jarUnlock') }
/** Правила сценария: места стройки, стройка и покупки. Экономика банки живёт в конфиге её сессии. */
const RULES = GOAL === 'statue' && JAR ? STATUE_SCENARIO_RULES : JAR ? JAR_SCENARIO_RULES : CAMPAIGN_RULES
const CAMPAIGN_KEYS = { main: 'idle-apiary.farm.save', backup: 'idle-apiary.farm.save.backup' }
const SAVE_KEYS = JAR ? { main: `idle-apiary.${GOAL}.save`, backup: `idle-apiary.${GOAL}.save.backup` } : CAMPAIGN_KEYS
const SAVE_WARNING_IDS = ['memory', 'blocked', 'conflict', 'error'] as const
const saveWarning = (status: string) =>
  (SAVE_WARNING_IDS as readonly string[]).includes(status)
    ? t(`hud.pilot.save.${status as (typeof SAVE_WARNING_IDS)[number]}`)
    : ''

// --- Сохранение и состояние игры ---
const persistence = JAR
  ? createSnapshotPersistence(SAVE_KEYS, { decode: (raw) => decodeJar(raw, GOAL) })
  : createSnapshotPersistence(SAVE_KEYS, { decode: decodeFarm })
const restored = persistence?.loaded?.data
const saved = (restored as { progress?: FarmProgress } | undefined)?.progress
const saveStatus = ref<string>(persistence?.status ?? 'memory')

const session = restored?.session ?? (JAR ? createJarProduction(GOAL) : createBlenderProduction(true))
// Предложения доски из сохранения — по нынешним видам заказов (малый, обычный, крупный).
if (restored && !JAR) refreshOffers(session.homestead)
/** Состояние игры не реактивно: счётчик говорит Vue, что оно изменилось. */
const revision = ref(0)
const glade = useGlade(session.game, SCENARIO, revision, !!restored)
const FlowerGlade = defineAsyncComponent(() => import('../FlowerGlade/FlowerGlade.vue'))
const gladeVisible = glade.opened
const gladeAvailable = computed(() => {
  void revision.value
  return session.game.bees.length > 0
})
function syncGlade() {
  if (
    !sceneStarted.value ||
    !ready.value ||
    resetting ||
    persistence.status === 'blocked' ||
    persistence.status === 'conflict'
  )
    return
  const tally = JAR ? Math.min(4, Math.floor(jar.value.fill * 4)) : chapters.value.filter((c) => c.done).length
  glade.reward(
    { orders: JAR ? 0 : session.game.stats.ordersShipped, steps: tally, finished: freePlay() },
    Object.keys(achievements.value.unlocked).filter((k) => !!achievements.value.unlocked[k]),
  )
}
function openGlade() {
  if (!ready.value || !gladeAvailable.value || loadingShown.value) return
  syncGlade()
  glade.open()
}
/** Особые пчёлы — закладка книги. Из окна поляны книга после закрытия возвращает на поляну. */
const bookSpecial = ref<{ id?: Guest; choose?: boolean } | null>(null)
let bookToGlade = false
function openSpecial(id?: Guest, fromGlade = false) {
  if (!gladeAvailable.value) return
  bookToGlade = fromGlade
  glade.opened.value = false
  glade.prize.value = null
  bookSpecial.value = { id, choose: !!id }
  openBook(null)
}
const hiveGuest = (hiveId: number) => glade.sites.value.find((s) => s.id === hiveId)?.kind ?? undefined
/** Кнопка особой пчелы в панели улья: её страница в книге, а пока особых пчёл нет — сама поляна. */
function hiveSpecial(hiveId: number) {
  const kind = glade.sites.value.find((s) => s.id === hiveId)?.kind
  if (kind || Object.keys(glade.profile.value.collection).length) openSpecial(kind ?? undefined)
  else openGlade()
}
/** Как часто ход симуляции обновляет панель (мс); действия игрока обновляют её сразу. */
const REVISION_MS = 250
let productionDirty = false
let revisionAt = -Infinity
/** Вычисление по состоянию игры: пересчитывается при каждом его изменении. */
/** Вычисление по состоянию игры: пересчитывается, когда игра сообщает об изменении (revision). */
const computedFromGame = <T,>(read: () => T) => computed(() => (void revision.value, read()))

// --- Сцена ---
const host = ref<HTMLElement>()
const ready = ref(false)
const loadProgress = ref(0)
/** Загрузочный экран держится не меньше этого времени, полоса доходит до конца плавно. */
const LOADING_MIN_MS = 2500
const loadingClock = ref(0) // 0…1 — доля минимального времени показа
let loadingFrame = 0
function startLoadingClock() {
  cancelAnimationFrame(loadingFrame)
  const started = performance.now()
  loadingClock.value = 0
  const tick = () => {
    loadingClock.value = Math.min(1, (performance.now() - started) / LOADING_MIN_MS)
    if (loadingClock.value < 1) loadingFrame = requestAnimationFrame(tick)
  }
  loadingFrame = requestAnimationFrame(tick)
}
const loadingShown = computed(() => !ready.value || loadingClock.value < 1)
const loadingBar = computed(() => Math.min(loadProgress.value, loadingClock.value))
const failure = ref('')

// --- Выбор на карте и стройка ---
const selected = ref<SceneSelection | null>(null)
const buildMenu = ref(false)
const building = ref(false)
const siteChosen = ref(false)
const buildKind = ref<BuildKind>('hive')
const notice = ref('')

const trade = computedFromGame(() => tradeView(session.homestead))
/** Журнал дома: последние заказы, записи и итоги. */
const house = computedFromGame(() => houseJournal(session.homestead))
/** Совет пасечника: что сейчас тормозит хозяйство. */
/** Можно ли прямо сейчас посадить грядку этого сорта: есть место, не закрыто главой и семенами. */
function canPlantBed(variety: Variety): boolean {
  const option = buildMenuItems.value.find((o) => o.kind === bedKindOf(variety))
  return !!option && option.price !== null && !option.locked && option.lockedAt === undefined
}
/** «Показать» в совете пасечника: меню построек или камера к постройке и её панель. */
function showAdvice(target: AdviceTarget) {
  if (target.kind === 'build') return openShop('build')
  if (target.kind === 'board') {
    scene?.focusPlace('board')
    return select({ kind: 'board' })
  }
  openUpgrade(target)
}
const farm = computedFromGame(() => {
  const view = farmView(
    session.homestead,
    selected.value?.kind === 'hive' ? selected.value.id : null,
    selected.value?.kind === 'flower' ? selected.value.id : null,
    canPlantBed,
  )
  if (!JAR) return view
  // в сценарии с целью потолок — последняя отметка: выше уровней нет, панель показывает «Макс.»
  const top = goalCapsOf(1, !!session.game.statue)
  const cap = (level: number, max: number, price: number | null, limit: number) =>
    limit > 0 ? { max: Math.min(max, limit), price: level >= limit ? null : price } : { max, price }
  const hive = cap(view.level, view.levelMax, view.hiveUpgrade, top.hive),
    bed = cap(view.flowerLevel, view.flowerLevelMax, view.bedUpgrade, top.bed),
    shop = cap(view.shopLevel, view.shopLevelMax, view.shopUpgrade, top.shop),
    extractor = cap(view.extractorLevel, view.extractorLevelMax, view.extractorUpgrade, top.extractor)
  return {
    ...view,
    levelMax: hive.max,
    hiveUpgrade: hive.price,
    flowerLevelMax: bed.max,
    bedUpgrade: bed.price,
    shopLevelMax: shop.max,
    shopUpgrade: shop.price,
    extractorLevelMax: extractor.max,
    extractorUpgrade: extractor.price,
  }
})
/**
 * В «Большой банке» и «Восковом шедевре» уровни открываются отметками цели: что закрыто — «Откроется на 25% банки»;
 * null — улучшение открыто (или история с главами).
 */
const goalLocks = computedFromGame(() => {
  const lock = (kind: 'hive' | 'bed' | 'shop' | 'extractor', level: number) => {
    if (!JAR || level < goalCaps(session)[kind]) return null
    const at = jarUnlockAt((c) => c[kind] > level)
    return at === null
      ? t('hud.pilot.unavailable')
      : t('hud.pilot.unlockAt', { pct: String(Math.round(at * 100)), of: goalText().of })
  }
  const f = farm.value
  return {
    hive: lock('hive', f.level),
    bed: lock('bed', f.flowerLevel),
    shop: lock('shop', f.shopLevel),
    extractor: lock('extractor', f.extractorLevel),
  }
})
const extraHive = computedFromGame(() => secondHive(session.game))
const hasFreeCloverHiveSlot = computedFromGame(() => buildSlot(session.game, 'hive', RULES.sites) !== null)
const bedBuilt = computedFromGame(() => session.game.flowers.some((f) => f.variety === farm.value.hiveVariety))
const boardState = computed(() => (trade.value.owned ? 'owned' : trade.value.pending ? 'pending' : 'none'))
const buildMenuItems = computedFromGame(() => {
  if (JAR) return jarBuildOptions(session)
  return buildOptions(session, chapterIndex.value, festivalGoalsDone.value)
})
/** Большая банка: прогресс, доля и темп — для плашки и карточки. */
const jar = computedFromGame(() => jarView(session.game, session.homestead.config))
/** «Восковой шедевр»: этап, воск, мастерская и детали; в других историях — null. */
const statue = computedFromGame(() => statueView(session.game))
const statueMelter = computedFromGame(() => statueMelterView(session.game))
/** Воскоплавка акта 2; не построена — null. */
const melter = computedFromGame(() => melterView(session.game, session.homestead.config))
const jarOpen = ref(false)
/** Сколько построек доступно и по карману прямо сейчас — число на кнопке «Магазин». */
/** Вкладка «Улучшения» в магазине: открывается со вторым ульем, до этого улучшать почти нечего. */
const upgradeItems = computedFromGame(() =>
  JAR
    ? upgradeCards(session.homestead, false, jar.value.caps)
    : session.game.hives.length >= 2
      ? upgradeCards(session.homestead, festivalChapter.value)
      : null,
)
/** Числа на кнопках магазина: постройки и улучшения, на которые хватает монет. */
const affordableBuilds = computedFromGame(
  () =>
    buildMenuItems.value.filter(
      (o) => o.price !== null && !o.locked && o.lockedAt === undefined && o.price <= farm.value.coins,
    ).length,
)
const affordableUpgrades = computedFromGame(() =>
  upgradeItems.value === null
    ? null
    : upgradeRows(upgradeItems.value).filter((u) => u.price <= farm.value.coins).length,
)
/** Открытый раздел магазина; кнопка открытого раздела закрывает магазин. */
const shopTab = ref<'build' | 'upgrades'>('build')
const shopActive = computed(() => (building.value ? 'build' : buildMenu.value ? shopTab.value : null))
function openShop(tab: 'build' | 'upgrades') {
  if (buildMenu.value && !building.value && shopTab.value === tab) return closePanel()
  openBuild()
  shopTab.value = tab
}
/** Строка улучшения: камера к постройке и её панель (покупка — в самой панели или кнопкой с ценой). */
/** Постройка под карточкой магазина, на которую навели: подсвечена на карте кольцом, как выбранная. */
const hovered = ref<SceneSelection | null>(null)
function hoverUpgrade(action: UpgradeAction | null) {
  hovered.value = !action
    ? null
    : action.kind === 'hive' || action.kind === 'bee'
      ? { kind: 'hive', id: action.hiveId }
      : action.kind === 'bed'
        ? { kind: 'flower', id: action.bedId }
        : { kind: action.kind === 'statueMelter' ? 'extractor' : action.kind }
}
function openUpgrade(action: UpgradeAction) {
  const game = session.game
  if (action.kind === 'hive' || action.kind === 'bee') {
    const hive = game.hives.find((h) => h.id === action.hiveId)
    const layer = hive && layerOf(hive)
    if (layer) scene?.focusPlace(layer)
    select({ kind: 'hive', id: action.hiveId })
  } else if (action.kind === 'bed') {
    const bed = game.flowers.find((f) => f.id === action.bedId)
    const layer = bed && layerOf(bed)
    if (layer) scene?.focusPlace(layer)
    select({ kind: 'flower', id: action.bedId })
  } else {
    // воскоплавка статуи стоит на месте медогонки
    const kind = action.kind === 'statueMelter' ? 'extractor' : action.kind
    scene?.focusPlace(kind)
    select({ kind })
  }
}
const buildChoice = computed(() => buildMenuItems.value.find((o) => o.kind === buildKind.value))
const buildUnavailable = computed(() => {
  if (buildKind.value === 'board') return boardState.value !== 'none'
  return buildSlot(session.game, buildKind.value, RULES.sites) === null
})
/** Справа две карточки: магазин (под его кнопками) и отдельно — выбранный объект. */
const shopOpen = computed(() => buildMenu.value || building.value)
watch(shopOpen, (open) => open || (hovered.value = null))
const objectOpen = computed(() => panelOpen.value && !shopOpen.value)
const panelOpen = computed(
  () => buildMenu.value || building.value || jarOpen.value || (!!selected.value && selected.value.kind !== 'site'),
)

// --- Задания и награды ---
const questLog = ref(false)
const settings = ref(false)
/** Выбор сценария при запуске; пока открыт, игра стоит. Второй и третий откроются после фестиваля. */
// Меню открывается из настроек везде; при запуске — только при локальной разработке (vite dev).
const ScenarioMenu = defineAsyncComponent(() => import('../ScenarioMenu/ScenarioMenu.vue'))
// Меню — до загрузки: сначала выбор, потом один лоадер нужной истории. После перехода в другую историю
// (перезагрузка страницы) меню не повторяется — сразу загрузка.
const skipMenu = takeSkipMenu()
const menuFirst = import.meta.env.DEV && !skipMenu
const scenarioMenu = ref(menuFirst)
/** Карта начала грузиться: до этого на экране только меню историй. */
const sceneStarted = ref(!menuFirst)
// CrazyGames: загрузка закончилась — игра началась; настройки и меню историй — пауза
watch(
  () => !loadingShown.value,
  (done) => {
    if (!done) return
    crazyLoading(false)
    yandexReady()
  },
  { immediate: true },
)
const records = ref(loadRecords())
const scenarioBest = computed(() =>
  Object.fromEntries(Object.entries(records.value).map(([id, r]) => [id, formatPlayTime(r!.bestMs)])),
)
const savedAt = (key: string) => {
  try {
    return localStorage.getItem(key) !== null
  } catch {
    return false
  }
}
/**
 * «Большая банка» и «Восковой шедевр» открываются после фестиваля «Маленькой пасеки». Начатая или пройденная
 * история остаётся открытой. Для проверок в разработке: ?stories=open открывает все.
 */
const STORIES_OPEN = import.meta.env.DEV && new URLSearchParams(location.search).get('stories') === 'open'
const scenarioStates = computedFromGame((): Record<ScenarioId, ScenarioState> => {
  const state = (id: ScenarioId, key: string, open: boolean): ScenarioState =>
    records.value[id] ? 'done' : savedAt(key) ? 'continue' : open || STORIES_OPEN ? 'play' : 'locked'
  return {
    apiary: state('apiary', CAMPAIGN_KEYS.main, true),
    jar: state('jar', 'idle-apiary.jar.save', !!records.value.apiary),
    statue: state('statue', 'idle-apiary.statue.save', !!records.value.apiary),
  }
})
function playScenario(id: ScenarioId) {
  if (id !== SCENARIO) {
    if (ready.value) persist()
    skipMenuOnce()
    // выбор не сохранился (браузер не дал записать) — меню остаётся, иначе не будет ни меню, ни карты
    if (!switchScenario(id)) {
      takeSkipMenu()
      say(t('hud.pilot.storySwitchFailed'), true)
    }
    return
  }
  scenarioMenu.value = false
  if (!sceneStarted.value) {
    sceneStarted.value = true
    void mountScene()
  }
}
/** Множитель игрового времени из читов; не сохраняется. */
const speed = ref(1)
/** Окошко читов (только при разработке): кнопка с жуком рядом с настройками. */
const CheatPanel = import.meta.env.DEV ? defineAsyncComponent(() => import('../CheatPanel/CheatPanel.vue')) : null
const cheatsOpen = ref(false)
const quests = useQuestJourney(session, saved, revision, () => trade.value.owned)
const { card: questCard, hidden: guideHidden, guide, cardGuide, claimable, claimTotal, chapters, journey } = quests
/** Задания текущей главы для полоски на карточке задания: что пройдено и что сейчас. */
const chapterSteps = computed(() => chapters.value.find((c) => c.current)?.quests ?? [])
/** Текущая глава (с нуля); после последней — последняя пройденная. От неё зависит меню стройки. */
const chapterIndex = computed(
  () => (chapters.value.find((c) => c.current) ?? chapters.value.filter((c) => c.done).at(-1))?.index ?? 0,
)
/** Глава 6 «Медовый фестиваль»: гречиха, автополив и площадка праздника. */
const festivalChapter = computed(() => chapters.value.some((c) => c.index >= 5 && (c.current || c.done)))
/** Все цели главы 6 выполнены — открывается площадка фестиваля. */
const festivalGoalsDone = computedFromGame(() =>
  FESTIVAL_QUESTS.every((_, i) => blenderQuest(session.game, trade.value.owned, chapterStart(5) + i)?.complete),
)

// --- Фестиваль ---
const festivalStage = computedFromGame(() => session.homestead.festival)
/** Мёд к фестивалю (накопительно, до порога FESTIVAL.honey): счётчик виден с главы 6 до покупки площадки. */
const festivalHoneyHave = computedFromGame(() => festivalHoney(session.homestead))
const festivalHoneyShown = computed(() => !JAR && festivalChapter.value && festivalStage.value === 'none')
/** Будущая площадка на карте: с каждой третью мёда наряднее (0–2), весь мёд собран — 3. */
const festivalDream = computed(() =>
  festivalHoneyShown.value
    ? festivalHoneyHave.value >= FESTIVAL.honey
      ? 3
      : Math.floor((festivalHoneyHave.value / FESTIVAL.honey) * 3)
    : undefined,
)
watch(festivalDream, () => syncInteraction())
const festivalStepIndex = computedFromGame(() => session.homestead.festivalStep)
const festivalOrder = computedFromGame(() => {
  const order = session.game.orders.active
  return isFestivalOrder(order) ? { ...order!.got } : null
})
/** Готовый мёд в ульях и изделия на складе воскоплавки — подсказка в панели фестиваля. */
const honeyStock = computedFromGame(() => {
  const stock: Partial<Record<Good, number>> = { ...session.game.melter?.stock }
  for (const hive of session.game.hives) stock[hive.variety] = (stock[hive.variety] ?? 0) + hive.honey
  return stock
})
const finale = ref(false)
/** Идёт сцена праздника (поверх карты). */
const festivalShow = ref(false)
/** Финальная сцена на карте (конфетти перед праздником или итогами): клики и клавиши не принимаем. */
const cutscene = ref(false)
/** Сколько длится вступление на карте перед роликом праздника: камера и конфетти. */
const FESTIVAL_INTRO_MS = 3500
let festivalIntro: ReturnType<typeof setTimeout> | undefined
/** Вступление к празднику на карте: камера на площадку, конфетти и реплика — потом ролик. */
function startFestivalIntro() {
  if (festivalIntro) return
  // итоги — на момент победы: пока идут конфетти и ролик, хозяйство работает, но в счёт это не идёт
  snapFinale()
  closePanel()
  cutscene.value = true
  sfx.confetti()
  scene?.focusPlace('festival', 1.8)
  scene?.celebrate('festival')
  say(t('hud.pilot.festivalReady'))
  festivalIntro = setTimeout(() => {
    festivalIntro = undefined
    cutscene.value = false
    festivalShow.value = true
  }, FESTIVAL_INTRO_MS)
}
function festivalShowEnd() {
  festivalShow.value = false
  openFinale()
}
/**
 * Окно итогов. Итоги — снимок на момент первой победы: при повторном открытии время и счёт не «уезжают».
 * У сохранений, где праздник прошёл до появления снимка, он делается при первом открытии итогов.
 */
/** Итоги открыты впервые (сразу после праздника): кубок, конфетти и отбивка. */
const finaleFirst = ref(false)
/** Снимок сделан, а итоги ещё не открывались: первое открытие — с кубком и отбивкой. */
let finaleUnseen = false
function snapFinale() {
  if (finaleSnapshot.value) return
  finaleSnapshot.value = liveFinaleStats.value
  finaleUnseen = true
  try {
    localStorage.setItem(FINALE_KEY, JSON.stringify(finaleSnapshot.value))
  } catch {
    // приватный режим — итоги покажутся текущими
  }
}
function openFinale() {
  snapFinale()
  finaleFirst.value = finaleUnseen
  finaleUnseen = false
  if (finaleFirst.value) sfx.finale()
  finale.value = true
}
/** Итоги фестиваля, сохранённые при первой победе (вместе с прогрессом: стираются при «Начать заново»). */
const FINALE_KEY = 'idle-apiary.festival-stats'
const finaleSnapshot = ref<FinaleStats | null>(
  (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FINALE_KEY) ?? 'null') as FinaleStats | null
      return saved && typeof saved.seconds === 'number' && Array.isArray(saved.honeyByVariety) ? saved : null
    } catch {
      return null
    }
  })(),
)
const finaleStats = computed(() => finaleSnapshot.value ?? liveFinaleStats.value)
const liveFinaleStats = computedFromGame((): FinaleStats => {
  const g = session.game
  return {
    seconds: g.time,
    honey: g.stats.honeyProduced,
    honeyByVariety: VARIETIES.map((v) => ({
      variety: v,
      name: t(`hive.varieties.${v}.honey` as MessageKey),
      amount: g.stats.honeyByVariety[v],
    })),
    orders: g.stats.ordersShipped,
    coins: g.stats.coinsEarned,
    bees: g.bees.length,
    hives: g.hives.length,
    beds: g.flowers.length,
  }
})
/** Карточка праздника (финал игры): после целей главы 6 ведёт к площадке и праздничному набору. */
const festivalCard = computed(() => {
  if (!festivalGoalsDone.value || festivalStage.value === 'done') return null
  if (festivalStage.value === 'none' && festivalHoneyHave.value < FESTIVAL.honey)
    return {
      title: t('hud.pilot.festival.title'),
      text: t('hud.pilot.festival.honey'),
      progress: festivalHoneyHave.value,
      target: FESTIVAL.honey,
      actionText: t('hud.pilot.festival.toSite'),
    }
  if (festivalStage.value === 'none')
    return {
      title: t('hud.pilot.festival.title'),
      text: t('hud.pilot.festival.build'),
      progress: 0,
      target: 1,
      actionText: t('hud.pilot.festival.toSite'),
    }
  const got = festivalOrder.value,
    step = FESTIVAL.steps[festivalStepIndex.value]!
  const want = Object.values(step.wants).reduce((a, b) => a + b, 0)
  const have = got ? Object.entries(step.wants).reduce((n, [g, need]) => n + Math.min(need, got[g as Good] ?? 0), 0) : 0
  return {
    title: t('hud.pilot.festival.title'),
    text: `${festivalStepIndex.value + 1}/${FESTIVAL.steps.length}: ${festivalStepTitle(festivalStepIndex.value)}`,
    progress: have,
    target: want,
    actionText: t('hud.pilot.festival.toGround'),
  }
})
function festivalAction() {
  if (festivalStage.value === 'none') return openBuild('festival')
  select({ kind: 'festival' })
  scene?.focusPlace('festival')
}
function beginFestival() {
  if (!startFestival(session.homestead)) return say(t('hud.pilot.notices.kitBusy'))
  sfx.build()
  commit()
}

// --- Значки над постройками ---
const markers = ref<{ hives: Record<number, Point>; flowers: Record<number, Point> }>({ hives: {}, flowers: {} })
const boardMarker = ref<Point>({ x: 0, y: 0 })
const sitePoint = ref<Point>({ x: 0, y: 0 })
const NOWHERE: Point = { x: -999, y: -999 }
const hivePoint = (hiveId: number) => markers.value.hives[hiveId] ?? NOWHERE
const flowerPoint = (bedId: number) => markers.value.flowers[bedId] ?? NOWHERE

/**
 * Задание, по которому сейчас ведёт обучение; пусто, если карточка скрыта или задания идут не по порядку.
 * В «Большой банке» заданий кампании нет — и стрелок обучения тоже.
 */
const tutorialQuest = computed(() => {
  const active = !JAR && ready.value && questCard.value.phase === 'active' && !guideHidden.value
  return active && cardGuide.value ? cardGuide.value.id : ''
})
const hint = computed(() =>
  tutorialHint({
    quest: tutorialQuest.value,
    picked:
      selected.value && selected.value.kind !== 'keeper' && selected.value.kind !== 'house'
        ? selected.value.kind
        : null,
    buildMenu: buildMenu.value,
    building: building.value,
    buildKind: buildKind.value,
    boardUnread: trade.value.unread,
    boardOrdered: boardState.value !== 'none',
    honeyByHand: !session.game.shop && honeyBubbles.value.length > 0 && !orderHarvestTaught.value,
  }),
)
const honeyBubbles = computedFromGame(() =>
  session.game.hives.filter((h) => h.honey > 0).map((h) => ({ id: h.id, honey: h.honey, point: hivePoint(h.id) })),
)
/**
 * В задании «заказ» без лавки подсказка «собери мёд» нужна один раз: собрал — дальше игрок знает сам,
 * иначе она всплывает после каждого сбора, когда улей снова наполнится.
 */
const orderHarvestTaught = ref(wasSeen('order-harvest'))
watch(hint, (now, before) => {
  if (before !== 'harvest' || now === 'harvest' || tutorialQuest.value !== 'order') return
  orderHarvestTaught.value = true
  markSeen('order-harvest')
})
/** Лейки над всеми сухими цветниками: полить можно прямо с карты. */
const waterBubbles = computedFromGame(() =>
  session.game.flowers.filter((bed) => bed.water <= 0).map((bed) => ({ id: bed.id, point: flowerPoint(bed.id) })),
)
/**
 * На телефоне открытая постройка прячет полосу «Постройки» (шторка отдана объекту): шаг обучения «открой Постройки»
 * указать было не на что. Когда обучение переходит к такому шагу — постройка закрывается, полоса возвращается.
 */
// только при смене задания: сразу после постройки улья (её панель только что открылась) прежнее задание ещё
// «строить» — подсказка на миг становится «Постройки», и закрывать панель тогда нельзя
watch(tutorialQuest, (quest, before) => {
  if (!quest || quest === before || hint.value !== 'build' || !objectOpen.value) return
  if (window.matchMedia('(max-width: 760px), (max-height: 500px)').matches) closePanel()
})
const mapPointer = computed(() => {
  const game = session.game
  if (hint.value === 'map-hive') return game.hives[0] ? hivePoint(game.hives[0].id) : null
  if (hint.value === 'map-flower') return game.flowers[0] ? flowerPoint(game.flowers[0].id) : null
  return hint.value === 'map-board' ? boardMarker.value : null
})
const site = computed(() => {
  if (!building.value || buildUnavailable.value || !ready.value) return null
  const price = buildChoice.value?.price ?? 0
  const name = buildChoice.value?.title ?? ''
  return { point: sitePoint.value, name, price, affordable: farm.value.coins >= price }
})
const mapActive = computed(() => ready.value && !building.value)

// --- Обучение: приветствие пасечника, подсказки с кольцом и облачком, реплики в начале глав ---
const root = ref<HTMLElement>()
/** Приветствие — один раз на историю, в начале новой игры. */
// приветствие и при перезагрузке на нём самом: пока оно открыто, игра стоит, и время партии ещё на нуле
const intro = ref((!restored || session.game.time < 1) && !wasSeen(`intro-${SCENARIO}`) ? (SCENARIO as IntroId) : null)
function closeIntro(skip = false) {
  markSeen(`intro-${SCENARIO}`)
  if (skip) {
    skipTutorial()
    tutorialOn.value = false
  }
  intro.value = null
}
const tutorialOn = ref(!tutorialSkipped())
/** Первые две главы кампании (основы и заказы) — ведём за руку: затемнение вокруг цели и облачко пасечника. */
const tutorialPhase = computed(() => !JAR && tutorialOn.value && questCard.value.index < chapterStart(2))
/** Игрок давно ничего не нажимал: подсказка возвращается и после обучения, но без затемнения. */
const idle = ref(false)
let lastInput = performance.now()
function noteInput() {
  lastInput = performance.now()
  idle.value = false
}
const coach = computed(() => {
  const h = hint.value
  if (!h) return null
  const blocked =
    !ready.value ||
    !!intro.value ||
    settings.value ||
    scenarioMenu.value ||
    achievementsOpen.value ||
    questLog.value ||
    finale.value ||
    !!jarFinale.value ||
    // одна подсказка за раз: пока говорит пасечник (новая глава), облачко у кнопки ждёт
    (!!keeperLine.value && !lineWaits.value)
  if (blocked || !(tutorialPhase.value || idle.value)) return null
  // постройка задания пока не по карману — молчим: игрок копит монеты сам, без подсказок по кругу
  // то же с пчелой и улучшениями: иначе «Нажми на цветник» ведёт в панель, где кнопка серая, и так по кругу
  const quest = tutorialQuest.value,
    kind = BUILD_QUESTS[quest]
  const price = kind
    ? buildMenuItems.value.find((o) => o.kind === kind)?.price
    : quest === 'bee'
      ? farm.value.beePrice
      : quest === 'upgrade'
        ? farm.value.hiveUpgrade
        : quest === 'bed-care'
          ? farm.value.bedUpgrade
          : null
  if (price != null && price > farm.value.coins) return null
  return { text: hintText(h), dim: tutorialPhase.value }
})
/** Цель подсказки за краем экрана (значок над ульем, лейка, доска) — камера подъезжает к ней. */
function focusHint() {
  const game = session.game
  const focusLayer = (target: Parameters<typeof layerOf>[0] | undefined) => {
    const layer = target && layerOf(target)
    if (layer) scene?.focusPlace(layer)
  }
  if (hint.value === 'harvest') focusLayer(game.hives.find((h) => h.honey > 0) ?? game.hives[0])
  else if (hint.value === 'water') focusLayer(game.flowers.find((f) => f.water <= 0) ?? game.flowers[0])
  else if (hint.value === 'map-hive') focusLayer(game.hives[0])
  else if (hint.value === 'map-flower') focusLayer(game.flowers[0])
  else if (hint.value === 'map-board' || hint.value === 'alert') scene?.focusBoard()
  else if (hint.value === 'site') scene?.focusSite()
}
/** Реплика пасечника: новая глава. Сама исчезает через несколько секунд. */
const keeperLine = ref('')
let keeperLineTimer: ReturnType<typeof setTimeout> | undefined
function sayKeeper(id: string, text: string) {
  if (wasSeen(id)) return
  markSeen(id)
  keeperLine.value = text
  clearTimeout(keeperLineTimer)
  // в обучении после реплики идёт подсказка к действию — реплика короче, чтобы не держать игрока
  if (!lineWaits.value) keeperLineTimer = setTimeout(() => (keeperLine.value = ''), tutorialPhase.value ? 8000 : 16000)
}
/**
 * На телефоне шторка открытой постройки занимает низ экрана, и реплика легла бы поверх её кнопок:
 * пока шторка открыта, реплика ждёт, а после закрытия показывается ещё 8 с.
 */
const lineWaits = computed(
  () => objectOpen.value && window.matchMedia('(max-width: 760px), (max-height: 500px)').matches,
)
watch(lineWaits, (waits) => {
  if (!keeperLine.value) return
  clearTimeout(keeperLineTimer)
  if (waits) return
  keeperLineTimer = setTimeout(() => (keeperLine.value = ''), 8000)
})
/** Глава пройдена: лента с названием, конфетти у дома и звук; реплика пасечника о новой главе — после ленты. */
const chapterBanner = ref<{ chapter: number; name: string } | null>(null)
const CHAPTER_BANNER_MS = 3200
let chapterBannerTimer: ReturnType<typeof setTimeout> | undefined
watch(chapterIndex, (next, before) => {
  if (JAR || next <= before) return
  const passed = chapters.value[before]
  const line = chapterLine(next, boardState.value !== 'none')
  // новая глава — чистый экран: открытая панель постройки закрывается, дальше лента, реплика и одна подсказка
  closePanel()
  if (passed) {
    chapterBanner.value = { chapter: before + 1, name: passed.name }
    sfx.confetti()
    scene?.celebrate('cottage')
  }
  clearTimeout(chapterBannerTimer)
  chapterBannerTimer = setTimeout(() => {
    chapterBanner.value = null
    if (line) sayKeeper(`chapter-${next}`, line)
  }, CHAPTER_BANNER_MS)
})

const coinPlate = ref<HTMLElement>()
const {
  flights: coinFlights,
  gains: coinGains,
  pulse: coinPulse,
  pending: coinsInFlight,
  fly: flyCoins,
  flyFrom,
  land,
} = useCoinFlights(host, coinPlate, 23, () => sfx.coinClink())
// Мёд в заказ летит баночками к плашке заказа: видно, что он не продан, а собирается покупателю.
const orderTracker = ref<InstanceType<typeof OrderTracker>>()
const orderPlate = computed(() => orderTracker.value?.$el as HTMLElement | undefined)
const {
  flights: honeyFlights,
  gains: honeyGains,
  pulse: honeyPulse,
  fly: flyHoney,
  land: landHoney,
} = useCoinFlights(host, orderPlate, 26)
// «Большая банка»: проданный мёд — монетами к плашке, мёд для банки — баночками в саму банку на карте.
// Банка прибавляет мёд, когда баночки долетают: пока они в полёте, их мёд «придержан».
const jarPoint = ref<Point>({ x: -999, y: -999 })
const {
  flights: jarFlights,
  fly: flyJar,
  land: landJar,
} = useCoinFlights(
  host,
  () => jarPoint.value,
  0,
  () => sfx.jarDrop(),
)
let jarHeld = 0,
  jarShown: number | null = null
const JAR_FLIGHT_MS = 900
function flyToJar(hiveId: number, amount: number) {
  flyToJarFrom(hivePoint(hiveId), amount)
}
/** Мёд летит в банку из точки на экране; банка показывает его, когда долетит. */
function flyToJarFrom(from: { x: number; y: number }, amount: number) {
  if (amount <= 0) return
  // с лавкой мёд летит в банку сам раз в 1,2 с — без звука, как и монеты; ручной сбор до лавки — со звуком
  flyJar(from, amount, !!session.game.shop)
  jarHeld += amount
  setTimeout(() => (jarHeld = Math.max(0, jarHeld - amount)), JAR_FLIGHT_MS)
}
/**
 * Монеты продаж, которые уже на счету, но ещё не вылетели к плашке (лавка копит их 1,2–1,5 с). Плашка вычитает их
 * вместе с летящими: иначе счётчик прыгал вверх при продаже, вниз при вылете и снова вверх при посадке.
 */
const coinsQueued = ref(0)
let jarQueued = 0
/**
 * Число на плашке монет: считается в каждом кадре из текущего счёта, а не из панели фермы (она обновляется 4 раза
 * в секунду и отставала от летящих монет — счётчик проседал на четверть секунды).
 */
const coinsShown = ref<number | null>(null)
function updateCoinsShown() {
  const value = Math.max(0, session.game.coins - coinsInFlight.value - coinsQueued.value)
  if (value !== coinsShown.value) coinsShown.value = value
}
/** Продажи лавки копятся по ульям и вылетают раз в 1,2 с — иначе монеты сыпались бы с каждой партии. */
const jarSales = new Map<number, { coins: number; toJar: number }>()
let jarSalesAt = 0
function showJarSales(events: GameEvent[], now: number) {
  for (const e of events)
    if (e.type === 'statuePart') {
      sfx.confetti()
      scene?.celebrate('festival')
      say(t('hud.pilot.notices.partDone', { title: t(`hive.statue.partTitles.${partOf(e.part).id}`) }))
    }
  for (const e of events) {
    if (e.type !== 'honey') continue
    const sum = jarSales.get(e.hiveId) ?? { coins: 0, toJar: 0 }
    sum.coins += e.coins
    jarQueued += e.coins
    sum.toJar += e.toJar
    jarSales.set(e.hiveId, sum)
    jarHeld += e.toJar // банка ждёт, пока этот мёд долетит
  }
  coinsQueued.value = jarQueued + shopSales
  if (!jarSales.size || now - jarSalesAt < 1200) return
  jarSalesAt = now
  jarQueued = 0
  coinsQueued.value = shopSales
  for (const [hiveId, sum] of jarSales) {
    // лавка продаёт сама — монеты летят без звона (раз в 1,2 с он утомляет); ручной сбор до лавки — со звоном
    if (sum.coins > 0) flyCoins(hivePoint(hiveId), sum.coins, !!session.game.shop)
    jarHeld -= sum.toJar
    flyToJar(hiveId, sum.toJar)
  }
  jarSales.clear()
}
/** Кампания: лавка продала мёд — монеты летят от лавки к счётчику, раз в 1,5 с суммой за это время, без звона. */
let shopSales = 0
let shopSalesAt = 0
function showShopSales(events: GameEvent[], now: number) {
  for (const e of events) if (e.type === 'honey' && e.by === 'shop') shopSales += e.coins
  coinsQueued.value = jarQueued + shopSales
  if (shopSales <= 0 || now - shopSalesAt < 1500 || !scene) return
  shopSalesAt = now
  flyCoins(scene.placeScreenPoint('shop', 1.6), shopSales, true)
  shopSales = 0
  coinsQueued.value = jarQueued
}
/** Видимое наполнение банки: плавно догоняет долетевший мёд. */
function jarDisplay(dt: number) {
  const target = Math.max(0, (session.game.jar?.filled ?? 0) - jarHeld) / jar.value.target
  jarShown = jarShown === null ? target : jarShown + (target - jarShown) * Math.min(1, dt / 350)
  if (Math.abs(target - jarShown) < 1e-4) jarShown = target
  return Math.min(1, jarShown)
}
/** Сколько мёда уже собрано в текущий заказ и что было в ульях — до шага, чтобы увидеть, откуда он ушёл. */
function orderSnapshot() {
  const order = session.game.orders.active
  return {
    id: order?.id ?? null,
    got: order ? Object.values(order.got).reduce((n, v) => n + (v ?? 0), 0) : 0,
    hives: new Map(session.game.hives.map((h) => [h.id, { honey: h.honey, batch: h.processingProgress }])),
  }
}
function flyOrderHoney(before: ReturnType<typeof orderSnapshot>) {
  const order = session.game.orders.active
  const after = orderSnapshot()
  const added = order && after.id === before.id ? after.got - before.got : 0
  if (!order || added <= 0) return
  // Источник — улей нужного сорта: из которого убыло больше мёда, иначе тот, что только что доварил партию
  // (с лавкой мёд уходит в заказ в тот же шаг, когда сварен, и запас в улье не меняется).
  const hives = session.game.hives.filter((h) => order.wants[h.variety])
  const lost = (h: (typeof hives)[number]) => (before.hives.get(h.id)?.honey ?? 0) - h.honey
  const brewed = (h: (typeof hives)[number]) => {
    const was = before.hives.get(h.id)?.batch ?? null
    return was !== null && (h.processingProgress === null || h.processingProgress < was)
  }
  const source = [...hives].sort((a, b) => lost(b) - lost(a)).find((h) => lost(h) > 0) ?? hives.find(brewed) ?? hives[0]
  if (source) flyHoney(hivePoint(source.id), added)
}

// --- Сцена: связь с игрой ---
let scene: Scene | undefined
let disposed = false
let sceneRequest = 0
let clock = 0
let previous: number | null = null
let saveTimer: ReturnType<typeof setInterval> | undefined
let noticeTimer: ReturnType<typeof setTimeout> | undefined

function sceneOptions(): SceneOptions {
  return { playing: true, jar: GOAL === 'jar' && JAR, statue: GOAL === 'statue' }
}
/** Глава для окружения карты: текущая (или последняя пройденная). */
const mapStage = computed(() => {
  if (JAR) return 5
  const current = chapters.value.find((c) => c.current)
  return Math.min(5, (current ?? chapters.value.filter((c) => c.done).at(-1))?.index ?? 0) + 1
})
watch(mapStage, (n) => scene?.setStage(n))
function closeFinale() {
  finale.value = false
}
function syncProduction() {
  const fraction = (session.elapsedMs - session.game.lastUpdatedAt) / 1000
  scene?.setProduction(session.game, fraction, revision.value, hivePages.value)
  scene?.setJar(JAR ? jarDisplay(0) : null)
}
function syncInteraction() {
  scene?.setInteraction({
    selection: selected.value,
    hover: hovered.value,
    building: building.value,
    siteChosen: siteChosen.value,
    buildKind: buildKind.value,
    buildSite: buildSlot(session.game, buildKind.value, RULES.sites),
    boardOwned: trade.value.owned,
    boardPending: trade.value.pending,
    festival: session.homestead.festival,
    festivalLevel:
      session.homestead.festival === 'done'
        ? 3
        : session.homestead.festival === 'built'
          ? session.homestead.festivalStep
          : 0,
    festivalDream: festivalDream.value,
    order: buyerOrder(),
    crate: orderCrate(),
  })
}
/** Заказ на пути к покупателю: упакован, покупатель идёт, ждёт или забирает (праздничный набор не забирают). */
function buyerOrder() {
  const { phase, game } = session.homestead,
    active = game.orders.active
  if (!active || isFestivalOrder(active)) return null
  if (phase !== 'packing' && phase !== 'arriving' && phase !== 'waiting' && phase !== 'handover') return null
  return { id: active.id, phase, eta: buyerEta(session.homestead) }
}
/** Ящик на столе упаковки: доля собранного для заказа мёда (изделия из воска ставятся при упаковке). */
function orderCrate() {
  const active = session.homestead.game.orders.active
  if (!active || isFestivalOrder(active)) return null
  let want = 0,
    got = 0,
    wax = false
  for (const [good, n] of Object.entries(active.wants) as [Good, number][]) {
    if (isWaxGood(good)) {
      wax = true
      continue
    }
    want += n
    got += Math.min(n, active.got[good] ?? 0)
  }
  return { fill: want ? got / want : 1, wax }
}
/** После действия игрока: перерисовать сцену и сохранить. */
function commit() {
  revision.value++
  syncProduction()
  syncInteraction()
  persist()
}
watch([selected, hovered, building, siteChosen, buildKind, revision], syncInteraction)

// --- Сохранение ---
let resetting = false
function persist() {
  if (!persistence || resetting) return
  // отметка «игрок здесь»: пока вкладка скрыта, автосохранение её не трогает — иначе отлучка не насчитается
  if (!document.hidden) stampAway(SCENARIO)
  if (JAR) persistence.persist(encodeJar(session, GOAL))
  else
    persistence.persist(
      encodeFarm(session, savedQuestProgress(questCard.value, { ...quests.progress(), playing: true })),
    )
  saveStatus.value = persistence.status
  syncGlade()
}
watch(guideHidden, persist)
/** Временно, для плейтестов: стирает сохранение и начинает с пустой поляны. */
function resetProgress() {
  // подтверждение — в окне настроек
  resetting = true
  for (const key of Object.values(SAVE_KEYS)) localStorage.removeItem(key)
  if (!JAR) localStorage.removeItem(FINALE_KEY)
  // заново — с приветствием пасечника и выбором обучения (раньше пропуск обучения оставался навсегда)
  if (!JAR) localStorage.removeItem('idle-apiary.onboarding')
  location.reload()
}

function cheat(kind: Cheat) {
  const game = session.game
  if (kind === 'coins100' || kind === 'coins1000') game.coins += kind === 'coins100' ? 100 : 1000
  if (kind === 'honey') for (const hive of game.hives) hive.honey = honeyCapacity(CONFIG, hive)
  if (kind === 'water') for (const bed of game.flowers) bed.water = waterDurationOf(CONFIG, game.wellLevel)
  if (kind === 'chapter') skipChapter()
  const start = /^chapter(\d)$/.exec(kind)
  if (start) return startChapter(Number(start[1]))
  if (kind === 'nearEnd') return void startNearEnd()
  if (kind === 'wipe') {
    // полный сброс: все сохранения, рекорды, достижения, обучение и настройки игры — как при первом запуске
    resetting = true
    for (const key of Object.keys(localStorage)) if (key.startsWith('idle-apiary.')) localStorage.removeItem(key)
    return location.reload()
  }
  if (kind === 'buyer' || kind === 'party' || kind === 'partyIntro') {
    cheatsOpen.value = false
    if (kind === 'buyer' && !scene?.cheatBuyer()) say(t('hud.pilot.notices.noAtlases'))
    if (kind === 'party') festivalShow.value = true
    if (kind === 'partyIntro') startFestivalIntro()
    return
  }
  if (kind === 'crank' || kind === 'wax') {
    cheatsOpen.value = false
    if (!miniBuilt(kind))
      return say(t(kind === 'crank' ? 'hud.pilot.notices.needExtractor' : 'hud.pilot.notices.needMelter'))
    miniOpen.value = kind
    return
  }
  if (kind === 'golden') {
    // чит: следующая редкая пчела прилетает сейчас
    cheatsOpen.value = false
    rareAt = 0
    return
  }
  if (kind === 'cat' || kind === 'swarm' || kind === 'comb') {
    cheatsOpen.value = false
    if (!launchEvent(kind)) say(t('hud.pilot.notices.guestOnMap'))
    return
  }
  commit()
}

/** Чит «Начать главу N»: новое хозяйство в начале главы — постройки и уровни как после прошлых глав. */
function startChapter(n: number) {
  if (JAR) return say(t('hud.pilot.notices.noChapters'))
  if (!confirm(t('hud.pilot.notices.chapterConfirm', { n: String(n) }))) return
  const start = chapterStart(n - 1)
  const raw = encodeFarm(chapterPreset(n - 1), {
    questIndex: start,
    rewardsClaimed: start,
    largestOrder: 9,
    guideHidden: false,
    playing: true,
  })
  resetting = true
  try {
    localStorage.setItem(SAVE_KEYS.main, raw)
    localStorage.removeItem(SAVE_KEYS.backup)
  } catch {
    return say(t('hud.pilot.notices.storageUnavailable'))
  }
  skipMenuOnce()
  location.reload()
}
/**
 * Чит «Ближе к финалу»: кампания — глава 6 с готовой площадкой и последним этапом сбора; банка — наполнена на 90%;
 * статуя — вылеплены все детали, кроме финальной сборки. Банку и статую доводит до этого бот (доли секунды).
 * Все постройки — на максимуме, сколько разрешают правила истории.
 */
async function startNearEnd() {
  if (!confirm(t('hud.pilot.notices.nearEndConfirm'))) return
  cheatsOpen.value = false
  let raw: string
  if (JAR) {
    say(t('hud.pilot.notices.nearEndWait'))
    await new Promise((r) => setTimeout(r, 50))
    const { playGoal, maxOutUpgrades } = await import('../../services/goal-bot')
    const s = createJarProduction(GOAL)
    playGoal(s, (x) => (x.game.statue ? x.game.statue.parts.length >= STATUE_PARTS.length - 1 : jarFill(x) >= 0.9))
    maxOutUpgrades(s)
    raw = encodeJar(s, GOAL)
  } else {
    const { maxOutUpgrades } = await import('../../services/goal-bot')
    const s = maxOutUpgrades(chapterPreset(5))
    s.game.coins += FESTIVAL.price
    s.game.stats.honeyProduced = Math.max(s.game.stats.honeyProduced, FESTIVAL.honey)
    buildFestival(s.homestead)
    s.homestead.festivalStep = FESTIVAL.steps.length - 1
    s.game.coins = Math.max(s.game.coins, 3000)
    const start = chapterStart(5)
    raw = encodeFarm(s, { questIndex: start, rewardsClaimed: start, largestOrder: 9, guideHidden: true, playing: true })
  }
  resetting = true
  try {
    localStorage.setItem(SAVE_KEYS.main, raw)
    localStorage.removeItem(SAVE_KEYS.backup)
  } catch {
    resetting = false
    return say(t('hud.pilot.notices.storageUnavailable'))
  }
  skipMenuOnce()
  location.reload()
}
/** Чит «Следующая глава»: засчитывает цели текущей, хозяйство не трогает (с постройками — «Начать главу»). */
function skipChapter() {
  if (JAR) return say(t('hud.pilot.notices.noChapters'))
  if (!quests.skipChapter()) say(t('hud.pilot.notices.lastChapter'))
}
// --- «Книга пасеки» и редкие пчёлы ---
// Редкие пчёлы прилетают сами, по одной: первая (золотая) — через 3–5 минут игры, следующие — раз в 2,5–4 минуты,
// каждая — когда выполнено её условие (rareCandidates). Пропустили — та же снова через 2–3 минуты.
// Поймали — она поселяется в улье (одна из пчёл становится особенной, способность — game/systems/rare-bees), а впервые
// найденная ещё и открывает страницу книги. Коллекция общая для всех историй, пчёлы в ульях — только в этом прохождении.
const bookOpen = ref(false)
const bookFresh = ref<BeeKind | null>(null)
const collectionRev = ref(0)
const bookCollection = computed(() => (void collectionRev.value, loadCollection()))
const looks = computed(() => availableLooks(bookCollection.value.bees))
const hiveLooks = computedFromGame(() => session.game.hives.map((h) => hiveLook(h, looks.value)))
// Сцене нужны только готовые текстуры по текущим id. Карта не читает хранилище в кадре.
const hivePages = computed(() => {
  const pages = new Map<number, string>()
  for (const { id, kind } of hiveLooks.value) if (kind !== 'common') pages.set(id, beeLookPage(BEE_SKIN[kind]))
  return pages
})
/** На кнопке книги — точка, пока любую находку (пчелу, растение, мёд, гостя, достижение) не посмотрели. */
const bookNew = computed(() => {
  void achievementToasts.value.length
  const c = bookCollection.value
  return (
    bookCells(c.bees, c.seen).some((cell) => cell.fresh) ||
    hasNews(
      bookNews({
        honey: c.honey,
        guests: bookGuests.value,
        seenEntries: c.seenEntries,
        unlocked: achievements.value.unlocked,
        achievementsSeen: loadAchievementsSeen(),
      }),
    )
  )
})
/** Первая непросмотренная находка: книга открывается на ней. */
function freshBee(): BeeKind | null {
  const c = loadCollection()
  return bookCells(c.bees, c.seen).find((cell) => cell.fresh)?.kind ?? null
}
/** Гости в книге: кого игрок хоть раз ловил (счётчики достижений общие для всех историй). */
const bookGuests = computed(() => {
  void revision.value
  const a = achievements.value
  return [a.cats && 'cat', a.swarms && 'swarm', a.combs && 'comb'].filter((g): g is string => !!g)
})
function openBook(fresh: BeeKind | null = freshBee()) {
  checkAchievements()
  closePanel()
  bookFresh.value = fresh
  bookOpen.value = true
}
function summonFromBook() {
  bookToGlade = true
  closeBook()
}
function closeBook() {
  const back = bookToGlade
  bookToGlade = false
  bookSpecial.value = null
  if (back) void nextTick(openGlade)
  bookOpen.value = false
  achievementsOpen.value = false
  bookFresh.value = null
  collectionRev.value++
}
function openAchievements() {
  // Старая коллекция может быть полной ещё до запуска первой партии после обновления.
  checkAchievements()
  settings.value = false
  achievementsOpen.value = true
}
const between = (min: number, max: number) => min + Math.random() * (max - min)
let rareAt = session.game.time + between(180, 300)
/** Кто сейчас летает над пасекой (null — никого). */
let rareFlying: RareBeeKind | null = null
const rareName = (kind: BeeKind) => t(`misc.book.bees.${kind}.name` as MessageKey)
function rareTick() {
  if (rareFlying || session.game.time < rareAt) return
  // в загрузке, катсцене, на итогах, в книге и в скрытой вкладке — не сейчас
  if (
    !sceneStarted.value ||
    loadingShown.value ||
    cutscene.value ||
    !!jarFinale.value ||
    gladeVisible.value ||
    bookOpen.value ||
    !!away.value
  )
    return
  if (document.hidden) return
  const pool = rareCandidates(session.game, loadCollection().bees)
  // золотая — всегда первой: с неё начинается знакомство с книгой
  const kind = pool.includes('golden') ? 'golden' : pool[Math.floor(Math.random() * pool.length)]
  if (!kind || !session.game.bees.length || !scene?.launchRareBee(kind, () => catchRare(kind), rareLeft)) {
    rareAt = session.game.time + 30
    return
  }
  rareFlying = kind
  say(t('misc.book.arrived', { name: rareName(kind) }))
}
function rareLeft() {
  rareFlying = null
  rareAt = session.game.time + between(120, 180)
}
function catchRare(kind: RareBeeKind) {
  rareFlying = null
  rareAt = session.game.time + between(150, 240)
  // лавандовая и гречишная селятся в улей своего сорта — там работает их способность
  const home = session.game.hives.filter((h) => h.variety === kind)
  const bees = session.game.bees.filter(
    (b) =>
      (!home.length || home.some((h) => h.id === b.hiveId)) && !session.game.rareBees?.some((r) => r.beeId === b.id),
  )
  if (!bees.length) return
  const regular = bees.filter((b) => !session.game.hives.some((h) => h[GLADE]?.beeId === b.id))
  // Пойманная пчела имеет приоритет, если обычных сборщиц не осталось.
  const pool = regular.length ? regular : bees
  ;(session.game.rareBees ??= []).push({ kind, beeId: pool[Math.floor(Math.random() * pool.length)]!.id, trips: 0 })
  sfx.goldenComb()
  const first = discoverBee(kind)
  collectionRev.value++
  revision.value++
  persist()
  // впервые — строка внизу и точка на кнопке книги (книга сама не открывается); знакомая — поселилась в улье
  say(t(first ? 'misc.book.newBee' : 'misc.book.settled', { name: rareName(kind) }))
}
// --- Секретные пчёлы книги: росинка (капля на политой грядке), восковая (свечи), праздничная (все истории) ---
/** Новый вид в книге: звук, строка внизу и точка на кнопке книги (книга сама не открывается). */
function secretFound(kind: BeeKind) {
  sfx.goldenComb()
  collectionRev.value++
  say(t('misc.book.newBee', { name: rareName(kind) }))
}
/** Свечи этого прохождения, уже учтённые в общем счёте книги. */
let candlesCounted = session.game.stats.candlesCast ?? 0
const dew = ref<{ bedId: number } | null>(null)
let dewTimer: ReturnType<typeof setTimeout> | undefined
/** Не раньше этого игрового времени капля появится снова (после пропуска). */
let dewAt = 0
const DEW_LIFETIME_MS = 25_000,
  DEW_PAUSE_SEC = 90
function secretsTick() {
  // лесная пчела — с первым ульем
  if (session.game.hives.length && discoverBee('common')) secretFound('common')
  const cast = session.game.stats.candlesCast ?? 0
  if (cast > candlesCounted) {
    const total = addCandles(cast - candlesCounted)
    candlesCounted = cast
    if (total >= WAX_CANDLES && discoverBee('wax')) secretFound('wax')
  }
  if (achievements.value.unlocked['all-stories'] && discoverBee('festive')) secretFound('festive')
  const beds = session.game.flowers
  if (dew.value || session.game.time < dewAt || !dewReady(beds) || loadCollection().bees.includes('dew')) return
  dew.value = { bedId: beds[Math.floor(Math.random() * beds.length)]!.id }
  clearTimeout(dewTimer)
  dewTimer = setTimeout(() => {
    dew.value = null
    dewAt = session.game.time + DEW_PAUSE_SEC
  }, DEW_LIFETIME_MS)
}
function takeDew() {
  clearTimeout(dewTimer)
  dew.value = null
  if (discoverBee('dew')) secretFound('dew')
}
// --- Свободная игра: «Пока вас не было» ---
// После фестиваля (или финала истории) пасека работает и без игрока: вернулся — лавка заработала вполсилы
// (view-models/away), ульи полны мёда. Игровое время при этом не идёт — рекорды и главы не меняются.
const away = ref<{ time: string; coins: number } | null>(null)
let awayChecked = false
/** Отлучка до этого запуска — снята сразу: первое же автосохранение ставит отметку «игрок здесь». */
const awayAtLoad = awayMs(SCENARIO)
const freePlay = () =>
  JAR ? (GOAL === 'jar' ? jar.value.done : !!session.game.statue?.revealed) : session.homestead.festival === 'done'
function checkAway(ms = awayMs(SCENARIO)) {
  if (away.value || !freePlay()) return
  const report = awayCoins(farm.value.incomePerMin, ms)
  stampAway(SCENARIO)
  if (!report) return
  session.game.coins += report.coins
  session.game.stats.coinsEarned += report.coins
  for (const hive of session.game.hives) hive.honey = Math.max(hive.honey, honeyCapacity(CONFIG, hive))
  away.value = { time: formatPlayTime(report.ms), coins: report.coins }
  revision.value++
  persist()
}
/** Первый кадр сцены после загрузки — проверить отлучку (дальше — при возврате во вкладку). */
function awayTick() {
  if (awayChecked || !sceneStarted.value || loadingShown.value || cutscene.value) return
  awayChecked = true
  checkAway(awayAtLoad)
}
let pendingNotice = '',
  setupDone = false
onMounted(() => (setupDone = true))
/** overWindow — ошибка самого окна (меню историй): показывается сразу, поверх него. */
function say(text: string, overWindow = false) {
  // под окном сообщение не видно (и закрывало бы его кнопки) — покажем, когда окно закроют
  // под окном сообщение не видно; пока идут плашки наград — ждёт их: две плашки не накладываются друг на друга
  if (setupDone && !overWindow && (overlayOpen.value || achievementToasts.value.length)) {
    pendingNotice = text
    notice.value = ''
    return
  }
  pendingNotice = ''
  notice.value = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (notice.value = ''), 4000)
}

// --- Выбор и стройка ---
// --- Пасхалки: несколько быстрых нажатий подряд на одно и то же — достижения ---
let tapKind = '',
  tapCount = 0,
  tapAt = 0
/** Сколько раз подряд нажали на это (паузы не больше 1,2 с). */
function tapStreak(kind: string) {
  const now = performance.now()
  tapCount = kind === tapKind && now - tapAt < 1200 ? tapCount + 1 : 1
  tapKind = kind
  tapAt = now
  return tapCount
}
function tapAchievement(id: TapAchievementId) {
  const fresh = unlockTapAchievement(achievements.value, id)
  if (!fresh) return
  saveAchievements(achievements.value)
  achievementToasts.value.push(fresh)
  if (achievementToasts.value.length === 1) showNextAchievement()
}
function easterEggs(kind: string) {
  const n = tapStreak(kind)
  if (kind === 'well' && n >= 5) {
    tapCount = 0
    session.game.coins += 1
    sfx.splash()
    flyCoins(scene?.placeScreenPoint('well', 1) ?? { x: 0, y: 0 }, 1)
    say(t('hud.pilot.notices.wish'))
    tapAchievement('wish-well')
    commit()
  } else if (kind === 'keeper' && n >= 5) {
    if (!scene?.keeperDance(3)) return
    tapCount = 0
    sfx.festival()
    say(t('hud.pilot.notices.dance'))
    tapAchievement('keeper-dance')
  }
}

// --- Покупатели: нажал — машет и отвечает; три нажатия подряд — оставляет монетку на чай (не чаще раза в минуту) ---
const BUYER_IDS = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9', 'b10'] as const
const buyerLines = () => BUYER_IDS.map((id) => t(`hud.pilot.buyers.${id}`))
const tipLines = () => [t('hud.pilot.tips.t1'), t('hud.pilot.tips.t2'), t('hud.pilot.tips.t3')]
const TIP_COOLDOWN_SEC = 60
const buyerLine = ref<{ id: number; x: number; y: number; text: string } | null>(null)
let buyerLineTimer = 0,
  buyerLineId = 0,
  buyerTaps = 0,
  buyerTapAt = 0,
  tipAt = -Infinity,
  lastLine = ''
const pickLine = (lines: readonly string[]) => {
  const rest = lines.filter((l) => l !== lastLine)
  return (lastLine = rest[Math.floor(Math.random() * rest.length)]!)
}
function buyerTap(at: { x: number; y: number }, waved: boolean) {
  const now = performance.now()
  buyerTaps = now - buyerTapAt < 1500 ? buyerTaps + 1 : 1
  buyerTapAt = now
  let text = pickLine(buyerLines())
  if (buyerTaps >= 3 && session.game.time >= tipAt) {
    buyerTaps = 0
    tipAt = session.game.time + TIP_COOLDOWN_SEC
    const coins = 1 + Math.floor(Math.random() * 2)
    session.game.coins += coins
    session.game.stats.coinsEarned += coins
    flyCoins(at, coins)
    text = pickLine(tipLines())
    commit()
  }
  if (waved) sfx.greet()
  buyerLine.value = { id: ++buyerLineId, x: at.x, y: at.y, text }
  clearTimeout(buyerLineTimer)
  buyerLineTimer = window.setTimeout(() => (buyerLine.value = null), 2200)
  followBuyer()
}
/** Реплика едет за покупателем и за камерой, пока видна. */
let followFrame = 0
function followBuyer() {
  cancelAnimationFrame(followFrame)
  const step = () => {
    const line = buyerLine.value
    if (!line) return
    const p = scene?.tappedBuyerPoint()
    if (p) [line.x, line.y] = [p.x, p.y]
    followFrame = requestAnimationFrame(step)
  }
  followFrame = requestAnimationFrame(step)
}

function select(value: SceneSelection | null) {
  questLog.value = false
  if (!value) return closePanel()
  easterEggs(value.kind)
  // В «Большой банке» банка выбирается как площадка фестиваля (её точка в планировке сценария — на месте колодца).
  if (JAR && value.kind === 'festival') return openJar()
  jarOpen.value = false
  buildMenu.value = false
  selected.value = value
  if (value.kind === 'site') {
    siteChosen.value = true
    return
  }
  building.value = false
  siteChosen.value = false
  if (value.kind !== 'board') return
  if (session.homestead.board && session.homestead.unread) {
    inspectBoard(session.homestead)
    revision.value++
  }
  persist()
}
function closePanel() {
  jarOpen.value = false
  building.value = false
  buildMenu.value = false
  siteChosen.value = false
  selected.value = null
}
/** Любая доступная кнопка интерфейса тихо щёлкает. */
function onButtonClick(event: MouseEvent) {
  if ((event.target as Element | null)?.closest('button:not(:disabled)')) sfx.click()
}
/** Escape закрывает верхнее окно, по одному за нажатие. */
function onKey(event: KeyboardEvent) {
  if (cutscene.value) return
  if (event.key !== 'Escape' || event.repeat) return
  if (festivalShow.value || gladeVisible.value) return
  if (achievementsOpen.value) achievementsOpen.value = false
  else if (miniOpen.value)
    return // мини-игра закрывается сама — с наградой за набранное, как крестиком
  else if (finale.value) closeFinale()
  // меню историй поверх идущей игры — как «Продолжить»; на старте (до выбора истории) закрывать нечего
  else if (scenarioMenu.value && sceneStarted.value) scenarioMenu.value = false
  else if (jarFinale.value) leaveJar()
  else if (settings.value) settings.value = false
  else if (questLog.value) questLog.value = false
  else if (cheatsOpen.value) cheatsOpen.value = false
  else if (keeperLine.value) keeperLine.value = ''
  else closePanel()
}
function dismissBuildMenuOutside(event: PointerEvent) {
  if (!buildMenu.value || building.value) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('.blender-pilot__sidebar')) return
  closePanel()
}
/** Без `kind` открывает меню стройки, с ним — сразу показывает место на карте. */
function openBuild(kind?: BuildKind | 'seeds' | 'buckwheatSeeds' | 'melter') {
  questLog.value = false
  closePanel()
  if (!kind) {
    buildMenu.value = true
    return
  }
  // Воскоплавка встаёт на своё место во дворе сразу: камера к ней, открыта её панель.
  if (kind === 'melter') {
    const result = upgradeBlenderMelter(session)
    if (!result.ok) {
      say(ERROR_TEXT[result.error])
      buildMenu.value = true
    } else {
      sfx.build()
      scene?.focusPlace('melter', 1.4)
      select({ kind: 'melter' })
    }
    return commit()
  }
  // Семена покупаются сразу, места на карте у них нет.
  if (kind === 'seeds' || kind === 'buckwheatSeeds') {
    const result = kind === 'seeds' ? buyLavenderSeeds(session) : buyBuckwheatSeeds(session)
    if (!result.ok) say(ERROR_TEXT[result.error])
    else sfx.build()
    buildMenu.value = true
    return commit()
  }
  buildKind.value = kind
  building.value = true
  syncInteraction()
  const point = scene?.siteScreenPoint()
  if (point) sitePoint.value = point
  scene?.focusSite()
}
function openJar() {
  closePanel()
  jarOpen.value = true
  selected.value = { kind: 'festival' } // кольцо под банкой; панель — JarPanel (её ветка в шаблоне раньше)
  if (session.game.jar && !session.game.jar.opened) {
    session.game.jar.opened = true
    persist()
  }
  scene?.focusPlace('festival')
}
/**
 * Банка прошла отметку: праздник у банки и на плашке банки на несколько секунд — что открылось.
 * Новые постройки сами видны в магазине: счётчик на его кнопке растёт.
 */
const jarUnlocked = ref('')
let jarUnlockTimer: ReturnType<typeof setTimeout> | undefined
/** Наполнение на прошлом кадре: мёд в банку льётся и в шаге игры, и при сборе вручную. */
let jarSeen: number | null = null
function noteJarUnlock() {
  const target = jar.value.target,
    after = session.game.jar?.filled ?? 0,
    before = jarSeen ?? after
  jarSeen = after
  // несколько отметок за раз (крупный сбор) — одно уведомление и один звук на все
  const passed = jar.value.milestones.filter((m) => before < m.at * target && after >= m.at * target)
  if (!passed.length) return
  sfx.confetti()
  scene?.celebrate('festival')
  const text = passed.map((m) => jarMilestoneText(m.text)).join(', ')
  jarUnlocked.value = text[0]!.toUpperCase() + text.slice(1)
  clearTimeout(jarUnlockTimer)
  jarUnlockTimer = setTimeout(() => (jarUnlocked.value = ''), 6000)
}
/** Сколько ступеней колодца открыто и когда следующая: в кампании — автополив с главы 6, в банке — по отметкам. */
const wellCap = computed(() => {
  if (!JAR)
    return {
      cap: CONFIG.wellLevels.length - Number(!festivalChapter.value),
      unlock: festivalChapter.value ? '' : t('hud.pilot.inChapter6'),
    }
  const cap = goalCaps(session).well
  const at = jarUnlockAt((c) => c.well > Math.max(cap, farm.value.wellLevel))
  return {
    cap,
    unlock: at === null ? '' : t('hud.pilot.unlockOn', { pct: String(Math.round(at * 100)), of: goalText().of }),
  }
})
/** Банка наполнена: рекорд, праздник у банки и итог. Проверяется в игровом цикле. */
// время хранится в миллисекундах и форматируется при показе: на текущем языке, даже если его сменили после финиша
type GoalResult = { timeMs: number; bestMs?: number; record: boolean }
const jarFinale = ref<GoalResult | null>(null)
/** Все три истории пройдены: кнопка итогов ведёт «К историям», а не к «Новым историям». */
const storiesDone = computed(() => (['apiary', 'jar', 'statue'] as ScenarioId[]).every((id) => records.value[id]))
function finishJar() {
  sfx.confetti()
  // Банка: финиш — полная банка; полюбоваться ею, потом итоги. Статуя: детали готовы, но финиш — снятие покрывала
  // (revealMasterpiece): рекорд, достижение и итоги — там.
  if (GOAL === 'jar') {
    recordGoal()
    goalFinale()
  } else {
    scene?.focusPlace('festival', 1.6)
    scene?.celebrate('festival')
    openJar()
  }
  persist()
}
/** Финиш истории: рекорд, итог (время запоминается в сохранении) и достижения. */
function recordGoal() {
  crazyHappytime()
  const before = records.value[GOAL]?.bestMs
  records.value = recordFinish(GOAL, session.elapsedMs)
  if (session.game.jar) session.game.jar.finishedMs = session.elapsedMs
  jarResult = {
    timeMs: session.elapsedMs,
    bestMs: records.value[GOAL]!.bestMs,
    record: before === undefined || session.elapsedMs < before,
  }
  checkAchievements()
}
let jarResult: GoalResult | null = null
function showJarFinale() {
  cutscene.value = false
  // итог поверх чистой карты: панель статуи или банки справа закрывается
  closePanel()
  // после перезагрузки итога в памяти нет — время берётся из записанного финиша, а не растущее текущее
  jarFinale.value = jarResult ?? {
    timeMs: session.game.jar?.finishedMs ?? session.elapsedMs,
    bestMs: records.value[GOAL]?.bestMs,
    record: false,
  }
}
function finaleToStories() {
  closeFinale()
  closePanel()
  scenarioMenu.value = true
}
function leaveJar() {
  jarFinale.value = null
  closePanel()
  scenarioMenu.value = true
}
// --- Котик-пчёлка: изредка пролетает над пасекой; поймали — монеты примерно за 20 секунд дохода ---
// События на карте: котик, дикий рой, золотая сота — раз в 2–3 минуты, случайно, без повтора подряд.
let eventTimer: ReturnType<typeof setTimeout> | undefined
let lastEvent: MapEvent | null = null
function scheduleEvent(range: readonly [number, number] = EVENT_EVERY_SEC) {
  clearTimeout(eventTimer)
  eventTimer = setTimeout(launchEvent, eventDelay(range))
}
/** Запустить событие (kind — для читов; без него — случайное из открытых в этой главе). */
function launchEvent(kind?: MapEvent) {
  // во время загрузки, праздника или в фоне гости не приходят — ждём следующего раза
  const calm = loadingShown.value || !!jarFinale.value || document.hidden
  const pick =
    kind ?? (calm || disposed ? null : pickEvent(availableEvents(JAR ? null : chapterIndex.value), lastEvent))
  const launched =
    pick === 'cat'
      ? !!scene?.launchCat(catchCat)
      : pick === 'swarm'
        ? !!scene?.launchSwarm(catchSwarm)
        : pick === 'comb'
          ? showComb()
          : false
  if (launched) lastEvent = pick
  if (!kind) scheduleEvent()
  return launched
}
/** Пойманный гость: счётчики достижений и «Удачный денёк» в этом прохождении. */
function guestCaught(kind: MapEvent) {
  const store = achievements.value
  if (kind === 'cat') store.cats++
  if (kind === 'swarm') store.swarms++
  if (kind === 'comb') store.combs++
  const run = (store.run[SCENARIO] ??= [])
  if (!run.includes(kind)) run.push(kind)
  checkAchievements()
  revision.value++
  collectionRev.value++
  persist()
}
function catchCat(at: { x: number; y: number }) {
  // у статуи котик несёт восковые бруски — то, из чего лепят детали
  const st = GOAL === 'statue' ? session.game.statue : undefined
  if (st) {
    const bars = catStatueBars(barsRate(session.game))
    st.bars = (st.bars ?? 0) + bars
    sfx.cat()
    say(t('hud.pilot.catBars', { count: String(bars) }))
    return guestCaught('cat')
  }
  // в «Большой банке» котик несёт мёд к цели — прямо в банку
  const pot = GOAL === 'jar' ? session.game.jar : undefined
  if (JAR && pot) {
    const honey = Math.min(catJarHoney(jar.value.honeyPerMin), Math.max(0, jar.value.target - pot.filled))
    pot.filled += honey
    grantJarRewards(session.game, session.homestead.config)
    sfx.cat()
    flyToJarFrom(at, honey)
    say(t('hud.pilot.catHoney', { honey: String(honey) }))
    return guestCaught('cat')
  }
  const coins = catCoins(farm.value.incomePerMin)
  session.game.coins += coins
  session.game.stats.coinsEarned += coins
  sfx.cat()
  flyCoins(at, coins)
  say(t('hud.pilot.catCoins', { coins: String(coins) }))
  guestCaught('cat')
}
function catchSwarm(at: { x: number; y: number }) {
  const result = catchSwarmEvent(session.game, farm.value.incomePerMin)
  sfx.swarm()
  if (result.hiveId !== null) say(t('hud.pilot.swarmBee'))
  else {
    flyCoins(at, result.coins)
    say(t('hud.pilot.swarmCoins', { coins: String(result.coins) }))
  }
  guestCaught('swarm')
}
/** Золотая сота у случайного улья; лежит COMB_LIFETIME_SEC, потом тихо гаснет. */
const comb = ref<{ hiveId: number } | null>(null)
// --- Мини-игры привязаны к постройкам: у медогонки и воскоплавки свой значок и свой 5-минутный перерыв ---
/** Медогонка — мёда ×2 (кампания, банка). Воскоплавка — отливка воска: в кампании изделия на склад, у статуи — монеты. */
type MiniGame = 'crank' | 'wax'
const MINI_GAMES: readonly MiniGame[] = ['crank', 'wax']
/** Где стоит постройка мини-игры: у статуи воскоплавка — на месте медогонки. */
const MINI_PLACE: Record<MiniGame, string> = { crank: 'extractor', wax: SCENARIO === 'statue' ? 'extractor' : 'melter' }
const miniPoint = reactive<Record<MiniGame, Point>>({ crank: { x: -999, y: -999 }, wax: { x: -999, y: -999 } })
/**
 * Игровое время (с), с которого значок снова появится. Запоминается в браузере: перезагрузка не сокращает
 * пятиминутное ожидание; в новой игре (запись старше её времени) — первый значок через минуту.
 */
const MINI_KEY = `idle-apiary.mini.${SCENARIO}`
const miniAt: Record<MiniGame, number> = (() => {
  const first = session.game.time + CRANK_FIRST_SEC
  try {
    const saved = JSON.parse(localStorage.getItem(MINI_KEY) ?? 'null') as Partial<Record<MiniGame, number>> | null
    const at = (v: unknown) =>
      typeof v === 'number' && v > session.game.time && v <= session.game.time + CRANK_COOLDOWN_SEC ? v : first
    return { crank: at(saved?.crank), wax: at(saved?.wax) }
  } catch {
    return { crank: first, wax: first }
  }
})()
const miniReady = reactive<Record<MiniGame, boolean>>({ crank: false, wax: false })
const miniOpen = ref<MiniGame | null>(null)
const miniBuilt = (kind: MiniGame) =>
  kind === 'crank' ? !!session.game.extractor : !!session.game.melter || (session.game.statue?.workshop ?? 0) > 0
const miniLabel = (kind: MiniGame) =>
  t(
    kind === 'crank'
      ? 'hud.pilot.mini.crank'
      : SCENARIO === 'statue'
        ? 'hud.pilot.mini.waxStatue'
        : 'hud.pilot.mini.waxStock',
  )
function miniPlayed(kind: MiniGame) {
  miniOpen.value = null
  miniReady[kind] = false
  miniAt[kind] = session.game.time + CRANK_COOLDOWN_SEC
  try {
    localStorage.setItem(MINI_KEY, JSON.stringify(miniAt))
  } catch {
    // хранилище недоступно — ожидание просто не переживёт перезагрузку
  }
}
/** Отливка воска: у статуи — бруски прямо к статуе; в кампании свечи и бруски ложатся на склад воскоплавки. */
function finishWax(_score: number, items: Record<WaxItem, number>) {
  miniPlayed('wax')
  if (!items.candle && !items.bar) say(t('hud.pilot.waxMissed'))
  else if (SCENARIO === 'statue' && session.game.statue) {
    const bars = items.bar
    session.game.statue.bars = (session.game.statue.bars ?? 0) + bars
    sfx.goldenComb()
    say(t('hud.pilot.waxToStatue', { n: String(bars) }))
  } else {
    const candles = items.candle ? (grantWaxGoods(session.game, items.candle, 'candle')?.count ?? 0) : 0,
      bars = items.bar ? (grantWaxGoods(session.game, items.bar, 'bar')?.count ?? 0) : 0
    sfx.goldenComb()
    const got = [
      candles && t('hud.pilot.waxCandles', { n: String(candles) }),
      bars && t('hud.pilot.waxBars', { n: String(bars) }),
    ]
      .filter(Boolean)
      .join(', ')
    say(got ? t('hud.pilot.waxStored', { got }) : t('hud.pilot.waxFull'))
  }
  commit()
}
function finishCrank(score: number) {
  const sec = crankBoostSec(score)
  miniPlayed('crank')
  collectCrank(session.game, sec)
  sfx.goldenComb()
  say(t('hud.pilot.boost', { count: String(sec) }))
}
/** Сота поймана (вспышка) или погасла сама (тихо тает). */
const combTaken = ref(false)
let combTimer: ReturnType<typeof setTimeout> | undefined
function showComb() {
  const hives = session.game.hives
  if (comb.value || !hives.length) return false
  combTaken.value = false
  comb.value = { hiveId: hives[Math.floor(Math.random() * hives.length)]!.id }
  clearTimeout(combTimer)
  combTimer = setTimeout(() => (comb.value = null), COMB_LIFETIME_SEC * 1000)
  return true
}
function takeComb() {
  clearTimeout(combTimer)
  combTaken.value = true
  comb.value = null
  collectComb(session.game)
  sfx.goldenComb()
  say(t('hud.pilot.comb', { sec: String(COMB_BOOST_SEC) }))
  guestCaught('comb')
}
/** Сколько секунд ещё действует золотая сота — плашка у монет. */
const boost = ref(0)
// --- Достижения: общие для всех историй, своё хранилище; проверяются раз в секунду, на финише и на котике ---
const achievements = ref(loadAchievements())
// новая игра — «Удачный денёк» считается заново
if (!restored) achievements.value.run[SCENARIO] = []
const achievementsOpen = ref(false)
// Книга закрывает карту целиком: пока она открыта, карта не перерисовывается (на iPhone не хватало памяти)
watch(
  () => bookOpen.value || achievementsOpen.value || gladeVisible.value,
  (on) => scene?.setCovered(on),
)
/** Вкладка скрыта — игра стоит (и SDK узнаёт о паузе). */
const tabHidden = ref(typeof document !== 'undefined' && document.hidden)
/**
 * Игра идёт: одно условие и для игрового цикла, и для сигнала площадкам. Стоит, пока грузится карта, открыты меню
 * историй, настройки, книга или достижения (книга закрывает карту целиком, откуда бы её ни открыли), идёт приветствие
 * пасечника или вкладка скрыта.
 */
const gameRunning = computed(
  () =>
    sceneStarted.value &&
    !loadingShown.value &&
    !scenarioMenu.value &&
    !settings.value &&
    !bookOpen.value &&
    !gladeVisible.value &&
    !achievementsOpen.value &&
    !intro.value &&
    !tabHidden.value,
)
/**
 * Пасека работает: окна поверх карты (книга, поляна, достижения, настройки) её не останавливают — мёд копится,
 * как в любой idle-игре. Стоит только при загрузке, в меню историй, в приветствии и в скрытой вкладке.
 * Площадкам по-прежнему сообщаем паузу по gameRunning: в окнах игрок не играет.
 */
const simRunning = computed(
  () => sceneStarted.value && !loadingShown.value && !scenarioMenu.value && !intro.value && !tabHidden.value,
)
watch(
  gameRunning,
  (on) => {
    crazyGameplay(on)
    yandexGameplay(on)
  },
  { immediate: true },
)
// Прохождение кампании для CrazyGames: доля глав, 100 — только когда праздник прошёл
watch(
  () =>
    SCENARIO !== 'apiary' || !ready.value
      ? null
      : session.homestead.festival === 'done'
        ? 100
        : Math.min(99, journey.value.share * 100),
  (percent) => percent !== null && crazyCompletion(percent),
  { immediate: true },
)
const achievementToasts = ref<Achievement[]>([])
let achievementTimer: ReturnType<typeof setTimeout> | undefined
let achievementCheckedAt = 0
/** Данные для правил достижений и счётчиков в книге. */
const achievementFarm = () => ({
  scenario: SCENARIO,
  config: session.homestead.config,
  gladeCollection: glade.profile.value.collection,
  boardLevel: session.homestead.board ? session.homestead.boardLevel : 0,
})
// После успешного призыва или переселения. Начисление янтаря само эти ссылки не меняет.
watch([() => glade.profile.value.collection, () => glade.profile.value.homes[SCENARIO]], checkAchievements)
function checkAchievements() {
  // Обновляем гербарий до проверки награды, в том числе при загрузке старой партии.
  if (discoverHoney(VARIETIES.filter((v) => session.game.stats.honeyByVariety[v] > 0))) collectionRev.value++
  const store = achievements.value
  const fresh = unlockAchievements(store, {
    game: session.game,
    bookHoney: bookCollection.value.honey,
    ...achievementFarm(),
    done: JAR ? jar.value.done : session.homestead.festival === 'done',
    elapsedMs: session.elapsedMs,
    finished: (Object.keys(records.value) as ScenarioId[]).filter((id) => records.value[id]),
    cats: store.cats,
    swarms: store.swarms,
    combs: store.combs,
    run: store.run[SCENARIO] ?? [],
  })
  saveAchievements(store)
  syncGlade()
  if (!fresh.length) return
  achievementToasts.value.push(...fresh)
  if (achievementToasts.value.length === fresh.length) showNextAchievement()
}
/** Плашки по одной: каждая со звуком, держится 4 с. */
function showNextAchievement() {
  if (setupDone && overlayOpen.value) return
  if (!achievementToasts.value.length) {
    // плашки наград кончились — очередь отложенного сообщения
    if (pendingNotice) say(pendingNotice)
    return
  }
  // сообщение, которое уже висело, уступает место плашке и вернётся после неё
  if (notice.value) {
    pendingNotice = notice.value
    notice.value = ''
    clearTimeout(noticeTimer)
  }
  sfx.achievement()
  clearTimeout(achievementTimer)
  achievementTimer = setTimeout(() => {
    achievementToasts.value.shift()
    showNextAchievement()
  }, 4000)
}
/**
 * Открыто окно поверх карты. Плашки наград и сообщения ждут его закрытия: иначе плашка закрывала ползунки
 * настроек, а касание сквозь неё попадало в кнопки окна (смена языка).
 */
const overlayOpen = computed(
  () =>
    settings.value ||
    scenarioMenu.value ||
    questLog.value ||
    bookOpen.value ||
    gladeVisible.value ||
    achievementsOpen.value ||
    finale.value ||
    !!jarFinale.value ||
    !!intro.value ||
    !!away.value,
)
watch(overlayOpen, (open) => {
  if (open) {
    clearTimeout(achievementTimer)
    // сообщение, которое уже висело над картой, прячется вместе с картой и вернётся после закрытия окна
    if (notice.value) {
      pendingNotice = notice.value
      notice.value = ''
      clearTimeout(noticeTimer)
    }
  } else {
    showNextAchievement()
    if (pendingNotice) say(pendingNotice)
  }
})
/** Действия «Воскового шедевра»: постамент, воскоплавка, деталь, снятие покрывала. */
function statueAct(result: commands.CommandResult, sound: () => void = sfx.build) {
  if (!result.ok) {
    sfx.error()
    say(ERROR_TEXT[result.error])
  } else sound()
  afterAction()
}
/** Сколько смотреть на открытую статую или полную банку, прежде чем выйдут итоги. */
const GOAL_FINALE_MS = 5000
let goalFinaleTimer: ReturnType<typeof setTimeout> | undefined
/** Финал истории на карте: панель закрыта, камера на статуе или банке, конфетти; итоги — через паузу. */
function goalFinale() {
  closePanel()
  cutscene.value = true
  scene?.focusPlace('festival', 1.6)
  scene?.celebrate('festival')
  clearTimeout(goalFinaleTimer)
  goalFinaleTimer = setTimeout(showJarFinale, GOAL_FINALE_MS)
}
function revealMasterpiece() {
  statueAct(revealStatue(session.game), sfx.finale)
  if (session.game.statue?.revealed) recordGoal()
  goalFinale()
}
function changeShare(value: number) {
  setJarShare(session, value)
  commit()
}
function openBoard() {
  select({ kind: 'board' })
  scene?.focusBoard()
}
function openFlower(variety: Variety = 'clover') {
  const bed = session.game.flowers.find((f) => f.variety === variety)
  if (!bed)
    return openBuild(({ clover: 'flower', lavender: 'lavenderBed', buckwheat: 'buckwheatBed' } as const)[variety])
  select({ kind: 'flower', id: bed.id })
  scene?.zoomIn()
}
/** Место на карте одно, поэтому выбор и подтверждение — одно нажатие. */
function confirmBuild() {
  const slotId = buildSlot(session.game, buildKind.value, RULES.sites)
  if (!slotId || buildUnavailable.value) return
  select({ kind: 'site', slotId })
  const game = session.game
  const kind = buildKind.value
  const newest = <T extends { id: number }>(list: T[]) => list.reduce((a, b) => (b.id > a.id ? b : a))
  const flowersBefore = game.flowers.length,
    hivesBefore = game.hives.length
  const result = RULES.build(session, kind)
  if (!result.ok) {
    // доска отказывает без кода: если причина — запас на улей, пчелу или цветник, говорим её, а не «нет монет»
    const link = kind === 'board' ? commands.starterBlock(game, SLICE_RULES.boardPrice, CONFIG) : null
    const need = link === 'hive' ? 'needHive' : link === 'bee' ? 'needBee' : link ? 'needFlower' : null
    say(need ? ERROR_TEXT[need] : kind === 'board' ? t('hud.pilot.boardFailed') : ERROR_TEXT[result.error])
  } else {
    if (kind !== 'board') sfx.build()
    if (kind === 'board' || kind === 'festival' || kind === 'well' || kind === 'extractor' || kind === 'shop')
      select({ kind })
    else if (game.flowers.length > flowersBefore) select({ kind: 'flower', id: newest(game.flowers).id })
    else if (game.hives.length > hivesBefore) select({ kind: 'hive', id: newest(game.hives).id })
  }
  commit()
}

/** Режим лавки: ручная продажа дороже на 15 %, но мёд с ульев собираете сами. */
function setShopMode(manual: boolean) {
  if (!commands.setShopManual(session.game, manual).ok) return
  sfx.click()
  say(manual ? t('hud.pilot.manualSale') : t('hud.pilot.autoSale'))
  commit()
}

// --- Действия игрока ---
function harvest(hiveId = farm.value.hiveId) {
  const game = session.game
  const before = game.coins,
    order = orderSnapshot()
  const jarBefore = game.jar?.filled ?? 0
  commands.harvestHive(game, hiveId, session.homestead.config)
  flyOrderHoney(order)
  if (JAR) flyToJar(hiveId, (game.jar?.filled ?? 0) - jarBefore)
  const earned = game.coins - before
  if (earned > 0) {
    sfx.coins(earned)
    flyCoins(hivePoint(hiveId), earned)
  }
  afterAction()
}
/** Покупка или полив; правила сценария решают, можно ли (в банке — потолки по наполнению). */
function act(action: FarmAction) {
  const result = RULES.act(session, action)
  if (!result.ok) {
    sfx.error()
    say(
      JAR && result.error === 'maxLevel' && jar.value.next
        ? t('hud.pilot.unlockWhen', { unlock: goalText().unlock, pct: String(jar.value.next.at * 100) })
        : ERROR_TEXT[result.error],
    )
  } else if (action.kind === 'water') sfx.splash()
  else if (action.kind === 'bee') sfx.bee()
  else sfx.build()
  afterAction()
}
function afterAction() {
  drainEvents(session.game)
  revision.value++
  syncProduction()
  persist()
}
function acceptOrder(id: number) {
  takeOrder(session.homestead, id)
  commit()
}
function upgradeBoardAction() {
  if (upgradeBoard(session.homestead)) sfx.expand()
  else sfx.error()
  commit()
}
function dropOrder(id: number) {
  dropQueued(session.homestead, id)
  commit()
}
function cancelOrder() {
  declineOrder(session.homestead)
  commit()
}
function claimRewards(button: HTMLElement) {
  const total = quests.claim()
  if (!total) return
  flyFrom(button, total)
  persist()
}
/** «Цели главы» из пустого магазина: магазин закрывается, открывается журнал заданий. */
function openGoals() {
  closePanel()
  questLog.value = true
  guideHidden.value = false
}
function toggleJourney() {
  questLog.value = !questLog.value
  guideHidden.value = false
}
/** Стрелка на карточке задания: открывает то, что ведёт к цели. */
function guideAction() {
  const action = guide.value?.action
  const game = session.game
  questLog.value = action === 'journey'
  switch (action) {
    case 'journey':
      return
    case 'build-board':
      return boardState.value === 'none' ? openBuild('board') : openBoard()
    case 'board':
      return openBoard()
    case 'build-bed':
    case 'flower':
      return openFlower()
    case 'build-hive': {
      if (hasFreeCloverHiveSlot.value) return openBuild('hive')
      return select({ kind: 'hive', id: (extraHive.value ?? game.hives[0]!).id })
    }
    default: {
      let hive = game.hives[0]
      if (action === 'second-hive') hive = extraHive.value
      else if (action === 'weaker-hive') hive = [...game.hives].sort((a, b) => a.level - b.level)[0]
      if (!hive) return openBuild('hive')
      select({ kind: 'hive', id: hive.id })
      if (hive !== extraHive.value) scene?.zoomIn()
    }
  }
}

// --- Игровой цикл ---
const moved = (a: Point, b: Point) => Math.abs(a.x - b.x) > 0.1 || Math.abs(a.y - b.y) > 0.1
/** Значки следуют за постройками, когда камера двигается. */
/** Камера, состояние игры и стройка одной строкой: если не изменились, экранные точки значков прежние. */
let markersKey = ''
function trackMarkers() {
  if (!scene) return
  const key = `${scene.viewKey()}|${revision.value}|${building.value}|${buildKind.value}|${selected.value?.kind ?? ''}|${miniReady.crank}|${miniReady.wax}`
  if (key === markersKey) return
  markersKey = key
  const points = scene.markerPoints()
  const old = markers.value
  const changed = (a: Record<number, Point>, b: Record<number, Point>) =>
    Object.keys(a).length !== Object.keys(b).length ||
    Object.entries(a).some(([id, p]) => !b[Number(id)] || moved(p, b[Number(id)]!))
  if (changed(points.hives, old.hives) || changed(points.flowers, old.flowers)) markers.value = points
  if (building.value) {
    const point = scene.siteScreenPoint()
    if (moved(point, sitePoint.value)) sitePoint.value = point
  }
  if (JAR) {
    const point = scene.jarScreenPoint()
    if (moved(point, jarPoint.value)) jarPoint.value = point
  }
  for (const kind of MINI_GAMES)
    if (miniReady[kind]) {
      const point = scene.placeScreenPoint(MINI_PLACE[kind], 2.2)
      if (moved(point, miniPoint[kind])) miniPoint[kind] = point
    }
  if (trade.value.owned || trade.value.pending) {
    const point = scene.boardScreenPoint()
    if (moved(point, boardMarker.value)) boardMarker.value = point
  }
}
/** Состояние доски и заказа одной строкой: по её смене видно, что пора сохраниться. */
function checkpoint() {
  const { board, phase, receipts, festival, festivalStep } = session.homestead
  return `${board}:${boardPending(session.homestead)}:${phase}:${receipts[0]?.id ?? ''}:${festival}:${festivalStep}`
}
/** Банка была полной в прошлом кадре (null — ещё ни одного кадра). */
let jarSeenDone: boolean | null = null
function step(now: number) {
  if (disposed) return
  const before = checkpoint()
  const hadBoard = session.homestead.board
  const festivalBefore = session.homestead.festival
  const festivalStepBefore = session.homestead.festivalStep
  const receiptId = session.homestead.receipts[0]?.id
  // производство идёт и под открытыми окнами (simRunning); document.hidden — сразу, не дожидаясь события
  if (previous !== null && simRunning.value && !document.hidden) {
    const order = orderSnapshot()
    const events: GameEvent[] = []
    if (advanceBlenderProduction(session, (now - previous) * speed.value, events)) productionDirty = true
    // Панель и подсказки пересчитываются не чаще 4 раз в секунду: на телефоне частые пересчёты Vue заметно грузят кадр.
    if (productionDirty && now - revisionAt >= REVISION_MS) {
      productionDirty = false
      revisionAt = now
      revision.value++
    }
    flyOrderHoney(order)
    if (JAR) showJarSales(events, now)
    else showShopSales(events, now)
    // лавка продала мёд — сцена показывает продажу на прилавке
    if (events.some((e) => e.type === 'honey' && e.by === 'shop' && e.coins > 0)) scene?.shopSale()
  }
  updateCoinsShown()
  if (JAR && previous !== null) jarDisplay(now - previous)
  const boostNow = Math.ceil(boostLeft(session.game))
  if (boostNow !== boost.value) boost.value = boostNow
  for (const kind of MINI_GAMES) {
    const now = miniBuilt(kind) && session.game.time >= miniAt[kind]
    if (now !== miniReady[kind]) miniReady[kind] = now
  }
  if (now - achievementCheckedAt > 1000 && sceneStarted.value && !loadingShown.value) {
    achievementCheckedAt = now
    checkAchievements()
    secretsTick()
  }
  previous = now
  syncProduction()
  rareTick()
  awayTick()
  // Финиш банки ловится по переходу «не полна → полна» между кадрами, а не внутри кадра: мёд может долиться и по
  // нажатию (сбор рукой), а jar кэшируется по revision — внутри одного кадра переход тогда не виден и праздника не было.
  // Первый кадр только запоминает состояние: полная банка из сохранения праздник не повторяет.
  const jarDone = JAR && jarView(session.game, session.homestead.config).done
  if (jarSeenDone === null) jarSeenDone = jarDone
  if (JAR && jarDone && !jarSeenDone) {
    jarSeenDone = true
    finishJar()
  } else if (JAR) noteJarUnlock()
  // задания и их награды — только в кампании: у банки и статуи своих заданий нет, а стартовый улей засчитывал бы
  // задание кампании и давал +5 при каждом входе
  if (!JAR && quests.advance(now)) persist()
  // Награда за задание начисляется сама: монеты летят от карточки к счётчику.
  if (!JAR && ready.value && quests.claimable.value > 0) {
    const total = quests.claim()
    const card = root.value?.querySelector<HTMLElement>('.quest-card')
    if (total && card) flyFrom(card, total)
    persist()
  }
  if (!idle.value && performance.now() - lastInput > 25_000) idle.value = true

  // Доска достроена, заказ сменил этап или оплачен — отклик и сохранение.
  const receipt = session.homestead.receipts[0]
  // Пока панель доски открыта, новые предложения сразу считаются просмотренными.
  if (selected.value?.kind === 'board' && session.homestead.board && session.homestead.unread) {
    inspectBoard(session.homestead)
    revision.value++
  }
  if (checkpoint() !== before) {
    syncInteraction()
    if (!hadBoard && session.homestead.board) sfx.build()
    if (festivalBefore !== 'done' && session.homestead.festival === 'done') {
      // Праздник: сначала камера на наряженную площадку и конфетти, затем своя сцена на вечерней
      // поляне, после неё — итоги и титры. Без паузы переход в ролик был резким.
      records.value = recordFinish('apiary', session.elapsedMs)
      checkAchievements()
      crazyHappytime()
      startFestivalIntro()
    } else if (session.homestead.festivalStep > festivalStepBefore) {
      // этап подготовки готов: конфетти над площадкой, пасечник радуется, и что дальше
      // названия этапов — на языке игрока (в ядре они русские); строчными не делаем: в немецком это существительные
      const done = festivalStepTitle(festivalStepBefore),
        next = festivalStepTitle(session.homestead.festivalStep)
      sfx.confetti()
      scene?.focusPlace('festival', 1.4)
      scene?.celebrate('festival')
      say(t('hud.pilot.stepDone', { done, next }))
    }
    if (receipt && receipt.id !== receiptId && !isFestivalOrder(receipt)) {
      quests.noteOrder(receipt.amount)
      sfx.coins(receipt.reward)
      flyCoins(boardMarker.value, receipt.reward)
    }
    persist()
  }
  trackMarkers()
  clock = requestAnimationFrame(step)
}

/** Сколько правого края карты закрывает колонка панели (альбом телефона); шторка снизу и широкий экран — 0. */
function sidebarInset() {
  const canvas = host.value?.getBoundingClientRect()
  const panel = root.value?.querySelector<HTMLElement>('.blender-pilot__shop')
  if (!canvas || !panel || (canvas.width > 760 && canvas.height > 500)) return 0
  const box = panel.getBoundingClientRect()
  if (!box.width || box.left <= canvas.left + 1 || box.height < canvas.height / 2) return 0
  return Math.max(0, canvas.right - box.left)
}
/** Сколько низа карты закрывает шторка панели (телефон, портрет); иначе 0. */
function sheetInset() {
  const canvas = host.value?.getBoundingClientRect()
  const sheet = root.value?.querySelector<HTMLElement>('.blender-pilot__sidebar')
  if (!canvas || !sheet || (canvas.width > 760 && canvas.height > 500)) return 0
  const box = sheet.getBoundingClientRect()
  if (!box.height || box.left > canvas.left + 1) return 0
  return Math.max(0, canvas.bottom - box.top)
}
// Открылась панель объекта на телефоне — камера плавно ставит объект в середину свободной части экрана.
watch(selected, (value) => {
  if (!value || value.kind === 'site') return
  void nextTick(() => requestAnimationFrame(() => (sheetInset() || sidebarInset()) && scene?.centerSelection()))
})
async function mountScene() {
  const request = ++sceneRequest
  ready.value = false
  loadProgress.value = 0
  startLoadingClock()
  failure.value = ''
  scene?.destroy()
  scene = undefined
  try {
    const options = {
      ...sceneOptions(),
      stage: mapStage.value,
      state: session.game,
      onSound: (sound: SceneSound) => sfx[sound](),
      onBuyerTap: buyerTap,
      viewInset: sidebarInset,
      viewInsetBottom: sheetInset,
    }
    const next = await createBlenderScene(host.value!, options, select, (share) => {
      if (request === sceneRequest) loadProgress.value = share
    })
    if (disposed || request !== sceneRequest) return next.destroy()
    scene = next
    markersKey = ''
    scene.setStage(mapStage.value)
    scene.setOptions(sceneOptions())
    syncProduction()
    syncInteraction()
    ready.value = true
  } catch (error) {
    if (!disposed && request === sceneRequest) {
      // игроку — понятная строка на его языке, подробности — в консоль
      console.error(error)
      failure.value = t('hud.loading.error')
    }
  }
}
function onVisibility() {
  previous = null
  tabHidden.value = document.hidden
  if (document.hidden) {
    persist()
    stampAway(SCENARIO)
  } else checkAway()
}
onMounted(() => {
  if (sceneStarted.value) void mountScene()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', persist)
  window.addEventListener('pagehide', () => stampAway(SCENARIO))
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onButtonClick, true)
  saveTimer = setInterval(persist, 15_000)
  persist()
  if (persistence?.loaded?.source === 'backup') say(t('hud.pilot.restored'))
  clock = requestAnimationFrame(step)
  scheduleEvent(EVENT_FIRST_SEC)
})
const liveAdvice = computedFromGame(() => keeperAdvice(session.game, trade.value.active?.rows ?? [], canPlantBed))
// Внизу скрипта: совет читает buildMenuItems и trade — раньше их объявления нельзя.
// Совет держится не меньше ADVICE_HOLD_MS: пасечник сам собирает мёд и поливает, и узкое место меняется каждые
// пару секунд — без задержки совет мелькает и пропадает раньше, чем его прочитаешь.
const ADVICE_HOLD_MS = 10000
const advice = ref<KeeperAdvice>({ text: '', target: null })
let adviceAt = 0
let adviceTimer: ReturnType<typeof setTimeout> | undefined
function takeAdvice() {
  clearTimeout(adviceTimer)
  adviceTimer = undefined
  advice.value = liveAdvice.value
  adviceAt = Date.now()
}
watch(
  () => liveAdvice.value.text,
  (text) => {
    if (text === advice.value.text || adviceTimer) return
    const wait = adviceAt + ADVICE_HOLD_MS - Date.now()
    if (wait <= 0) takeAdvice()
    else adviceTimer = setTimeout(takeAdvice, wait)
  },
)
// открыл панель пасечника — свежий совет сразу
watch(
  () => selected.value?.kind === 'keeper',
  (open) => open && takeAdvice(),
)
onBeforeUnmount(() => {
  clearTimeout(goalFinaleTimer)
  clearTimeout(chapterBannerTimer)
  clearTimeout(festivalIntro)
  cancelAnimationFrame(followFrame)
  clearTimeout(eventTimer)
  clearTimeout(combTimer)
  clearTimeout(dewTimer)
  clearTimeout(achievementTimer)
  clearTimeout(keeperLineTimer)
  clearTimeout(adviceTimer)
  cancelAnimationFrame(loadingFrame)
  persist()
  disposed = true
  clearInterval(saveTimer)
  clearTimeout(noticeTimer)
  cancelAnimationFrame(clock)
  window.removeEventListener('pagehide', persist)
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('click', onButtonClick, true)
  document.removeEventListener('visibilitychange', onVisibility)
  scene?.destroy()
})
</script>

<template>
  <div
    ref="root"
    class="blender-pilot"
    :class="{
      'blender-pilot--panel': panelOpen,
      'blender-pilot--coach': !!coach,
      'blender-pilot--building': building,
      'blender-pilot--boost': !!boost,
      'blender-pilot--glade': gladeAvailable,
    }"
    @pointerdown.capture="(noteInput(), dismissBuildMenuOutside($event))"
  >
    <div ref="host" class="blender-pilot__canvas"></div>
    <div v-if="cutscene" class="blender-pilot__cutscene" @pointerdown.stop.prevent @wheel.stop.prevent></div>
    <Transition name="loading-screen">
      <LoadingScreen v-if="sceneStarted && loadingShown" :progress="loadingBar" :failure="failure" />
    </Transition>

    <div class="blender-pilot__resources">
      <span
        ref="coinPlate"
        class="blender-pilot__plate"
        :class="{ 'blender-pilot__plate--pulse': coinPulse }"
        :aria-label="t('hud.pilot.coins', { coins: String(farm.balance) })"
      >
        <GameIcon name="coin" />
        {{ coins(coinsShown ?? farm.balance) }}
      </span>
      <!-- Глава — рядом с монетами: прогресс читается вместе с ресурсами, справа остаются только служебные кнопки. -->
      <GameButton
        v-if="!JAR && journey.label"
        pill
        :ready="claimable > 0"
        :badge="claimable"
        :aria-label="claimable ? t('hud.pilot.journeyClaim', { n: String(claimable) }) : t('hud.pilot.journey')"
        @click="toggleJourney"
      >
        <GameIcon name="star" />
        <span class="blender-pilot__journey-label">{{ journey.label }}</span>
      </GameButton>
    </div>
    <!-- справа сверху — временные эффекты и настройки; слева — экономика, глава и заказ -->
    <GameTools
      :glade="gladeAvailable"
      :glade-new="!!glade.profile.value.tickets"
      @glade="openGlade()"
      :book-new="bookNew"
      @book="openBook()"
      @settings="settings = true"
      @cheats="cheatsOpen = !cheatsOpen"
    >
      <span v-if="boost" class="blender-pilot__boost" :aria-label="t('hud.pilot.boostAria', { sec: String(boost) })">
        <GameIcon name="jar" />
        {{ t('hud.pilot.boostText', { time: formatDuration(boost) }) }}
      </span>
    </GameTools>
    <FlowerGlade v-if="gladeVisible" :control="glade" @book="openSpecial($event, true)" />
    <CheatPanel v-if="CheatPanel && cheatsOpen" v-model:speed="speed" @cheat="cheat" @close="cheatsOpen = false" />

    <div class="blender-pilot__goals">
      <!-- в историях банки и статуи заданий нет; статуя открыта — цель достигнута, плашка прогресса больше не нужна -->
      <template v-if="JAR">
        <JarCard
          v-if="!statue?.revealed"
          :jar="jar"
          :statue="statue"
          :tip="!jar.statue && !session.game.jar?.opened"
          :push="!jar.statue && !jar.next && !jar.done && jar.share < 1"
          :unlocked="jarUnlocked"
          @open="openJar"
        />
      </template>
      <Transition v-else name="blender-pilot-pop">
        <QuestCard
          v-if="festivalCard && !guideHidden"
          :number="0"
          :ribbon="t('hud.pilot.festival.ribbon')"
          :title="festivalCard.title"
          :icon="BUILDING_ICONS.festival"
          :text="festivalCard.text"
          :progress="festivalCard.progress"
          :target="festivalCard.target"
          :reward="0"
          :action-text="festivalCard.actionText"
          :done="false"
          :ready="ready"
          @hide="guideHidden = true"
          @go="festivalAction"
        />
        <QuestCard
          v-else-if="cardGuide && !guideHidden && questCard.phase !== 'gap'"
          :key="cardGuide.id"
          :number="questCard.index + 1"
          :title="cardGuide.title"
          :icon="questIcon(cardGuide.id)"
          :steps="chapterSteps"
          :text="cardGuide.text"
          :progress="cardGuide.progress"
          :target="cardGuide.target"
          :reward="cardGuide.reward"
          :action-text="cardGuide.actionText"
          :done="questCard.phase === 'done'"
          :ready="ready"
          @hide="guideHidden = true"
          @go="guideAction"
        />
      </Transition>
      <FestivalHoney
        v-if="festivalHoneyShown && !festivalGoalsDone"
        :have="festivalHoneyHave"
        :need="FESTIVAL.honey"
        @open="scene?.focusPlace('festival')"
      />
      <OrderTracker
        v-if="trade.owned && trade.active"
        ref="orderTracker"
        :pulse="honeyPulse"
        :customer="trade.active.customer"
        :phase-text="
          trade.phase === 'gathering' && trade.active.waitingWax ? t('hud.pilot.waitMelter') : trade.phaseText
        "
        :step="trade.step"
        :collected="trade.active.collected"
        :amount="trade.active.amount"
        :festival="trade.active.festival"
        @open="trade.active.festival ? festivalAction() : openBoard()"
      />
    </div>

    <template v-for="kind in MINI_GAMES" :key="kind">
      <MiniGameBadge
        v-if="miniReady[kind] && mapActive && !miniOpen"
        :point="miniPoint[kind]"
        :icon="kind === 'crank' ? BUILDING_ICONS.extractor : BUILDING_ICONS.melter"
        :label="miniLabel(kind)"
        :wheel="kind === 'crank'"
        @open="miniOpen = kind"
      />
    </template>
    <Transition :name="combTaken ? 'golden-comb--take' : 'golden-comb--fade'">
      <GoldenComb v-if="comb && ready" :point="hivePoint(comb.hiveId)" @collect="takeComb" />
    </Transition>
    <DewDrop v-if="dew && ready && !bookOpen" :point="flowerPoint(dew.bedId)" @collect="takeDew" />
    <MapMarkers
      :honey="ready && (!farm.shopOwned || farm.shopManual) ? honeyBubbles : []"
      :water="mapActive ? waterBubbles : []"
      :water-all="farm.waterAll"
      :alert="
        mapActive && trade.owned && !trade.active && trade.offers.length && selected?.kind !== 'board'
          ? boardMarker
          : null
      "
      :pointer="mapPointer"
      :site="site"
      :hint="hint"
      @harvest="harvest($event)"
      @water="act({ kind: 'water', bedId: $event })"
      @board="select({ kind: 'board' })"
      @build="confirmBuild"
    />

    <span
      v-for="gain in coinGains"
      :key="gain.id"
      class="blender-pilot__gain"
      :style="{ left: `${gain.x}px`, top: `${gain.y}px` }"
      aria-hidden="true"
    >
      +{{ gain.amount }}
    </span>
    <GameIcon
      name="coin"
      v-for="coin in coinFlights"
      :key="coin.id"
      class="blender-pilot__coin"
      :style="{
        left: `${coin.x}px`,
        top: `${coin.y}px`,
        '--dx': `${coin.dx}px`,
        '--dy': `${coin.dy}px`,
        animationDelay: `${coin.delay}ms`,
      }"
      @animationend="land(coin.id)"
    />
    <span
      v-for="gain in honeyGains"
      :key="gain.id"
      class="blender-pilot__gain blender-pilot__gain--honey"
      :style="{ left: `${gain.x}px`, top: `${gain.y}px` }"
      aria-hidden="true"
    >
      +{{ gain.amount }}
    </span>
    <GameIcon
      name="jar"
      v-for="jar in honeyFlights"
      :key="jar.id"
      class="blender-pilot__coin"
      :style="{
        left: `${jar.x}px`,
        top: `${jar.y}px`,
        '--dx': `${jar.dx}px`,
        '--dy': `${jar.dy}px`,
        animationDelay: `${jar.delay}ms`,
      }"
      @animationend="landHoney(jar.id)"
    />
    <GameIcon
      name="jar"
      v-for="drop in jarFlights"
      :key="drop.id"
      class="blender-pilot__coin"
      :style="{
        left: `${drop.x}px`,
        top: `${drop.y}px`,
        '--dx': `${drop.dx}px`,
        '--dy': `${drop.dy}px`,
        animationDelay: `${drop.delay}ms`,
      }"
      @animationend="landJar(drop.id)"
    />
    <p
      v-if="buyerLine"
      :key="buyerLine.id"
      class="blender-pilot__buyer-line"
      :style="{ left: `${buyerLine.x}px`, top: `${buyerLine.y}px` }"
      aria-live="polite"
    >
      {{ buyerLine.text }}
    </p>
    <p
      v-if="notice"
      class="blender-pilot__notice"
      :class="{ 'blender-pilot__notice--low': achievementToasts.length }"
      role="alert"
    >
      {{ notice }}
    </p>

    <div class="blender-pilot__dock">
      <template v-if="ready">
        <GameButton
          round
          class="blender-pilot__whole"
          :aria-label="t('hud.pilot.wholeMap')"
          :title="t('hud.pilot.wholeMap')"
          @click="scene?.resetCamera()"
        >
          <GameIcon name="zoom-out" />
        </GameButton>
      </template>
    </div>
    <p v-if="saveWarning(saveStatus)" class="blender-pilot__save" role="status">
      {{ saveWarning(saveStatus) }}
    </p>

    <!-- Правый сайдбар: карточка магазина (кнопки и сам магазин) и под ней — отдельная карточка выбранного объекта. -->
    <div class="blender-pilot__sidebar">
      <GamePanel
        tag="div"
        class="blender-pilot__shop"
        :class="{ 'blender-pilot__shop--open': shopOpen, 'blender-pilot__shop--behind': objectOpen }"
      >
        <ShopBar
          :builds="affordableBuilds"
          :upgrades="affordableUpgrades"
          :active="shopActive"
          :hint="hint === 'build'"
          :disabled="!ready"
          :glow="!!jarUnlocked"
          @open="openShop"
        />
        <section v-if="shopOpen" class="blender-pilot__shop-body" :aria-label="t('hud.pilot.shop')">
          <BuildPanel
            v-model:tab="shopTab"
            :options="buildMenuItems"
            :coins="farm.coins"
            :picked="building ? buildKind : null"
            :ready="ready"
            :hint="hint"
            :upgrades="upgradeItems"
            :no-chapters="JAR || (chapterIndex === chapters.length - 1 && festivalGoalsDone)"
            :goal-fill="jar.fill"
            :goal-of="goalText().of"
            @pick="openBuild"
            @open="openUpgrade"
            @upgrade="act"
            @hover="hoverUpgrade"
            @confirm="confirmBuild"
            @close="closePanel"
            @goals="openGoals"
          />
          <p v-if="trade.reservedCoins" class="game-panel__text">
            {{ t('hud.pilot.reserved', { coins: String(trade.reservedCoins) }) }}
          </p>
        </section>
      </GamePanel>
      <GamePanel tag="aside" v-if="objectOpen" class="blender-pilot__panel" :aria-label="t('hud.pilot.selected')">
        <MelterPanel
          v-if="statueMelter && selected?.kind === 'extractor'"
          :melter="statueMelter"
          :sub="t('hud.pilot.statueBars')"
          :coins="farm.coins"
          :ready="ready"
          @upgrade="statueAct(upgradeWorkshop(session.game))"
          @close="closePanel"
        />
        <StatuePanel
          v-else-if="statue && (jarOpen || selected?.kind === 'extractor')"
          :statue="statue"
          :coins="farm.coins"
          :ready="ready"
          @pedestal="statueAct(buildPedestal(session.game))"
          @workshop="statueAct(upgradeWorkshop(session.game))"
          @part="(id) => statueAct(startPart(session.game, id))"
          @reveal="revealMasterpiece"
          @finish="showJarFinale"
          @close="closePanel"
        />
        <JarPanel v-else-if="jarOpen" :jar="jar" @share="changeShare" @finish="showJarFinale" @close="closePanel" />
        <BoardPanel
          v-else-if="selected?.kind === 'board'"
          :trade="trade"
          :hint-accept="hint === 'accept'"
          @accept="acceptOrder"
          @cancel="cancelOrder"
          @upgrade="upgradeBoardAction"
          @drop="dropOrder"
          @close="closePanel"
        />
        <FlowerPanel
          v-else-if="selected?.kind === 'flower'"
          :farm="farm"
          :water-duration="farm.waterDuration"
          :locked="goalLocks.bed"
          :ready="ready"
          :hint="hint"
          @water="act({ kind: 'water', bedId: farm.flowerId })"
          @upgrade="act({ kind: 'bed', bedId: farm.flowerId })"
          @close="closePanel"
        />
        <WellPanel
          v-else-if="selected?.kind === 'well'"
          :level="farm.wellLevel"
          :duration="farm.waterDuration"
          :all="farm.wellLevel >= 2"
          :coins="farm.coins"
          :price="farm.wellPrice"
          :ready="ready"
          :cap="wellCap.cap"
          :unlock="wellCap.unlock"
          @upgrade="act({ kind: 'well' })"
          @close="closePanel"
        />
        <MelterPanel
          v-else-if="selected?.kind === 'melter' && melter"
          :melter="melter"
          :coins="farm.coins"
          :ready="ready"
          @upgrade="statueAct(upgradeBlenderMelter(session))"
          @close="closePanel"
        />
        <WorkshopPanel
          v-else-if="selected?.kind === 'extractor' || selected?.kind === 'shop'"
          :kind="selected.kind"
          :farm="farm"
          :locked="goalLocks[selected.kind]"
          :ready="ready"
          @upgrade="act({ kind: selected.kind })"
          @manual="setShopMode"
          @close="closePanel"
        />
        <FestivalPanel
          v-else-if="selected?.kind === 'festival'"
          :stage="festivalStage"
          :step="festivalStepIndex"
          :got="festivalOrder"
          :stock="honeyStock"
          :busy="!festivalOrder && (!!session.game.orders.active || trade.phase !== 'idle')"
          :ready="ready"
          @start="beginFestival"
          @finale="openFinale"
          @close="closePanel"
        />
        <KeeperPanel v-else-if="selected?.kind === 'keeper'" :advice="advice" @show="showAdvice" @close="closePanel" />
        <HousePanel v-else-if="selected?.kind === 'house'" :journal="house" @close="closePanel" />
        <HivePanel
          v-else-if="selected?.kind === 'hive'"
          :farm="farm"
          :guest="hiveGuest(farm.hiveId)"
          :guest-level="glade.profile.value.collection[hiveGuest(farm.hiveId) ?? 'berry']"
          @glade="hiveSpecial(farm.hiveId)"
          :bed-built="bedBuilt"
          :locked="goalLocks.hive"
          :ready="ready"
          :hint="hint"
          @harvest="harvest()"
          @bee="act({ kind: 'bee', hiveId: farm.hiveId })"
          @upgrade="act({ kind: 'hive', hiveId: farm.hiveId })"
          @flower="openFlower(farm.hiveVariety)"
          @close="closePanel"
        />
        <p v-if="trade.reservedCoins" class="game-panel__text">
          {{ t('hud.pilot.reserved', { coins: String(trade.reservedCoins) }) }}
        </p>
      </GamePanel>
    </div>

    <JourneyModal
      v-if="questLog"
      :chapters="chapters"
      :journey="journey"
      :claimable="claimable"
      :claim-total="claimTotal"
      :goal="cardGuide && questCard.phase === 'active' ? cardGuide.text : ''"
      @claim="claimRewards"
      @go="guideAction"
      @close="questLog = false"
    />
    <CrankGame
      v-if="miniOpen === 'crank'"
      :level="Math.max(1, Math.min(3, session.game.extractor?.level ?? 1))"
      @finish="finishCrank"
      @close="miniOpen = null"
    />
    <WaxPourGame
      v-if="miniOpen === 'wax'"
      :reward="SCENARIO === 'statue' ? 'bars' : 'goods'"
      :income-per-min="farm.incomePerMin"
      @finish="finishWax"
      @close="miniOpen = null"
    />
    <SettingsModal
      v-if="settings"
      @reset="resetProgress"
      :story="t(`hud.pilot.stories.${SCENARIO}`)"
      @scenarios="((settings = false), (scenarioMenu = true))"
      @achievements="openAchievements"
      @close="settings = false"
    />
    <ScenarioMenu
      v-if="scenarioMenu && (!sceneStarted || !loadingShown)"
      :cover="!sceneStarted"
      :states="scenarioStates"
      :best="scenarioBest"
      :closable="sceneStarted"
      @play="playScenario"
      @achievements="openAchievements"
      @close="scenarioMenu = false"
    />
    <TutorialCoach v-if="coach && root" :root="root" :text="coach.text" :dim="coach.dim" @away="focusHint" />
    <ChapterBanner v-if="chapterBanner" :chapter="chapterBanner.chapter" :name="chapterBanner.name" />
    <KeeperLine v-if="keeperLine && !intro && !lineWaits" :text="keeperLine" @close="keeperLine = ''" />
    <KeeperDialog
      v-if="intro && ready && !scenarioMenu"
      :title="introOf(intro).title"
      :text="introOf(intro).text"
      :skippable="SCENARIO === 'apiary'"
      @start="closeIntro()"
      @skip="closeIntro(true)"
    />
    <AchievementToast
      v-if="achievementToasts[0] && !overlayOpen"
      :key="achievementToasts[0].id"
      :achievement="achievementToasts[0]"
    />
    <!-- поверх меню историй не показываем: монеты уже начислены, окно ждёт, пока откроют пасеку -->
    <AwayReport v-if="away && !scenarioMenu" v-bind="away" @close="away = null" />
    <BeeBook
      v-if="bookOpen || achievementsOpen"
      :fresh="bookFresh"
      :tab="achievementsOpen ? 'achievements' : undefined"
      :guests="bookGuests"
      :collection="bookCollection"
      :achievements="achievements"
      :progress="achievementProgress(achievements, session.game, bookCollection.honey, achievementFarm())"
      :apiary="{ beds: session.game.flowers.map((f) => f.variety), hives: session.game.hives.map((h) => h.variety) }"
      :campaign="!JAR"
      :glade="gladeAvailable ? glade : undefined"
      :special="bookSpecial ?? undefined"
      @summon="summonFromBook"
      @close="closeBook"
    />
    <JarFinale
      v-if="jarFinale"
      :time="formatPlayTime(jarFinale.timeMs)"
      :best="jarFinale.bestMs === undefined ? '' : formatPlayTime(jarFinale.bestMs)"
      :record="jarFinale.record"
      :statue="jar.statue"
      :all-done="storiesDone"
      @stories="leaveJar"
      @close="jarFinale = null"
    />
    <FestivalShow v-if="festivalShow" @end="festivalShowEnd" />
    <FestivalFinale
      v-if="finale"
      :stats="finaleStats"
      :first="finaleFirst"
      :all-done="storiesDone"
      @close="closeFinale"
      @stories="finaleToStories"
    />
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
