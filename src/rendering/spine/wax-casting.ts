import atlasText from '../../assets/spine/wax-casting/wax-casting.atlas?raw'
import jsonUrl from '../../assets/spine/wax-casting/wax-casting.json?url'
import fullPage from '../../assets/spine/wax-casting/wax-casting.webp'
import halfPage from '../../assets/spine/wax-casting/wax-casting-half.webp'
import { parseAtlas, parseSkeleton, type Pose, type SkeletonData } from './skeleton'
import { ATLAS_SCALE } from '../device'

/** На телефонах — вдвое уменьшенная страница атласа. */
const pageUrl = ATLAS_SCALE < 1 ? halfPage : fullPage

/**
 * Диорама «Отливка воска» (Spine 4.2, атлас уменьшен вдвое): верстак, форма (скин Round / Bar / Hex),
 * ковш со струёй, готовое изделие и набор наград. Уровень воска — 33 кадра слота wax; струя тянется
 * от носика до поверхности (перенос pose.mjs из набора).
 */
export type CastForm = 'Round' | 'Bar' | 'Hex'
export type CastProduct = 'Pillar' | 'Votive' | 'CellCandle' | 'Ingot' | 'Comb'
export type CastClip = 'idle' | 'pour_start' | 'pour_loop' | 'pour_stop' | 'success' | 'overflow' | 'finish'
/** Центр зелёной отметки в формах — доля рабочего диапазона уровня. */
export const CAST_TARGET = 0.715
/** Кадр скелета (ед.) и начало координат в нём от левого верхнего угла. */
export const CAST_FRAME = { width: 1380, height: 1380, x: 690, y: 1016 }

/** Форма крупнее, чем в наборе (главный предмет игры); ковш поднят над её бортиком. */
const FORM_SCALE = 1.17
const LADLE_LIFT = 42
const FORM_Y = 334.8694
const SPOUT = 662.0147,
  EMPTY = 357.2901,
  HEIGHT: Record<CastForm, number> = { Hex: 135.9792, Round: 168.7453, Bar: 114.6813 }
const REWARDS: Record<number, [number, number][]> = {
  0: [],
  1: [[-40.3307, 343.7492]],
  2: [
    [-125.9599, 361.1281],
    [42.458, 324.0466],
  ],
  3: [
    [-11.5288, 396.3885],
    [-161.562, 328.4175],
    [11.3371, 290.3494],
  ],
  4: [
    [-118.5532, 413.8088],
    [47.2507, 377.3029],
    [-178.759, 323.8482],
    [-12.9552, 287.3423],
  ],
  5: [
    [-118.5532, 413.8088],
    [47.2507, 377.3029],
    [-182.6897, 320.5359],
    [-12.778, 283.1255],
    [150.9395, 237.7403],
  ],
  6: [
    [-126.0219, 415.4532],
    [26.3385, 381.9073],
    [175.3379, 349.1013],
    [-181.9501, 326.7626],
    [-25.8555, 292.3944],
    [129.1189, 258.2729],
  ],
}
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const POURING: readonly CastClip[] = ['pour_start', 'pour_loop', 'pour_stop', 'overflow']

