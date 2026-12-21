import atlasText from '../../assets/spine/wax-statue/wax-statue.atlas?raw'
import jsonUrl from '../../assets/spine/wax-statue/wax-statue.json?url'
import fullPage from '../../assets/spine/wax-statue/wax-statue.webp'
import halfPage from '../../assets/spine/wax-statue/wax-statue-half.webp'
import meta from '../../assets/spine/wax-statue/meta.json'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'
import { ATLAS_SCALE } from '../device'

/** На телефонах — вдвое уменьшенная страница атласа. */
const pageUrl = ATLAS_SCALE < 1 ? halfPage : fullPage

/** «Восковой шедевр»: постамент, статуя под покрывалом по стадиям, снятие покрывала. */
let loading: Promise<SkeletonData> | null = null
export const waxStatuePage = pageUrl
export const waxStatueMeta = meta
export function loadWaxStatue() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText, ATLAS_SCALE)))
  return loading
}
/** Скин стадии: 0 — постамент, 1–6 — детали под покрывалом, 7 — открытая статуя. */
export const statueSkin = (stage: number) => (stage >= 7 ? 'Revealed' : stage > 0 ? `Veiled-${stage}` : 'Pedestal')
