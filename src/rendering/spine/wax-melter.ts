import atlasText from '../../assets/spine/wax-melter/wax-melter.atlas?raw'
import jsonUrl from '../../assets/spine/wax-melter/wax-melter.json?url'
import fullPage from '../../assets/spine/wax-melter/wax-melter.webp'
import halfPage from '../../assets/spine/wax-melter/wax-melter-half.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'
import { ATLAS_SCALE } from '../device'

/** На телефонах — вдвое уменьшенная страница атласа. */
const pageUrl = ATLAS_SCALE < 1 ? halfPage : fullPage

/** Скелет воскоплавки: JSON грузится, когда впервые нужен (после постройки). */
let loading: Promise<SkeletonData> | null = null
export const waxMelterPage = pageUrl
export function loadWaxMelter() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText, ATLAS_SCALE)))
  return loading
}
