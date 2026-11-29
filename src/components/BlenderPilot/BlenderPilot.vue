<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createBlenderScene, type PilotOptions, type SceneKind } from '../../rendering/blender/scene'
import { FLIGHT_SECONDS, PHASE_LABELS } from '../../rendering/blender/flight'
import { HIVE_SITE, secondHive, type SceneSelection } from '../../rendering/blender/farm-layout'
import type { PilotStatus } from '../../rendering/blender/scene'
import { advanceBlenderProduction, buildBlenderHive, createBlenderProduction } from '../../services/blender-production'
import { bedCapacity, bedSlots, bedUpgradePrice, CONFIG, hiveBees, honeyCapacity, honeyPriceOf, nectarCapacity, processDuration } from '../../game/model/config'
import * as commands from '../../game/commands/commands'
import { drainEvents } from '../../game/commands/events'
import { ERROR_TEXT } from '../../view-models/errors'
import { hiveProblem, hiveStatus, hiveThroughput } from '../../view-models/hive-status'
import { blenderGuide } from '../../view-models/blender-guide'
import hiveIcon from '../../assets/blender/buildings/hive-pilot.png'

const lab = new URLSearchParams(location.search).has('lab')
const host = ref<HTMLElement>(), ready = ref(false), failure = ref('')
const playing = ref(!matchMedia('(prefers-reduced-motion: reduce)').matches)
const fps = ref<24 | 48>(48), count = ref<1 | 3>(1), route = ref(false)
const layered = ref(false), layerWarning = ref(''), showHive = ref(true), showFlower = ref(true)
const hasBoard = ref(false), showBoard = ref(true), hasWater = ref(false), showWater = ref(true)
const environment = ref<SceneKind>('farm'), mode = ref<'production' | 'flight'>(lab ? 'flight' : 'production')
const status = ref<PilotStatus>({ phase: 'outbound', seconds: 1.6 })
const phaseText = computed(() => PHASE_LABELS[status.value.phase])
const session = createBlenderProduction(), revision = ref(0), notice = ref('')
const selected = ref<SceneSelection | null>({ kind: 'hive', id: session.game.hives[0]!.id })
const building = ref(false), siteChosen = ref(false), guideHidden = ref(false), markerPosition = ref({ x: 0, y: 0 })
const guide = computed(() => { revision.value; return blenderGuide(session.game) })
const extraHive = computed(() => { revision.value; return secondHive(session.game) })
const farm = computed(() => {
  revision.value
  const game = session.game, selection = selected.value
  const hive = selection?.kind === 'hive' ? game.hives.find(h => h.id === selection.id) ?? game.hives[0]! : game.hives[0]!
  const flower = game.flowers[0]!, flow = hiveThroughput(game, hive), upgrade = commands.upgradePrice(hive)
  const crew = game.bees.filter(b => b.hiveId === hive.id).length
  const problem = hiveProblem(game, hive)
  const bedLimited = crew > 0 && hive.honey < honeyCapacity(CONFIG, hive) && (flow.limit === 'beds' || problem === 'fewBeds')
  return {
    coins: game.coins, totalHoney: game.hives.reduce((n, h) => n + h.honey, 0), hiveId: hive.id, hiveNumber: game.hives.indexOf(hive) + 1,
    honey: hive.honey, honeyMax: honeyCapacity(CONFIG, hive), honeyValue: hive.honey * honeyPriceOf(CONFIG, hive.variety),
    nectar: hive.nectar, nectarMax: nectarCapacity(CONFIG, hive), reserved: hive.reservedNectar,
    crew, bedLimited, crewMax: hiveBees(CONFIG, hive), level: hive.level,
    nextCrewMax: upgrade === null ? null : hiveBees(CONFIG, { level: hive.level + 1 }),
    processing: hive.processingProgress === null ? null : Math.min(1, hive.processingProgress / processDuration(CONFIG, false, hive)),
    flowerNectar: flower.nectar, flowerMax: bedCapacity(CONFIG, flower), flowerSlots: bedSlots(CONFIG, flower), occupied: flower.reservedSlots, water: flower.water,
    beePrice: commands.beePrice(game), hivePrice: commands.hivePrice(game), hiveUpgrade: upgrade, bedUpgrade: bedUpgradePrice(CONFIG, flower),
    varietyName: CONFIG.varieties[flower.variety].name, honeyName: CONFIG.varieties[hive.variety].honey,
    rate: flow.honeyPerMin, advice: bedLimited ? 'Цветник ограничивает сбор. Улучшите уход за цветником: он даст больше нектара и мест для пчёл.' : problem === 'honeyFull' ? 'Склад заполнен. Продайте готовый мёд.' : problem === 'nectarFull' ? 'Улей не успевает перерабатывать нектар. Надставка ускорит производство.' : hiveStatus(game, hive) ?? (flow.limit === 'bees' ? 'Ещё одна пчела увеличит сбор нектара.' : flow.limit === 'beds' ? 'Цветник ограничивает сбор. Улучшите уход за цветником.' : 'Надставка ускорит переработку нектара.'),
  }
})
let scene: Awaited<ReturnType<typeof createBlenderScene>> | undefined, disposed = false
let clock = 0, previous: number | null = null, noticeTimer: ReturnType<typeof setTimeout> | undefined, sceneRequest = 0
const options = (): PilotOptions => ({ playing: playing.value, fps: fps.value, count: count.value, route: route.value, showHive: mode.value === 'production' || showHive.value, showFlower: mode.value === 'production' || showFlower.value, showBoard: mode.value === 'flight' && showBoard.value, showWater: mode.value === 'production' || showWater.value })
function syncProduction() { scene?.setProduction(mode.value === 'production' ? session.game : null, (session.elapsedMs - session.game.lastUpdatedAt) / 1000, revision.value) }
function syncInteraction() { scene?.setInteraction({ selection: mode.value === 'production' ? selected.value : null, building: building.value && mode.value === 'production', siteChosen: siteChosen.value }) }
watch([playing, fps, count, route, mode, showHive, showFlower, showBoard, showWater], () => { previous = null; scene?.setOptions(options()); syncProduction(); syncInteraction() })
watch([selected, building, siteChosen], syncInteraction)
watch(environment, () => { void mountScene() })
function seek(event: Event) { playing.value = false; scene?.seek(Number((event.target as HTMLInputElement).value)) }
function say(text: string) { notice.value = text; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { notice.value = '' }, 4000) }
function select(value: SceneSelection) {
  selected.value = value
  if (value.kind === 'site') siteChosen.value = true
  else { building.value = false; siteChosen.value = false }
}
function openBuild() {
  building.value = true; siteChosen.value = false; selected.value = null
  const point = scene?.siteScreenPoint(); if (point) markerPosition.value = point
  scene?.focusSite()
}
function cancelBuild() { building.value = false; siteChosen.value = false; selected.value = { kind: 'hive', id: session.game.hives[0]!.id } }
function guideAction() {
  if (!extraHive.value) openBuild()
  else { select({ kind: 'hive', id: extraHive.value.id }); scene?.focusSite() }
}
function build() {
  if (!siteChosen.value) return
  const result = buildBlenderHive(session)
  revision.value++
  if (result.ok) {
    const hive = secondHive(session.game)!
    select({ kind: 'hive', id: hive.id }); say('Улей готов! Поселите в нём первую пчелу.')
  } else say(ERROR_TEXT[result.error])
  syncProduction(); syncInteraction()
}
function act(kind: 'bee' | 'hive' | 'bed' | 'water' | 'harvest') {
  const game = session.game, hive = game.hives.find(h => h.id === farm.value.hiveId)!, flower = game.flowers[0]!
  if (kind === 'harvest') {
    const coins = commands.harvestHive(game, hive.id)
    say(coins ? `Мёд продан · +${coins} монет` : 'Готового мёда пока нет')
  } else {
    const result = kind === 'bee' ? commands.purchaseBee(game, hive.id) : kind === 'hive' ? commands.upgradeHive(game, hive.id) : kind === 'bed' ? commands.upgradeBed(game, flower.id) : commands.waterFlower(game, flower.id)
    say(result.ok ? ({ bee: 'Пчела поселилась в выбранном улье', hive: 'Улей улучшен: больше места и быстрее переработка', bed: 'Уход улучшен: больше нектара и мест для сбора', water: 'Цветник полит' })[kind] : ERROR_TEXT[result.error])
  }
  drainEvents(game); revision.value++; syncProduction()
}
function step(now: number) {
  if (disposed) return
  if (previous !== null && mode.value === 'production' && playing.value && !document.hidden) {
    if (advanceBlenderProduction(session, now - previous)) revision.value++
  }
  previous = now; syncProduction()
  if (building.value) {
    const point = scene?.siteScreenPoint()
    if (point && (Math.abs(point.x - markerPosition.value.x) > .1 || Math.abs(point.y - markerPosition.value.y) > .1)) markerPosition.value = point
  }
  clock = requestAnimationFrame(step)
}
const visibility = () => { previous = null }
async function mountScene() {
  const request = ++sceneRequest
  ready.value = false; failure.value = ''; scene?.destroy(); scene = undefined
  try {
    const next = await createBlenderScene(host.value!, options(), value => { if (request === sceneRequest) status.value = value }, select, environment.value)
    if (disposed || request !== sceneRequest) { next.destroy(); return }
    scene = next; layered.value = next.isLayered; hasBoard.value = next.hasBoard; hasWater.value = next.hasWater; layerWarning.value = next.layerWarning
    scene.setOptions(options()); syncProduction(); syncInteraction(); ready.value = true
  } catch (error) { if (!disposed && request === sceneRequest) failure.value = error instanceof Error ? error.message : String(error) }
}
onMounted(() => { void mountScene(); document.addEventListener('visibilitychange', visibility); clock = requestAnimationFrame(step) })
onBeforeUnmount(() => { disposed = true; cancelAnimationFrame(clock); clearTimeout(noticeTimer); document.removeEventListener('visibilitychange', visibility); scene?.destroy() })
</script>