/** Поправки позы: уровень воска, струя до поверхности, набор наград (до шести изделий) в клипе finish. */
export function castPose(
  state: {
    form: CastForm
    level: number
    products: readonly CastProduct[]
    /** Игрок ещё не начал лить в эту форму — ковш покачивается. */
    waiting?: boolean
    /** Появление новой формы 0…1: вырастает с лёгким перехлёстом. */
    appear?: number
    /** Готовое изделие уже улетело в счётчик — со стола убрать. */
    flown?: boolean
  },
  clip: CastClip,
  t: number,
): Pose {
  return {
    adjust(rig) {
      if (clip !== 'finish') {
        // крупнее форма — от её основания; перелив — на увеличенном бортике
        const form = rig.bone('form')
        form.scaleX *= FORM_SCALE
        form.scaleY *= FORM_SCALE
        const spill = rig.bone('spill'),
          s0 = rig.setup('spill')
        spill.x += s0.x * (FORM_SCALE - 1)
        spill.y += (s0.y - FORM_Y) * (FORM_SCALE - 1)
        spill.scaleX *= FORM_SCALE
        spill.scaleY *= FORM_SCALE
        rig.bone('hit').scaleX *= FORM_SCALE
        const k = state.appear ?? 1
        if (k < 1) {
          const c = 1.7,
            e = 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2) // back-out
          form.scaleX *= 0.55 + 0.45 * e
          form.scaleY *= 0.55 + 0.45 * e
          for (const slot of ['mould', 'wax', 'formShadow']) rig.alpha(slot, clamp(k * 2))
        }
        if (state.flown) {
          rig.show('result', null)
          rig.show('resultShadow', null)
        }
        const ladle = rig.bone('ladle')
        ladle.y += LADLE_LIFT
        // ждёт игрока: ковш покачивается — его можно наклонить
        if (state.waiting && clip === 'idle') {
          ladle.rotation += 5 * Math.sin(t * Math.PI * 2 * 0.8)
          ladle.y += 7 * Math.sin(t * Math.PI * 2 * 0.8 + 0.6)
        }
      }
      if (clip === 'finish') {
        const n = Math.min(6, state.products.length)
        if (n >= 6) {
          rig.show('rest', null)
          rig.show('restShadow', null)
        }
        const size = n >= 5 ? 0.89 : 1
        for (let i = 0; i < 6; i++) {
          const node = `product${i + 1}`,
            item = i < n ? state.products[i]! : null
          const time = t - 0.11 - i * (0.675 / Math.max(5, n - 1))
          const on = !!item && time > 0
          rig.show(node, on ? item : null)
          rig.show(`${node}Shadow`, on ? item : null)
          if (!on) continue
          const b = rig.bone(node),
            [x, y] = REWARDS[n]![i]!
          b.x = x
          b.y = y + size * 34 * Math.sin(Math.PI * clamp(time / 0.29))
          const a = clamp(time / 0.238),
            s = size * (1 - Math.pow(1 - a, 3) + 0.06 * Math.sin(Math.PI * a))
          b.scaleX = s
          b.scaleY = s * (1 - 0.08 * Math.sin(Math.PI * clamp((time - 0.19) / 0.14)))
          rig.alpha(`${node}Shadow`, clamp((time - 0.19) / 0.1))
        }
        return
      }
      const full = clip === 'overflow',
        level = full ? 32 : Math.round(32 * clamp(state.level))
      rig.show('wax', level ? `level${String(level).padStart(2, '0')}` : null)
      if (!POURING.includes(clip)) return
      const rise = HEIGHT[state.form]
      // run — длина струи в клипе (геометрия набора), length — до поверхности в увеличенной форме
      const run = SPOUT - EMPTY - rise * (full ? 1 : 15 / 32)
      const spout = SPOUT + LADLE_LIFT,
        empty = FORM_Y + (EMPTY - FORM_Y) * FORM_SCALE
      const length = spout - empty - rise * FORM_SCALE * (level / 32)
      const stream = rig.bone('stream'),
        hit = rig.bone('hit')
      const base = SPOUT - EMPTY - HEIGHT.Hex * (15 / 32)
      const f = clip === 'pour_stop' ? clamp((SPOUT - stream.y) / base) : 0
      stream.y = spout - length * f
      stream.scaleY *= length / run
      const hitY = rig.setup('hit').y
      hit.y = spout - length
      // рябь — на поверхности и в скине с более высоким бортиком
      const rings = rig.bone('rings'),
        offset = SPOUT - run - hitY
      rings.y = offset * (1 / hit.scaleY - rings.scaleY)
      if (!Number.isFinite(rings.y)) rings.y = 0
      if (clip === 'pour_stop')
        for (const k of ['drop1', 'drop2']) {
          const drop = rig.bone(k)
          drop.y = spout + ((drop.y - SPOUT) * length) / base
        }
      if (!length) {
        rig.show('splash', null)
        rig.show('ripple', null)
        rig.show('stream', null)
      }
    },
  }
}

let loading: Promise<SkeletonData> | null = null
export const waxCastingPage = pageUrl
export function loadWaxCasting() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText, ATLAS_SCALE)))
  return loading
}
