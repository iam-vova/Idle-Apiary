<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import keeper from '../../assets/onboarding/keeper.webp'

/**
 * Подсказка обучения поверх игры: кольцо вокруг подсвеченного элемента (кнопка, строка магазина, значок или стрелка
 * над постройкой) и облачко пасечника с коротким текстом. dim — мягко затемнить всё вокруг; пока цель недоступна
 * (ждём мёд или монеты) — без затемнения, чтобы не мешать играть.
 * Нажатий не перехватывает; цель ищется в разметке каждый кадр — она может двигаться вместе с картой.
 */
const props = defineProps<{
  root: HTMLElement
  text: string
  /** Что сказать, если цель пока недоступна (кнопка выключена): тогда без затемнения. */
  waitText: string
  /** Цель пока не по карману, хотя кнопка и нажимается (магазин): то же, что недоступная цель. */
  short?: boolean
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
  waiting: boolean
  /** Вместо цели — значок мёда над ульем: продать, чтобы хватило монет. */
  sell: boolean
}
const box = ref<Box | null>(null)
let frame = 0
let away = false
/** Скругление кольца — как у цели, плюс отступ: обводка повторяет контур кнопки, значка или стрелки. */
function radiusOf(el: HTMLElement, w: number, h: number, pad: number) {
  const value = getComputedStyle(el).borderTopLeftRadius
  const r = value.endsWith('%') ? (Math.min(w, h) * parseFloat(value)) / 100 : parseFloat(value) || 0
  return Math.min(r + pad, Math.min(w, h) / 2 + pad)
}
function track() {
  frame = requestAnimationFrame(track)
  const base = props.root.getBoundingClientRect()
  const all = [...props.root.querySelectorAll<HTMLElement>(TARGETS)].filter((el) => el.offsetParent !== null)
  // видимая на экране цель важнее: значок за краем карты, а кнопка той же цели — в открытой панели
  const inside = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const onScreen =
      r.right > base.left + 10 && r.left < base.right - 10 && r.bottom > base.top + 10 && r.top < base.bottom - 10
    if (!onScreen) return false
    // стрелка или значок на карте могут оказаться под открытой панелью — такая цель не видна
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !top || el.contains(top) || !!top.closest('.blender-pilot__canvas, .map-markers')
  }
  let target = all.find(inside)
  // цель недоступна, а мёд над ульем есть — сначала ведём продать его: монеты на покупку
  const blocked = (el?: HTMLElement) => !!el && (props.short || el.matches(':disabled'))
  const sell = blocked(target)
    ? [...props.root.querySelectorAll<HTMLElement>('[data-coach-sell]')].find(inside)
    : undefined
  if (sell) target = sell
  if (!target) {
    box.value = null
    if (all.length && !away) emit('away')
    away = all.length > 0
    return
  }
  away = false
  const r = target.getBoundingClientRect()
  const pad = 8
  const x = r.left - base.left,
    y = r.top - base.top
  // облачко: в правой панели — слева от цели (не закрывает её заголовок), у верхнего края — под целью, иначе над ней
  const side = x > base.width * 0.55 && r.width < base.width * 0.4 ? 'left' : y < 150 ? 'below' : 'above'
  const next: Box = {
    x: Math.round(x - pad),
    y: Math.round(y - pad),
    w: Math.round(r.width + pad * 2),
    h: Math.round(r.height + pad * 2),
    radius: Math.round(radiusOf(target, r.width, r.height, pad)),
    side,
    // облачко не вылезает за края экрана
    tipX: Math.round(side === 'left' ? x - pad : Math.min(Math.max(x + r.width / 2, 150), base.width - 150)),
    tipY: Math.round(side === 'left' ? y + r.height / 2 : side === 'below' ? y + r.height + pad : y - pad),
    waiting: !sell && blocked(target),
    sell: !!sell,
  }
  const b = box.value
  if (!b || (Object.keys(next) as (keyof Box)[]).some((k) => b[k] !== next[k])) box.value = next
}
onMounted(track)
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div
    v-if="box"
    class="tutorial-coach"
    :class="{
      'tutorial-coach--dim': dim && !box.waiting && !box.sell,
      'tutorial-coach--waiting': box.waiting,
      'tutorial-coach--sell': box.sell,
    }"
    aria-live="polite"
  >
    <span
      class="tutorial-coach__ring"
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
      {{ box.sell ? 'Не хватает монет — продай мёд' : box.waiting ? waitText : text }}
    </span>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