<template>
  <div class="blender-pilot" :class="{ 'blender-pilot--lab': lab }">
    <header class="blender-pilot__header">
      <h1><span class="blender-pilot__brand">✿</span> Пасека</h1>
      <div class="blender-pilot__resources"><span :aria-label="`Монеты: ${farm.coins}`"><i class="blender-pilot__coin" aria-hidden="true"></i><b>{{ farm.coins }}</b></span><span :aria-label="`Мёд: ${farm.totalHoney}`"><i class="blender-pilot__honey" aria-hidden="true"></i><b>{{ farm.totalHoney }}</b></span></div>
      <div class="blender-pilot__header-actions"><button v-if="!lab" :aria-label="playing ? 'Пауза' : 'Продолжить'" @click="playing = !playing">{{ playing ? 'Ⅱ' : '▶' }}</button><button v-if="guideHidden && !lab" @click="guideHidden = false">Цель</button><a v-if="lab" href="/blender.html">К пасеке</a><a v-else href="/blender.html?lab=1" target="_blank" aria-label="Открыть лабораторию в новой вкладке">⚙</a></div>
    </header>
    <main class="blender-pilot__body">
      <div class="blender-pilot__view">
        <div ref="host" class="blender-pilot__canvas"></div>
        <div v-if="!ready" class="blender-pilot__loading" :role="failure ? 'alert' : 'status'">{{ failure || 'Открываем пасеку…' }}</div>
        <section v-if="!lab && !guideHidden" class="blender-pilot__quest" :class="{ 'blender-pilot__quest--done': guide.complete }" aria-label="Текущая цель">
          <button class="blender-pilot__quest-close" aria-label="Скрыть подсказку" @click="guideHidden = true">×</button>
          <span class="blender-pilot__eyebrow">{{ guide.complete ? 'Цель выполнена' : 'Развиваем пасеку' }}</span><h2>{{ guide.title }}</h2><p>{{ guide.text }}</p>
          <progress :value="guide.progress" :max="guide.target" aria-label="Прогресс цели"></progress><button v-if="!guide.complete" :disabled="!ready" @click="guideAction">{{ guide.action }} <span>→</span></button><span v-else class="blender-pilot__quest-success">✓ {{ guide.progress }}/{{ guide.target }}</span>
        </section>
        <button v-if="building && !extraHive && ready" class="blender-pilot__site" :class="{ 'blender-pilot__site--chosen': siteChosen }" :style="{ left: `${markerPosition.x}px`, top: `${markerPosition.y}px` }" aria-label="Место для второго улья" @click="select({ kind: 'site', slotId: HIVE_SITE.slotId })"><b>{{ siteChosen ? '✓' : '+' }}</b><span>Новый улей</span></button>
        <div class="blender-pilot__camera" v-if="ready"><button @click="scene?.resetCamera()">Вся пасека</button><button @click="scene?.startCamera()">К дому</button><button @click="scene?.zoomIn()">Приблизить</button><span>Колесо — масштаб · потяни карту для перемещения</span></div>
      </div>
      <aside class="blender-pilot__panel" aria-label="Управление пасекой">
        <template v-if="lab">
          <h2 class="blender-pilot__panel-title">Лаборатория</h2>
          <label class="blender-pilot__field blender-pilot__environment">Окружение<select v-model="environment" :disabled="!ready && !failure" aria-label="Окружение"><option value="farm">Хозяйство · глава 1</option><option value="valley">Долина</option><option value="garden">Проверочная поляна</option></select></label>
          <nav class="blender-pilot__modes" aria-label="Режим сцены"><button :aria-pressed="mode === 'production'" @click="mode = 'production'">Производство</button><button :aria-pressed="mode === 'flight'" @click="mode = 'flight'">Тест полёта</button></nav>
        </template>
        <div v-if="!lab" class="blender-pilot__panel-toolbar"><b>Хозяйство</b><button :disabled="!ready || !!extraHive" @click="openBuild">{{ extraHive ? '2/2 улья' : '+ Строить' }}</button></div>
        <p v-if="notice" class="blender-pilot__notice" role="status">{{ notice }}</p>
        <template v-if="mode === 'production'">
          <section v-if="building" class="blender-pilot__section">
            <span class="blender-pilot__eyebrow">Строительство</span><div class="blender-pilot__object-head"><img :src="hiveIcon" alt=""><div><h2>Новый улей</h2><p>Ещё одна пчелиная семья</p></div></div>
            <div class="blender-pilot__stat-cards"><div><span>Вместимость</span><b>{{ hiveBees(CONFIG, { level: 1 }) }} пчёл</b></div><div><span>Стоимость</span><b>{{ farm.hivePrice }} монет</b></div></div>
            <p>{{ siteChosen ? 'Место выбрано. Улей появится здесь после строительства.' : 'Нажмите на подсвеченное место на карте. Постройки появляются только после покупки.' }}</p><p>Новый улей будет пустым. Пчёл можно поселить через его карточку.</p>
            <button class="blender-pilot__primary" :disabled="!ready || !siteChosen || farm.coins < farm.hivePrice" @click="build">Построить улей · {{ farm.hivePrice }}</button>
            <p v-if="farm.coins < farm.hivePrice" class="blender-pilot__warning">Не хватает {{ farm.hivePrice - farm.coins }} монет</p>
            <button @click="cancelBuild">Отмена</button>
          </section>
          <template v-else>
            <section class="blender-pilot__section blender-pilot__object">
              <div class="blender-pilot__object-head"><img v-if="selected?.kind !== 'flower'" :src="hiveIcon" alt=""><div><span class="blender-pilot__eyebrow">{{ selected?.kind === 'flower' ? 'Цветочный сад' : 'Пчелиная семья' }}</span><h2>{{ selected?.kind === 'flower' ? farm.varietyName : `Улей ${farm.hiveNumber}` }}</h2><p v-if="selected?.kind !== 'flower'">{{ farm.honeyName }} · уровень {{ farm.level }}</p></div></div>
              <template v-if="selected?.kind !== 'flower'">
                <div class="blender-pilot__stat-cards"><div><span>Пчёлы</span><b>{{ farm.crew }} <small>/ {{ farm.crewMax }}</small></b></div><div><span>Готовый мёд</span><b>{{ farm.honey }} <small>/ {{ farm.honeyMax }}</small></b></div></div>
                <div class="blender-pilot__meter"><span>Нектар <b>{{ farm.nectar }}/{{ farm.nectarMax }}</b></span><progress :value="farm.nectar" :max="farm.nectarMax"></progress><small v-if="farm.reserved">Ещё {{ farm.reserved }} в пути</small></div>
                <label class="blender-pilot__field blender-pilot__processing">{{ farm.processing === null ? 'Ждём нектар для новой партии' : 'Переработка нектара' }}<progress :value="farm.processing ?? 0" max="1"></progress></label>
                <button class="blender-pilot__primary" :disabled="!ready || farm.honey === 0" @click="act('harvest')">Продать мёд <span>+{{ farm.honeyValue }}</span></button>
                <p class="blender-pilot__advice">{{ farm.advice }}</p><button v-if="farm.bedLimited" class="blender-pilot__text-action" @click="select({ kind: 'flower', id: session.game.flowers[0]!.id })">Открыть цветник →</button>
                <h3>Заселение и улучшения</h3>
                <button class="blender-pilot__purchase" :disabled="!ready || farm.coins < farm.beePrice || farm.crew >= farm.crewMax" @click="act('bee')"><span>Поселить пчелу<small>{{ farm.crew >= farm.crewMax ? 'Все места заняты' : 'Начнёт собирать нектар для этого улья' }}</small></span><b>{{ farm.beePrice }}</b></button>
                <button class="blender-pilot__purchase" :disabled="!ready || farm.hiveUpgrade === null || farm.coins < farm.hiveUpgrade" @click="act('hive')"><span>Надставка<small>{{ farm.nextCrewMax ? `Вместимость до ${farm.nextCrewMax} пчёл, быстрее переработка` : 'Улей полностью улучшен' }}</small></span><b>{{ farm.hiveUpgrade ?? '✓' }}</b></button>
              </template>
              <template v-else>
                <div class="blender-pilot__stat-cards"><div><span>Нектар</span><b>{{ farm.flowerNectar.toFixed(1) }} <small>/ {{ farm.flowerMax }}</small></b></div><div><span>Места сбора</span><b>{{ farm.occupied }} <small>/ {{ farm.flowerSlots }}</small></b></div></div>
                <p>Цветник снабжает нектаром ульи того же сорта. Улучшение ухода увеличивает запас нектара и число мест для сбора.</p>
                <button class="blender-pilot__primary" :disabled="!ready || farm.water > 0" @click="act('water')">{{ farm.water > 0 ? `Полито · ещё ${Math.ceil(farm.water)} с` : 'Полить цветник' }}</button>
                <button class="blender-pilot__purchase" :disabled="!ready || farm.bedUpgrade === null || farm.coins < farm.bedUpgrade" @click="act('bed')"><span>Улучшить уход<small>Больше нектара и мест для пчёл</small></span><b>{{ farm.bedUpgrade ?? '✓' }}</b></button>
              </template>
            </section>

          </template>
          <div v-if="!lab" class="blender-pilot__roster" aria-label="Выбрать постройку"><button v-for="hive in session.game.hives" :key="hive.id" :aria-pressed="selected?.kind === 'hive' && selected.id === hive.id" @click="select({ kind: 'hive', id: hive.id })">Улей {{ session.game.hives.indexOf(hive) + 1 }}</button><button :aria-pressed="selected?.kind === 'flower'" @click="select({ kind: 'flower', id: session.game.flowers[0]!.id })">{{ farm.varietyName }}</button></div>
        </template>
        <template v-else>
          <section class="blender-pilot__section"><span class="blender-pilot__eyebrow">Рейс за нектаром</span><h2>{{ phaseText }}</h2><p>Улей → цветник → улей</p><div class="blender-pilot__actions"><button @click="playing = !playing">{{ playing ? 'Пауза' : 'Продолжить' }}</button><button @click="scene?.seek(0); playing = true">Сначала</button></div><label class="blender-pilot__field"><span>Момент рейса <b>{{ status.seconds.toFixed(1) }} / {{ FLIGHT_SECONDS }} с</b></span><input aria-label="Момент рейса" type="range" min="0" :max="FLIGHT_SECONDS" step="0.01" :value="status.seconds" :disabled="!ready" @input="seek"></label></section>
          <section class="blender-pilot__section"><h2>Пчёлы</h2><label class="blender-pilot__field">Взмахи крыльев<select v-model.number="fps"><option :value="24">A · 3 взмаха/с</option><option :value="48">B · 6 взмахов/с</option></select></label><label class="blender-pilot__field">В полёте<select v-model.number="count"><option :value="1">Одна пчела</option><option :value="3">Три пчелы</option></select></label><label class="blender-pilot__check"><input v-model="route" type="checkbox"> Показать траекторию</label><template v-if="layered"><h2>Слои сцены</h2><label class="blender-pilot__check"><input v-model="showHive" type="checkbox"> Показать улей</label><label class="blender-pilot__check"><input v-model="showFlower" type="checkbox"> Показать цветник</label><label v-if="hasBoard" class="blender-pilot__check"><input v-model="showBoard" type="checkbox"> Показать доску</label><label v-if="hasWater" class="blender-pilot__check"><input v-model="showWater" type="checkbox"> Показать воду</label></template></section>
        </template>
        <p v-if="layerWarning" class="blender-pilot__note" role="alert">{{ layerWarning }}</p><p class="blender-pilot__note blender-pilot__session">Пробная пасека · прогресс до обновления страницы</p>
      </aside>
    </main>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
