import atlasText from '../../assets/spine/wax-statue/wax-statue.atlas?raw'
import jsonUrl from '../../assets/spine/wax-statue/wax-statue.json?url'
import pageUrl from '../../assets/spine/wax-statue/wax-statue.png'
import meta from '../../assets/spine/wax-statue/meta.json'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** «Восковой шедевр»: постамент, статуя под покрывалом по стадиям, снятие покрывала. */
let loading: Promise<SkeletonData> | null = null
export const waxStatuePage = pageUrl
export const waxStatueMeta = meta
export function loadWaxStatue() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText)))
  return loading
}
/** Скин стадии: 0 — постамент, 1–6 — детали под покрывалом, 7 — открытая статуя. */
export const statueSkin = (stage: number) => (stage >= 7 ? 'Revealed' : stage > 0 ? `Veiled-${stage}` : 'Pedestal')
