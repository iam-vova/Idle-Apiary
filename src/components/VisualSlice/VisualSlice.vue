<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { createSliceScene } from '../../rendering/slice/scene'
import { createSliceSession } from '../../services/slice-session'
import { freeSlots } from '../../game/world/slots'
import { drainEvents } from '../../game/commands/events'
import * as farm from '../../game/slice/homestead'
import * as commands from '../../game/commands/commands'
import { CONFIG, honeyCapacity, hiveBees, bedCapacity, bedUpgradePrice } from '../../game/model/config'
import type { BuildingType } from '../../game/model/state'
import { ERROR_TEXT } from '../../view-models/errors'
import { sliceOrderInfo, formatDuration } from '../../view-models/slice-orders'
import { hiveStatus, hiveThroughput, LIMIT_ADVICE } from '../../view-models/hive-status'
import hiveImage from '../../assets/slice/hive.png'
import flowerImage from '../../assets/slice/flowers.png'
import shopImage from '../../assets/slice/shop.png'
import boardImage from '../../assets/slice/board.png'

const host = ref<HTMLElement>(), selectedId = ref<number | null>(null), placing = ref<BuildingType | null>(null)
const effects = ref(true), zoom = ref(100), ready = ref(false), failure = ref(''), notice = ref(''), revision = ref(0), developed = ref(false)
let session = farm.createHomestead(createSliceSession(Date.now())), scene: Awaited<ReturnType<typeof createSliceScene>> | undefined, disposed = false
let clockFrame: number | undefined, noticeTimer: ReturnType<typeof setTimeout> | undefined
const refresh = () => revision.value++
const say = (text: string) => { notice.value = text; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { notice.value = '' }, 4200) }
const homestead = computed(() => { revision.value; return { ...session } })
const summary = computed(() => { revision.value; return { coins: session.game.coins, available: farm.availableCoins(session), honey: session.game.hives.reduce((n, h) => n + h.honey, 0), bees: session.game.bees.length } })
const selected = computed(() => {
  revision.value
  const state = session.game, hive = state.hives.find(h => h.id === selectedId.value), flower = state.flowers.find(f => f.id === selectedId.value)
  if (hive) return { type: 'hive' as const, object: hive, title: 'Лавандовый улей', note: hiveStatus(state, hive) ?? `${LIMIT_ADVICE[hiveThroughput(state, hive).limit]}. ≈ ${hiveThroughput(state, hive).honeyPerMin.toFixed(1)} мёда/мин`, count: `${state.bees.filter(b => b.hiveId === hive.id).length} / ${hiveBees(CONFIG, hive)} пчёл · уровень ${hive.level}`, detail: `${hive.honey} / ${honeyCapacity(CONFIG, hive)} мёда · резерв ${farm.reservedInHive(session, hive.id)}`, upgrade: commands.upgradePrice(hive) }
  if (flower) return { type: 'flower' as const, object: flower, title: 'Цветник лаванды', note: flower.water > 0 ? `Полито · ещё ${Math.ceil(flower.water)} с` : 'Полив ускоряет сбор и восстановление нектара на минуту.', count: `${Math.floor(flower.nectar)} / ${bedCapacity(CONFIG, flower)} нектара`, detail: `Уход: уровень ${flower.level}`, upgrade: bedUpgradePrice(CONFIG, flower) }
  if (state.shop?.id === selectedId.value) return { type: 'shop' as const, object: state.shop, title: 'Медовая лавка', note: 'Мёд для заказа откладывается первым. Только излишки продаются автоматически.', count: 'Автосбор включён', detail: 'Точка выдачи новых заказов', upgrade: null }
  return null
})
const keeperSelected = computed(() => selectedId.value === -2)
const boardSelected = computed(() => selectedId.value === -1)
const active = computed(() => { revision.value; return session.game.orders.active })
const activeInfo = computed(() => { revision.value; return session.game.orders.active ? sliceOrderInfo(session.game, session.game.orders.active) : null })
const lastReceipt = computed(() => { revision.value; return session.receipts[0] ?? null })
const offers = computed(() => { revision.value; return session.game.orders.offers.map(order => ({ ...order, info: sliceOrderInfo(session.game, order) })) })
const phase = computed(() => { revision.value; return farm.phaseText[session.phase] })
const reserved = computed(() => { revision.value; return session.game.hives.reduce((n, h) => n + farm.reservedInHive(session, h.id), 0) })
const allTasks = computed(() => { revision.value; return [...(session.current ? [session.current] : []), ...session.queue] })
const items = computed(() => { revision.value; const state = session.game; return [
  { type: 'hive' as const, title: 'Улей', description: 'Дом для новой пчелиной семьи', price: commands.buildingPrice(state, 'hive'), image: hiveImage },
  { type: 'flower' as const, title: 'Лаванда', description: 'Нектар для лавандового мёда', price: commands.buildingPrice(state, 'flower', CONFIG, 'lavender'), image: flowerImage },
  ...(!state.shop ? [{ type: 'shop' as const, title: 'Медовая лавка', description: 'Автосбор, продажа излишков и выдача', price: commands.buildingPrice(state, 'shop'), image: shopImage }] : []),
].map(item => ({ ...item, full: freeSlots(state, item.type).every(s => farm.pendingSlot(session, s.id)), pending: allTasks.value.some(t => t.building === item.type) })) })
const beePrice = computed(() => { revision.value; return commands.beePrice(session.game) })
const objective = computed(() => { revision.value; return !session.board ? farm.boardPending(session) ? 'Пасечник устанавливает доску у мостика' : 'Поставьте доску у мостика и возьмите первый заказ' : !active.value && session.phase === 'idle' ? 'На доске есть заказы · выберите покупателя' : phase.value })
function act(result: commands.CommandResult, success: string) { say(result.ok ? success : ERROR_TEXT[result.error]); refresh(); return result.ok }
function build(slot: string) {
  if (!placing.value) return
  if (farm.requestBuild(session, placing.value, slot)) { placing.value = null; say('Строительство добавлено в очередь. Монеты зарезервированы.'); refresh() }
  else say('Это место уже занято или не хватает свободных монет')
}
function buy(type: BuildingType) { placing.value = placing.value === type ? null : type; selectedId.value = null }
function queueAction(kind: 'harvest' | 'water') { if (selected.value) { say(farm.orderTask(session, kind, selected.value.object.id) ? 'Поручение добавлено пасечнику' : 'Уже в очереди или действие пока не нужно'); refresh() } }
function buyBee() { if (selected.value?.type === 'hive' && summary.value.available >= beePrice.value) act(commands.purchaseBee(session.game, selected.value.object.id), 'Пчела поселилась в улье') }
function upgrade() {
  const s = selected.value
  if (!s || s.upgrade === null || summary.value.available < s.upgrade) return
  act(s.type === 'hive' ? commands.upgradeHive(session.game, s.object.id) : commands.upgradeBed(session.game, s.object.id), 'Хозяйство улучшено')
}
function openKeeper() { selectedId.value = -2; placing.value = null; scene?.focus(-2); refresh() }
function openBoard() { if (!session.board) return; selectedId.value = -1; placing.value = null; farm.inspectBoard(session); scene?.focus(-1); refresh() }
function placeBoard() { say(farm.buildBoard(session) ? 'Доска добавлена в очередь строительства' : 'Доска уже строится или не хватает монет'); refresh() }
function accept(id: number) { say(farm.takeOrder(session, id) ? 'Заказ принят. Пасечник соберёт нужный мёд и подготовит выдачу.' : 'Сначала завершите текущую выдачу'); refresh() }
function scenario(full: boolean) { session = farm.createHomestead(createSliceSession(Date.now(), full)); if (full) session.board = true; developed.value = full; notice.value = ''; clearTimeout(noticeTimer); placing.value = null; selectedId.value = null; scene?.overview(); refresh() }
const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { placing.value = null; selectedId.value = null } }
onMounted(async () => {
  try {
    const created = await createSliceScene(host.value!, { select: (id) => { if (id === -1) openBoard(); else if (id === -2) openKeeper(); else { selectedId.value = id; placing.value = null; refresh(); scene?.focus(id) } }, build, zoom: value => { if (zoom.value !== value) zoom.value = value } })
    if (disposed) { created.destroy(); return }
    scene = created; ready.value = true
    let lastSync = 0, notifiedReceipt: number | undefined
    const frame = () => {
      if (disposed) return
      const now = Date.now(); farm.advanceHomestead(session, now); drainEvents(session.game)
      const receipt = session.receipts[0]
      if (receipt && receipt.id !== notifiedReceipt) { notifiedReceipt = receipt.id; say(`Заказ передан · +${receipt.reward} монет`) }
      if (!receipt) notifiedReceipt = undefined
      created.render(session.game, now, { selected: selectedId.value, placing: placing.value, effects: effects.value, homestead: session })
      if (now - lastSync > 100) { refresh(); lastSync = now }
      clockFrame = requestAnimationFrame(frame)
    }
    frame(); window.addEventListener('keydown', onKey)
  } catch (error) { failure.value = error instanceof Error ? error.message : 'Не удалось загрузить сцену' }
})
onBeforeUnmount(() => { disposed = true; if (clockFrame) cancelAnimationFrame(clockFrame); clearTimeout(noticeTimer); window.removeEventListener('keydown', onKey); scene?.destroy() })
</script>

