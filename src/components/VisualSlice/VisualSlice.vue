<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { createSliceScene } from '../../rendering/slice/scene'
import { createSliceSession } from '../../services/slice-session'
import { freeSlots } from '../../game/world/slots'
import { drainEvents } from '../../game/commands/events'
import { catchUp } from '../../game/systems/clock'
import * as commands from '../../game/commands/commands'
import { CONFIG, honeyCapacity, hiveBees, bedCapacity } from '../../game/model/config'
import type { BuildingType } from '../../game/model/state'
import { ERROR_TEXT } from '../../view-models/errors'
import { hiveStatus } from '../../view-models/hive-status'
import hiveImage from '../../assets/slice/hive.png'
import flowerImage from '../../assets/slice/flowers.png'
import shopImage from '../../assets/slice/shop.png'

const host = ref<HTMLElement>(), selectedId = ref<number | null>(null), placing = ref<BuildingType | null>(null)
const effects = ref(true), zoom = ref(100), ready = ref(false), failure = ref(''), notice = ref(''), revision = ref(0), developed = ref(false)
let state = createSliceSession(Date.now()), scene: Awaited<ReturnType<typeof createSliceScene>> | undefined, disposed = false
let clockFrame: number | undefined, noticeTimer: ReturnType<typeof setTimeout> | undefined
const refresh = () => revision.value++
const say = (text: string) => { notice.value = text; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { notice.value = '' }, 4200) }
const summary = computed(() => { revision.value; return { coins: state.coins, honey: state.hives.reduce((n, h) => n + h.honey, 0), bees: state.bees.length, rate: (state.stats.honeyProduced / Math.max(1, state.time) * 60).toFixed(1) } })
const selected = computed(() => {
  revision.value
  const hive = state.hives.find(h => h.id === selectedId.value)
  const flower = state.flowers.find(f => f.id === selectedId.value)
  if (hive) return { type: 'hive' as const, object: hive, title: 'Лавандовый улей', note: hiveStatus(state, hive) ?? 'Пчёлы собирают нектар. Мёд созревает в улье.', image: hiveImage, count: `${state.bees.filter(b => b.hiveId === hive.id).length} / ${hiveBees(CONFIG, hive)} пчёл`, detail: `${hive.honey} / ${honeyCapacity(CONFIG, hive)} мёда` }
  if (flower) return { type: 'flower' as const, object: flower, title: 'Цветник лаванды', note: flower.water > 0 ? `Полито · ещё ${Math.ceil(flower.water)} с` : 'Полив ускоряет сбор и восстановление нектара на минуту.', image: flowerImage, count: `${Math.floor(flower.nectar)} / ${bedCapacity(CONFIG, flower)} нектара`, detail: 'Любимое место пчёл' }
  if (state.shop?.id === selectedId.value) return { type: 'shop' as const, object: state.shop, title: 'Медовая лавка', note: 'Собирает мёд и продаёт излишки. Всё готово к следующему урожаю.', image: shopImage, count: 'Автосбор включён', detail: 'Мёд отправляется на продажу' }
  return null
})
const items = computed(() => { revision.value; return [
  { type: 'hive' as const, title: 'Улей', description: 'Новый дом для пчелиной семьи', price: commands.buildingPrice(state, 'hive'), image: hiveImage },
  { type: 'flower' as const, title: 'Лаванда', description: 'Больше цветов — больше нектара', price: commands.buildingPrice(state, 'flower', CONFIG, 'lavender'), image: flowerImage },
  ...(!state.shop ? [{ type: 'shop' as const, title: 'Медовая лавка', description: 'Собирает и продаёт мёд сама', price: commands.buildingPrice(state, 'shop'), image: shopImage }] : []),
] .map(item => ({ ...item, full: freeSlots(state, item.type).length === 0 })) })
const beePrice = computed(() => { revision.value; return commands.beePrice(state) })
function act(result: commands.CommandResult, success: string) { say(result.ok ? success : ERROR_TEXT[result.error]); refresh(); return result.ok }
function build(slot: string) {
  if (!placing.value) return
  const kind = placing.value
  if (act(commands.placeBuilding(state, kind, slot, CONFIG, 'lavender'), 'В саду появилась новая постройка')) {
    const id = state.nextId - 1
    if (kind === 'hive') commands.setHiveVariety(state, id, 'lavender')
    selectedId.value = id; placing.value = null; refresh()
  }
}
function buy(type: BuildingType) { if (!freeSlots(state, type).length) return say('Все места для этой постройки заняты'); placing.value = placing.value === type ? null : type; selectedId.value = null }
function harvest() { if (!selected.value || selected.value.type !== 'hive') return; const coins = commands.harvestHive(state, selected.value.object.id); say(coins ? `Мёд собран · +${coins} монет` : 'Мёд ещё созревает'); refresh() }
function buyBee() { if (selected.value?.type === 'hive') act(commands.purchaseBee(state, selected.value.object.id), 'Новая пчела присоединилась к семье') }
function water() { if (selected.value?.type === 'flower') act(commands.waterFlower(state, selected.value.object.id), 'Цветник полит') }
function scenario(full: boolean) { state = createSliceSession(Date.now(), full); developed.value = full; notice.value = ''; clearTimeout(noticeTimer); placing.value = null; selectedId.value = null; scene?.overview(); refresh() }
const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { placing.value = null; selectedId.value = null } }
onMounted(async () => {
  try {
    const created = await createSliceScene(host.value!, { select: (id) => { selectedId.value = id; placing.value = null; refresh(); scene?.focus(id) }, build, zoom: value => { if (zoom.value !== value) zoom.value = value } })
    if (disposed) { created.destroy(); return }
    scene = created; ready.value = true
    let lastSync = 0
    const frame = () => {
      if (disposed) return
      const now = Date.now(); catchUp(state, now); drainEvents(state)
      created.render(state, now, { selected: selectedId.value, placing: placing.value, effects: effects.value })
      if (now - lastSync > 150) { refresh(); lastSync = now }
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
      <div class="visual-slice__brand"><span class="visual-slice__mark">✿</span><div><strong>Пасека</strong><small>Цветущая долина</small></div></div>
      <div class="visual-slice__resources" aria-label="Ресурсы"><div><span class="visual-slice__coin">●</span><b>{{ summary.coins.toLocaleString('ru') }}</b><small>монет</small></div><div><span>⬡</span><b>{{ summary.honey }}</b><small>мёда</small></div><div><span>❧</span><b>{{ summary.bees }}</b><small>пчёл</small></div></div>
      <div class="visual-slice__session"><span>Визуальный срез</span><small>Без сохранения прогресса</small></div>
      <a class="visual-slice__back" href="/">К прототипу ↗</a>
    </header>
    <main class="visual-slice__layout">
      <section class="visual-slice__map" aria-label="Карта пасеки">
        <div ref="host" class="visual-slice__canvas" />
        <nav class="visual-slice__scenarios" aria-label="Сценарий пасеки"><button :class="{ 'is-active': !developed }" @click="scenario(false)">Начало</button><button :class="{ 'is-active': developed }" @click="scenario(true)">Развитое хозяйство</button></nav>
        <div v-if="!ready" class="visual-slice__loading" role="status"><strong>{{ failure ? 'Сцена не загрузилась' : 'Открываем долину…' }}</strong><span>{{ failure || 'Готовим сад, цветы и пчёл' }}</span><a v-if="failure" href="/visual.html">Повторить загрузку</a></div>
        <div v-if="placing" class="visual-slice__build" role="status"><span>Выбери подсвеченное место в саду</span><button @click="placing = null">Отмена ×</button></div>
        <p v-if="notice" class="visual-slice__notice" role="status">{{ notice }}</p>
        <div class="visual-slice__camera"><button title="Отдалить" aria-label="Отдалить" @click="scene?.zoom(.8)">−</button><span>{{ zoom }}%</span><button title="Приблизить" aria-label="Приблизить" @click="scene?.zoom(1.25)">+</button><button @click="scene?.overview()">Обзор</button></div>
        <label class="visual-slice__effects"><input v-model="effects" type="checkbox"> Живая долина</label>
        <p class="visual-slice__gesture">Перетаскивай карту · колесо — масштаб</p>
      </section>
      <aside class="visual-slice__panel">
        <div v-if="!selected" class="visual-slice__panel-top"><span>ВАША ПАСЕКА</span><h1>Маленькие заботы,<br>большой урожай</h1><p>Посади цветы, засели ульи и наблюдай, как оживает сад.</p></div>
        <section v-if="selected" class="visual-slice__selection" aria-label="Выбранный объект"><button class="visual-slice__close" title="Закрыть выбор" @click="selectedId = null">×</button><h2>{{ selected.title }}</h2><div class="visual-slice__facts"><span>{{ selected.count }}</span><span>{{ selected.detail }}</span></div><p>{{ selected.note }}</p><template v-if="selected.type === 'hive'"><button class="visual-slice__action" @click="harvest">Собрать мёд</button><button class="visual-slice__secondary" :disabled="summary.coins < beePrice" @click="buyBee">Купить пчелу <b>● {{ beePrice }}</b></button></template><button v-if="selected.type === 'flower'" class="visual-slice__action" :disabled="selected.object && 'water' in selected.object && selected.object.water > 0" @click="water">Полить цветник</button></section>
        <section class="visual-slice__shop"><div class="visual-slice__section-title"><h2>Для вашего сада</h2><span>МАГАЗИН</span></div><button v-for="item in items" :key="item.type" class="visual-slice__item" :class="{ 'is-active': placing === item.type }" :disabled="summary.coins < item.price || item.full" @click="buy(item.type)"><span class="visual-slice__thumb"><img :src="item.image" alt=""></span><span class="visual-slice__item-copy"><b>{{ item.title }}</b><small>{{ item.full ? 'Все места уже заняты' : item.description }}</small><strong>● {{ item.price }} <em>{{ item.full ? 'Построено' : placing === item.type ? 'Выбери место' : '+ Построить' }}</em></strong></span></button></section>
        <div v-if="!selected" class="visual-slice__note"><span>✧</span><p>Сначала цветы и пчёлы.<br>Потом — лавка, которая снимет заботы о сборе.</p></div>
        <footer class="visual-slice__footer"><span>☀ Тёплый день в долине</span><small>Пробная сцена · основной прогресс не меняется</small></footer>
      </aside>
    </main>
  </div>
</template>
<style lang="scss" src="./styles/component.scss"></style>
