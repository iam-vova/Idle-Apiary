<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import keeper from '../../assets/onboarding/keeper-portrait.webp'

/**
 * Подсказка обучения поверх игры: кольцо вокруг подсвеченного элемента (кнопка, строка магазина, значок или стрелка
 * над постройкой) и облачко пасечника с коротким текстом. dim — мягко затемнить всё вокруг.
 * Пока цель недоступна (ждём мёд или монеты), подсказки нет вовсе: игрок играет сам, ничего не мигает.
 * Нажатий не перехватывает; цель ищется в разметке каждый кадр — она может двигаться вместе с картой.
 */
const props = defineProps<{
  root: HTMLElement
  text: string
  dim: boolean
}>()
/** Цель есть, но за краем экрана — пусть игра подвинет к ней камеру. */
const emit = defineEmits<{ away: [] }>()
const TARGETS = '.game-button--hint, .map-markers__bubble--hint, .map-markers__pointer'
type Box = {
  x: number
  y: number
  w: number
  h: number
  radius: number
  side: 'above' | 'below' | 'left'
  tipX: number
  tipY: number
  /** Цель — стрелка над постройкой: она сама прыгает, обводка ей не нужна. */
  arrow: boolean
  /** Облачко стоит над шторкой, а не над целью: при прокрутке шторки оно не едет за кнопкой. */
  tipFixed: boolean
}
const box = ref<Box | null>(null)
let frame = 0
/** Левый край сайдбара: облачко встаёт левее всей карточки, а не только кнопки. */
const sidebarLeft = (el: HTMLElement, base: DOMRect) => {
  let card = el
  while (card.parentElement && !card.parentElement.classList.contains('blender-pilot__sidebar'))
    card = card.parentElement
  return card.getBoundingClientRect().left - base.left - 8
}
let away = false
/** Цель, которую уже докрутили в видимую часть шторки. */
let revealed: HTMLElement | null = null
/** Скругление кольца — как у цели, плюс отступ: обводка повторяет контур кнопки, значка или стрелки. */
function radiusOf(el: HTMLElement, w: number, h: number, pad: number) {
  const value = getComputedStyle(el).borderTopLeftRadius
  const r = value.endsWith('%') ? (Math.min(w, h) * parseFloat(value)) / 100 : parseFloat(value) || 0
  return Math.min(r + pad, Math.min(w, h) / 2 + pad)
}
/** Полный поиск цели (querySelectorAll, elementFromPoint, getComputedStyle) дорог для телефона —
 * делаем его раз в SEARCH_MS, а между поисками только сдвигаем кольцо за уже найденной целью. */
const SEARCH_MS = 120
let lastSearch = -Infinity
let current: { el: HTMLElement; left: number; top: number } | null = null
function track(now = performance.now()) {
  frame = requestAnimationFrame(track)
  if (now - lastSearch < SEARCH_MS) return follow()
  lastSearch = now
  current = null
  search()
}
/** Камера двигает значки на карте каждый кадр: смещаем кольцо и облачко вслед за целью без нового поиска. */
function follow() {
  const b = box.value
  if (!b || !current || !current.el.isConnected) return
  const r = current.el.getBoundingClientRect()
  const dx = Math.round(r.left - current.left),
    dy = Math.round(r.top - current.top)
  if (!dx && !dy) return
  current.left += dx
  current.top += dy
  box.value = b.tipFixed
    ? { ...b, x: b.x + dx, y: b.y + dy }
    : { ...b, x: b.x + dx, y: b.y + dy, tipX: b.tipX + dx, tipY: b.tipY + dy }
}
/**
 * Рамка цели вместе со счётчиком на ней: кольцо обходит счётчик, а не режет его. Счётчик берём по разметке
 * (offset*), без transform: он пульсирует масштабом, и кольцо прыгало бы вслед.
 */