<template>
  <div class="visual-slice">
    <header class="visual-slice__header">
      <div class="visual-slice__brand"><span class="visual-slice__mark">✿</span><div><strong>Пасека</strong><small>Первая долина</small></div></div>
      <div class="visual-slice__resources" aria-label="Ресурсы"><div><span class="visual-slice__coin">●</span><b>{{ summary.coins.toLocaleString('ru') }}</b><small>монет</small></div><div><span>⬡</span><b>{{ summary.honey }}</b><small>в ульях</small></div><div><span>❧</span><b>{{ summary.bees }}</b><small>пчёл</small></div></div>
      <div class="visual-slice__session"><span>Игровой срез</span><small>Без сохранения прогресса</small></div>
      <a class="visual-slice__back" href="/">К прототипу ↗</a>
    </header>
    <main class="visual-slice__layout">
      <section class="visual-slice__map" aria-label="Карта пасеки">
        <div ref="host" class="visual-slice__canvas" />
        <nav class="visual-slice__scenarios" aria-label="Сценарий пасеки"><button :class="{ 'is-active': !developed }" @click="scenario(false)">Начало</button><button :class="{ 'is-active': developed }" @click="scenario(true)">Развитое хозяйство</button></nav>
        <div class="visual-slice__objective"><small>БЛИЖАЙШАЯ ЦЕЛЬ</small><span>{{ objective }}</span></div>
        <div v-if="!ready" class="visual-slice__loading" role="status"><strong>{{ failure ? 'Сцена не загрузилась' : 'Открываем долину…' }}</strong><span>{{ failure || 'Готовим сад, цветы и пчёл' }}</span><a v-if="failure" href="/visual.html">Повторить загрузку</a></div>
        <div v-if="placing" class="visual-slice__build" role="status"><span>Выберите место для постройки</span><button @click="placing = null">Отмена ×</button></div>
        <p v-if="notice" class="visual-slice__notice" role="status">{{ notice }}</p>
        <div class="visual-slice__camera"><button aria-label="Отдалить" @click="scene?.zoom(.8)">−</button><span>{{ zoom }}%</span><button aria-label="Приблизить" @click="scene?.zoom(1.25)">+</button><button @click="scene?.overview()">Обзор</button></div>
        <button class="visual-slice__keeper-shortcut" @click="openKeeper">Очередь пасечника</button>
        <label class="visual-slice__effects"><input v-model="effects" type="checkbox"> Живая долина</label>
        <p class="visual-slice__gesture">Перетаскивание · колесо — масштаб · очередь по клику на пасечника</p>
      </section>
      <aside class="visual-slice__panel">
        <section v-if="keeperSelected" class="visual-slice__selection" aria-label="Очередь пасечника">
          <button class="visual-slice__close" aria-label="Закрыть выбор" @click="selectedId = null">×</button>
          <h2>Пасечник</h2><p>{{ farm.keeperStatus(session) }}</p>
          <progress v-if="homestead.current && !homestead.keeper.path.length" :value="homestead.working" :max="homestead.current.work"/>
          <p v-if="!homestead.queue.length">Следующих поручений нет. Выберите улей, цветник или покупку.</p>
          <ol v-else class="visual-slice__queue"><li v-for="(task, index) in homestead.queue" :key="index"><span>{{ task.label }}<small v-if="task.orderId !== undefined">Для активного заказа</small><small v-if="task.cost">Резерв: ● {{ task.cost }}</small></span><button v-if="index > 0" :aria-label="`Следующим: ${task.label}`" title="Выполнить следующим" @click="farm.prioritizeTask(session, index); refresh()">↑</button><button v-if="farm.canCancelTask(task)" :aria-label="`Убрать: ${task.label}`" title="Убрать поручение" @click="farm.cancelQueued(session, index); refresh()">×</button></li></ol>
          <small>Текущая работа завершается. Стрелка ↑ меняет следующее поручение.</small>
        </section>
        <section v-if="selected" class="visual-slice__selection" aria-label="Выбранный объект"><button class="visual-slice__close" aria-label="Закрыть выбор" @click="selectedId = null">×</button><h2>{{ selected.title }}</h2><div class="visual-slice__facts"><span>{{ selected.count }}</span><span>{{ selected.detail }}</span></div><p>{{ selected.note }}</p><template v-if="selected.type === 'hive'"><button class="visual-slice__action" :disabled="allTasks.some(t => t.kind === 'harvest' && t.id === selected!.object.id)" @click="queueAction('harvest')">Поручить сбор мёда</button><button class="visual-slice__secondary" :disabled="summary.available < beePrice" @click="buyBee">Купить пчелу <b>● {{ beePrice }}</b></button></template><button v-if="selected.type === 'flower'" class="visual-slice__action" :disabled="('water' in selected.object && selected.object.water > 0) || allTasks.some(t => t.kind === 'water' && t.id === selected!.object.id)" @click="queueAction('water')">Поручить полив</button><button v-if="selected.upgrade !== null" class="visual-slice__secondary" :disabled="summary.available < selected.upgrade" @click="upgrade">{{ selected.type === 'hive' ? 'Надставка' : 'Улучшить уход' }} <b>● {{ selected.upgrade }}</b></button></section>
        <div class="visual-slice__scroll">
          <section class="visual-slice__orders" aria-label="Заказы"><div class="visual-slice__section-title"><h2>Доска объявлений</h2><span v-if="homestead.board && homestead.unread">НОВОЕ !</span></div><p v-if="!homestead.board">Поставьте доску у мостика. Покупатели придут по дороге.</p><button v-else-if="!boardSelected && !active && homestead.phase === 'idle'" class="visual-slice__secondary" @click="openBoard">Посмотреть заказы →</button><template v-if="active"><h3>{{ active.customer }}</h3><p>Собрано {{ active.got.lavender || 0 }} / {{ active.wants.lavender }} · резерв в ульях {{ reserved }}</p><p v-if="homestead.phase === 'gathering' && activeInfo">{{ activeInfo.missing ? `Нужно произвести ещё ${activeInfo.missing} · ≈ ${activeInfo.rate.toFixed(1)} мёда/мин` : 'Мёд готов. Пасечник заберёт его для упаковки.' }}</p><progress :value="active.got.lavender || 0" :max="active.wants.lavender"/><p class="visual-slice__phase">{{ phase }} · оплата ● {{ active.reward }}</p><ol class="visual-slice__steps" aria-label="Этапы заказа"><li :class="{ 'is-current': homestead.phase === 'gathering', 'is-done': homestead.phase !== 'gathering' }">Мёд</li><li :class="{ 'is-current': homestead.phase === 'packing', 'is-done': ['arriving','waiting','handover'].includes(homestead.phase) }">Упаковка</li><li :class="{ 'is-current': ['arriving','waiting'].includes(homestead.phase), 'is-done': homestead.phase === 'handover' }">Покупатель</li><li :class="{ 'is-current': homestead.phase === 'handover' }">Передача</li></ol><button v-if="homestead.phase === 'gathering'" class="visual-slice__text-button" @click="farm.declineOrder(session); refresh()">Отказаться от заказа</button></template><template v-else-if="boardSelected && homestead.board"><button v-for="offer in offers" :key="offer.id" class="visual-slice__offer" @click="accept(offer.id)"><b>{{ offer.customer }}</b><span>{{ offer.wants.lavender }} лавандового мёда <strong>● {{ offer.reward }}</strong></span><small>{{ offer.info.stock >= offer.info.amount ? 'Мёд уже в наличии' : `В ульях ${offer.info.stock} · произвести ${offer.info.missing}` }}</small><small>На {{ offer.info.premium }} монет выгоднее продажи · взять →</small></button></template><div v-if="lastReceipt" class="visual-slice__receipt" role="status"><b>Заказ передан · +{{ lastReceipt.reward }} монет</b><small>{{ lastReceipt.customer }} · {{ lastReceipt.amount }} мёда · {{ formatDuration(lastReceipt.seconds) }}</small><button v-if="!active" class="visual-slice__text-button" @click="openBoard">Выбрать следующий →</button></div><p v-if="homestead.departing.length" class="visual-slice__departure">Покупатель уходит. Можно брать следующий заказ.</p></section>
          <section class="visual-slice__shop"><div class="visual-slice__section-title"><h2>Магазин</h2><span>● {{ summary.available }} свободно</span></div><button v-if="!homestead.board" class="visual-slice__item" :disabled="farm.boardPending(session) || summary.available < farm.SLICE_RULES.boardPrice" @click="placeBoard"><span class="visual-slice__thumb"><img :src="boardImage" alt=""></span><span class="visual-slice__item-copy"><b>Доска объявлений</b><small>{{ farm.boardPending(session) ? 'Пасечник установит у мостика' : 'Открывает заказы и покупателей' }}</small><strong>● {{ farm.SLICE_RULES.boardPrice }} <em>{{ farm.boardPending(session) ? 'В очереди' : 'Поставить' }}</em></strong></span></button><button v-for="item in items" :key="item.type" class="visual-slice__item" :class="{ 'is-active': placing === item.type }" :disabled="summary.available < item.price || item.full || item.pending" @click="buy(item.type)"><span class="visual-slice__thumb"><img :src="item.image" alt=""></span><span class="visual-slice__item-copy"><b>{{ item.title }}</b><small>{{ item.pending ? 'Строительство в очереди' : item.full ? 'Все места заняты' : item.description }}</small><strong>● {{ item.price }} <em>{{ item.pending ? 'Строится' : item.full ? 'Построено' : placing === item.type ? 'Выберите место' : '+ Построить' }}</em></strong></span></button></section>
          <details v-if="homestead.history.length" class="visual-slice__journal"><summary>События хозяйства</summary><p v-for="(entry, i) in homestead.history" :key="i">{{ entry }}</p></details>
        </div>
        <footer class="visual-slice__footer"><small>Первая область будущей карты · пробная сессия</small></footer>
      </aside>
    </main>
  </div>
</template>
<style lang="scss" src="./styles/component.scss"></style>
