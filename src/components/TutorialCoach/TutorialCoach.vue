<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import keeper from '../../assets/onboarding/keeper.webp'

/**
 * Подсказка обучения поверх игры: кольцо вокруг подсвеченного элемента (кнопка, строка магазина, значок или стрелка
 * над постройкой) и облачко пасечника с коротким текстом. dim — мягко затемнить всё вокруг.
 * Нажатий не перехватывает; цель ищется в разметке каждый кадр — она может двигаться вместе с картой.
 */
const props = defineProps<{ root: HTMLElement; text: string; dim: boolean }>()
const TARGETS = '.game-button--hint, .map-markers__bubble--hint, .map-markers__pointer'
type Box = { x: number; y: number; w: number; h: number; side: 'above' | 'below' | 'left'; tipX: number; tipY: number }
const box = ref<Box | null>(null)
let frame = 0
function track() {
  frame = requestAnimationFrame(track)
  const base = props.root.getBoundingClientRect()
  const target = [...props.root.querySelectorAll<HTMLElement>(TARGETS)].find((el) => el.offsetParent !== null)
  if (!target) return (box.value = null)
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
    side,
    // облачко не вылезает за края экрана
    tipX: Math.round(side === 'left' ? x - pad : Math.min(Math.max(x + r.width / 2, 150), base.width - 150)),
    tipY: Math.round(side === 'left' ? y + r.height / 2 : side === 'below' ? y + r.height + pad : y - pad),
  }
  const b = box.value
  if (!b || (Object.keys(next) as (keyof Box)[]).some((k) => b[k] !== next[k])) box.value = next
}
onMounted(track)
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div v-if="box" class="tutorial-coach" :class="{ 'tutorial-coach--dim': dim }" aria-live="polite">
    <span
      class="tutorial-coach__ring"
      :style="{ left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }"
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
