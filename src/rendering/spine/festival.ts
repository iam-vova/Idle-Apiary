import atlasText from '../../assets/spine/festival/festival.atlas?raw'
import jsonUrl from '../../assets/spine/festival/festival.json?url'
import fullPage from '../../assets/spine/festival/festival.webp'
import halfPage from '../../assets/spine/festival/festival-half.webp'
import stage0 from '../../assets/festival/stage-0.webp'
import stage1 from '../../assets/festival/stage-1.webp'
import stage2 from '../../assets/festival/stage-2.webp'
import stage3 from '../../assets/festival/stage-3.webp'
import shadow0 from '../../assets/festival/stage-0-shadow.webp'
import shadow1 from '../../assets/festival/stage-1-shadow.webp'
import shadow2 from '../../assets/festival/stage-2-shadow.webp'
import shadow3 from '../../assets/festival/stage-3-shadow.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'
import { ATLAS_SCALE } from '../device'

/** На телефонах — вдвое уменьшенная страница атласа. */
const pageUrl = ATLAS_SCALE < 1 ? halfPage : fullPage

/**
 * Площадка «Медовый фестиваль» (art-src/festival): уровни 0–3 — скины Stage-0…3 (пройденные этапы),
 * Idle 2,4 с цикл, Decorate 1 с — наряжание при новом уровне. Вывеска из набора убрана.
 * Статичные слои уровней — для попадания по нажатию и тени (тень рисует карта, слот shadow скелета пропускается).
 */
export const FESTIVAL_SPINE = {
  /** Корень скелета в кадре карты, масштаб: 400 ед. скелета на метр, на карте 100 px. */
  origin: [1083, 1121.5] as const,
  scale: 0.25,
  idle: 2.4,
  decorate: 1,
}
export const festivalPage = pageUrl
export const FESTIVAL_LAYERS = [stage0, stage1, stage2, stage3]
export const FESTIVAL_SHADOWS = [shadow0, shadow1, shadow2, shadow3]
/** Где в кадре карты лежат слои уровней и их тени. */
export const FESTIVAL_OFFSETS = new Map<string, readonly [number, number]>([
  ...FESTIVAL_LAYERS.map((u) => [u, [821, 840]] as const),
  ...FESTIVAL_SHADOWS.map((u) => [u, [806, 874]] as const),
])
let loading: Promise<SkeletonData> | null = null
export function loadFestival() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText, ATLAS_SCALE)))
  return loading
}
