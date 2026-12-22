/**
 * Стол упаковки заказов у доски: Blender-рендер стола с ящиком (art-src Order Packing, 100 px на метр карты,
 * та же камера). Клипы упаковки сняты вместе с пасечником: пока клип идёт, пасечник на Spine не рисуется.
 * Кадры клипов и состояний стола собраны в один атлас (слои Shadow → Table → Parcel → Character уже сведены).
 */
import atlasUrl from '../../assets/blender/packing/packing.webp'
import halfUrl from '../../assets/blender/packing/packing-half.webp'
import parcelUrl from '../../assets/blender/packing/parcel.webp'
import type { Ground } from './keeper'

export const PACKING = {
  atlas: atlasUrl,
  /** Тот же атлас вдвое меньше — для телефона (распакованный полный — около 23 МБ). */
  half: halfUrl,
  /** Закрытый ящик в руках покупателя по 8 направлениям. */
  parcel: parcelUrl,
  /** Ячейка атласа, точка земли под пасечником в ячейке, столбцов в атласе. */
  cell: [264, 232] as [number, number],
  pivot: [150, 162.5] as [number, number],
  cols: 12,
  ppm: 100,
  fps: 12,
  /** Где стоит пасечник у стола (на месте прежней тележки у доски) и где стол относительно него. */
  keeper: { x: 7.25, y: -0.15 } as Ground,
  table: { x: 0, y: -0.555 } as Ground,
}

/**
 * Клипы: первые две банки уже в ящике, пасечник ставит остальные; с воском — ещё свеча и брусок.
 * thumb — кадр с большим пальцем вверх (держится THUMB_HOLD), stand — пасечник стоит с поднятой головой,
 * руки на ящике: так он ждёт покупателя.
 */
export const PACK_CLIPS = {
  jars: { start: 0, frames: 40, thumb: 37, stand: 35 },
  wax: { start: 40, frames: 48, thumb: 45, stand: 44 },
} as const
const THUMB_HOLD = 1
export type PackClip = keyof typeof PACK_CLIPS
const STATES = ['empty', 'jars1', 'jars2', 'jars3', 'jars4', 'full', 'closed'] as const
export type TableState = 'bare' | (typeof STATES)[number]
const STATE_START = 88

/**
 * Ожидание покупателя: под пасечником — стол с ящиком кадра stand, сам пасечник — отдельной ячейкой,
 * чтобы он «дышал» (idle), а не застывал. Голова остаётся поднятой — это тот же кадр клипа.
 */
export const standCells = (clip: PackClip) => {
  const base = STATE_START + 1 + STATES.length + (clip === 'jars' ? 0 : 2)
  return { base, keeper: base + 1 }
}
/** Строка ячейки, где стол срезает фигуру: выше неё пасечник дышит, ниже (сапог под столом) — неподвижен. */
export const STAND_SPLIT = 125
/** Дыхание и лёгкое покачивание пасечника за столом через time секунд ожидания. */
export function standSway(time: number) {
  const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / 3.2)
  return { sy: 1 + 0.018 * breath, dx: 0.9 * Math.sin((2 * Math.PI * time) / 6.4), split: STAND_SPLIT }
}

/** Номер ячейки атласа: стол без ящика, состояние ящика или кадр клипа. */
export function packingCell(state: TableState | { clip: PackClip; frame: number }) {
  if (typeof state === 'object') {
    const c = PACK_CLIPS[state.clip]
    return c.start + Math.max(0, Math.min(c.frames - 1, state.frame))
  }
  return state === 'bare' ? STATE_START : STATE_START + 1 + STATES.indexOf(state)
}
export function cellRect(cell: number) {
  const [w, h] = PACKING.cell
  return { sx: (cell % PACKING.cols) * w, sy: Math.floor(cell / PACKING.cols) * h }
}
/** Сколько идёт упаковка с жестом «палец вверх», секунды; дальше пасечник стоит и ждёт. */
export const clipSeconds = (clip: PackClip) => (PACK_CLIPS[clip].thumb + 1) / PACKING.fps + THUMB_HOLD
/** Кадр клипа через time секунд от начала упаковки. */
export function clipFrame(clip: PackClip, time: number) {
  const c = PACK_CLIPS[clip],
    frame = Math.floor(time * PACKING.fps)
  if (frame <= c.thumb) return Math.max(0, frame)
  return time < clipSeconds(clip) ? c.thumb : c.stand
}

/**
 * Ящик, пока мёд для заказа собирается: две последние банки ставит пасечник при упаковке,
 * поэтому сбор наполняет ящик до двух банок.
 */
export function gatheringState(fill: number): TableState {
  const jars = Math.min(2, Math.floor(Math.max(0, fill) * 3 + 1e-9))
  return jars === 0 ? 'empty' : jars === 1 ? 'jars1' : 'jars2'
}

/** Стол на земле: пасечник за ним, покупатель — перед ним, лицом к пасечнику. */
export function packingSpots() {
  const k = PACKING.keeper,
    table = { x: k.x + PACKING.table.x, y: k.y + PACKING.table.y }
  return {
    keeper: k,
    table,
    buyer: { x: table.x, y: table.y - 0.65 },
    /** Для порядка рисования: передний край стола. */
    front: { x: table.x, y: table.y - 0.35 },
  }
}
