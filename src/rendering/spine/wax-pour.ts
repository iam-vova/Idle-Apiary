import atlasText from '../../assets/spine/wax-pour/wax-pour.atlas?raw'
import jsonUrl from '../../assets/spine/wax-pour/wax-pour.json?url'
import pageUrl from '../../assets/spine/wax-pour/wax-pour.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Скелет мини-игры «Отливка воска»: ковш (наклон) и вертикальная струя; грузится при первом открытии. */
let loading: Promise<SkeletonData> | null = null
export const waxPourPage = pageUrl
export function loadWaxPour() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText)))
  return loading
}