function withBadge(el: HTMLElement) {
  const r = el.getBoundingClientRect(),
    badge = el.querySelector<HTMLElement>('.game-button__badge')
  if (!badge || badge.offsetParent !== el) return r
  const sx = r.width / (el.offsetWidth || 1),
    sy = r.height / (el.offsetHeight || 1)
  const bl = r.left + badge.offsetLeft * sx,
    bt = r.top + badge.offsetTop * sy,
    br = bl + badge.offsetWidth * sx,
    bb = bt + badge.offsetHeight * sy
  // счётчик торчит с одного угла — расширяем рамку на столько же со всех сторон, чтобы обводка оставалась
  // симметричной вокруг кнопки, а не уезжала вверх-вправо
  const dx = Math.max(0, r.left - bl, br - r.right),
    dy = Math.max(0, r.top - bt, bb - r.bottom)
  return new DOMRect(r.left - dx, r.top - dy, r.width + dx * 2, r.height + dy * 2)
}
function search() {
  const base = props.root.getBoundingClientRect()
  const all = [...props.root.querySelectorAll<HTMLElement>(TARGETS)].filter((el) => el.offsetParent !== null)
  // видимая на экране цель важнее: значок за краем карты, а кнопка той же цели — в открытой панели
  const inside = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    // значок на карте должен быть виден целиком — иначе цель «за краем», и камера подводится к ней (away);
    // кнопке в панели хватает краешка: панель докручивается ниже
    const onMap = !el.closest('.blender-pilot__sidebar')
    const margin = onMap ? -1 : 10
    const onScreen = onMap
      ? r.left >= base.left - 1 && r.right <= base.right + 1 && r.top >= base.top - 1 && r.bottom <= base.bottom + 1
      : r.right > base.left + margin &&
        r.left < base.right - margin &&
        r.bottom > base.top + margin &&
        r.top < base.bottom - margin
    if (!onScreen) return false
    // стрелка или значок на карте могут оказаться под открытой панелью или карточкой задания — такая цель
    // не видна; значку на карте мало середины: верх, зашедший под карточку, тоже прячет его
    const free = (y: number) => {
      const top = document.elementFromPoint(r.left + r.width / 2, y)
      return !top || el.contains(top) || !!top.closest('.blender-pilot__canvas, .map-markers')
    }
    return free(r.top + r.height / 2) && (!onMap || free(r.top + 3))
  }
  const target = all.find(inside)
  if (target?.matches(':disabled')) return (box.value = null)
  // новая цель видна не целиком (кнопка в шторке ниже края экрана) — один раз докручиваем её шторку;
  // потом не трогаем: игрок может прокручивать сам
  if (target && target !== revealed) {
    revealed = target
    const r = target.getBoundingClientRect()
    if (r.top < base.top || r.bottom > base.bottom) target.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  if (!target) {
    box.value = null
    if (all.length && !away) emit('away')
    away = all.length > 0
    return
  }
  away = false
  const r = withBadge(target)
  const pad = 8
  const x = r.left - base.left,
    y = r.top - base.top
  // облачко: в правой панели — слева от цели (не закрывает её заголовок), у верхнего края — под целью, иначе над ней
  // в правом сайдбаре (магазин, доска, панель постройки) — всегда слева от карточек, чтобы не закрыть заказ или строку
  const sidebar = target.closest<HTMLElement>('.blender-pilot__sidebar')
  const inSidebar = !!sidebar
  // на телефоне правая панель — шторка снизу: облачко над её верхним краем, а слева места нет
  // шторка — когда сайдбар растянут на всю ширину (в альбоме он колонка справа)
  const narrow = !!sidebar && sidebar.getBoundingClientRect().left <= base.left + 1
  let side: Box['side'] =
    narrow && inSidebar
      ? 'above'
      : inSidebar || (x > base.width * 0.55 && r.width < base.width * 0.4)
        ? 'left'
        : y < 150
          ? 'below'
          : 'above'
  const compact = base.width <= 760 || base.height <= 500
  const half = compact ? Math.min(124, base.width / 2) : 150
  // на телефоне облачко над целью может лечь на карточку задания и закрыть её кнопку:
  // сначала сдвигаем его правее карточки, а если места нет — ставим под цель (кроме стрелки над постройкой: под ней сама постройка)
  let tipX = Math.min(Math.max(x + r.width / 2, half), base.width - half)
  if (compact && side === 'above' && !inSidebar) {
    const card = props.root.querySelector<HTMLElement>('.blender-pilot__goals')?.getBoundingClientRect()
    const top = y - pad - 80
    if (
      card &&
      card.width > 0 &&
      card.right - base.left > tipX - half &&
      card.left - base.left < tipX + half &&
      card.bottom - base.top > top &&
      card.top - base.top < y - pad
    ) {
      const right = card.right - base.left + 8 + half
      if (right + half <= base.width && right - half <= x + r.width) tipX = right
      else if (!target.matches('.map-markers__pointer')) side = 'below'
    }
  }
  // слева от кнопки в узком сайдбаре облачко ложилось на карточку задания и закрывало её текст (телефон в альбомной
  // ориентации, «Постройки») — тогда под кнопку
  if (compact && side === 'left' && inSidebar && !narrow) {
    const card = props.root.querySelector<HTMLElement>('.blender-pilot__goals')?.getBoundingClientRect()
    const right = sidebarLeft(target, base),
      mid = y + r.height / 2
    if (
      card &&
      card.width > 0 &&
      card.right - base.left > right - 2 * half &&
      card.bottom - base.top > mid - 30 &&
      card.top - base.top < mid + 30
    )
      side = 'below'
  }
  const next: Box = {
    x: Math.round(x - pad),
    y: Math.round(y - pad),
    w: Math.round(r.width + pad * 2),
    h: Math.round(r.height + pad * 2),
    radius: Math.round(radiusOf(target, r.width, r.height, pad)),
    side,
    // облачко не вылезает за края экрана
    tipX: Math.round(side === 'left' ? (inSidebar ? sidebarLeft(target, base) : x - pad) : tipX),
    arrow: target.matches('.map-markers__pointer'),
    tipFixed: !!(narrow && sidebar),
    tipY: Math.round(
      narrow && sidebar
        ? Math.min(sidebar.getBoundingClientRect().top - base.top, y) - pad
        : side === 'left'
          ? y + r.height / 2
          : side === 'below'
            ? y + r.height + pad
            : y - pad,
    ),
  }
  // follow() сравнивает с рамкой самой цели (без счётчика) — иначе кольцо съезжало бы на высоту счётчика
  const own = target.getBoundingClientRect()
  current = { el: target, left: Math.round(own.left), top: Math.round(own.top) }
  const b = box.value
  if (!b || (Object.keys(next) as (keyof Box)[]).some((k) => b[k] !== next[k])) box.value = next
}
onMounted(() => track())
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div v-if="box" class="tutorial-coach" :class="{ 'tutorial-coach--dim': dim }" aria-live="polite">
    <span
      class="tutorial-coach__ring"
      :class="{ 'tutorial-coach__ring--arrow': box.arrow }"
      :style="{
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.w}px`,
        height: `${box.h}px`,
        borderRadius: `${box.radius}px`,
      }"
    ></span>
    <span
      class="tutorial-coach__tip"
      :class="`tutorial-coach__tip--${box.side}`"
      :style="{ left: `${box.tipX}px`, top: `${box.tipY}px` }"
    >
      <img :src="keeper" alt="" />
      {{ text }}
    </span>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
