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
 * Клипы упаковки: первые две банки уже в ящике, пасечник ставит остальные; с воском — ещё свеча и брусок.
 * Оба кончаются жестом «палец вверх».
 */
export const PACK_CLIPS = {
  jars: { start: 0, frames: 40 },
  wax: { start: 40, frames: 48 },
} as const
export type PackClip = keyof typeof PACK_CLIPS
const STATES = ['empty', 'jars1', 'jars2', 'jars3', 'jars4', 'full', 'closed'] as const
export type TableState = 'bare' | (typeof STATES)[number]
const STATE_START = 88
/**
 * Ожидание покупателя: intro кадров пасечник опускает руку на ящик, дальше цикл loop кадров —
 * смотрит на покупателя, машет ему, снова кладёт руку на ящик. rest — кадры цикла, где обе руки на ящике:
 * с них можно начать передачу без скачка позы.
 */
export const WAIT_CLIP = { start: 96, intro: 12, loop: 48, rest: [36, 6] as [number, number] }
/** Передача: берёт ящик и протягивает покупателю; на кадре handoff ящик у покупателя, потом машет вслед. */
export const GIVE_CLIP = { start: 156, frames: 30, handoff: 13 }

/** Номер ячейки атласа: стол без ящика, состояние ящика или кадр клипа упаковки. */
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
/** Сколько идёт упаковка, секунды. */
export const clipSeconds = (clip: PackClip) => PACK_CLIPS[clip].frames / PACKING.fps
/** Кадр клипа упаковки через time секунд от начала. */
export const clipFrame = (clip: PackClip, time: number) =>
  Math.max(0, Math.min(PACK_CLIPS[clip].frames - 1, Math.floor(time * PACKING.fps)))
/** Кадр ожидания (номер в клипе) через time секунд. */
export function waitFrame(time: number) {
  const f = Math.max(0, Math.floor(time * PACKING.fps))
  return f < WAIT_CLIP.intro ? f : WAIT_CLIP.intro + ((f - WAIT_CLIP.intro) % WAIT_CLIP.loop)
}
/** Обе руки на ящике — можно начинать передачу. */
export function waitAtRest(time: number) {
  const f = waitFrame(time)
  if (f < WAIT_CLIP.intro) return false
  const u = f - WAIT_CLIP.intro
  return u >= WAIT_CLIP.rest[0] || u < WAIT_CLIP.rest[1]
}
export const waitCell = (time: number) => WAIT_CLIP.start + waitFrame(time)
export const giveCell = (frame: number) => GIVE_CLIP.start + Math.max(0, Math.min(GIVE_CLIP.frames - 1, frame))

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
