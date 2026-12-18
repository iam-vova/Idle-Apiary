import atlasText from '../../assets/spine/wax-melter/wax-melter.atlas?raw'
import jsonUrl from '../../assets/spine/wax-melter/wax-melter.json?url'
import pageUrl from '../../assets/spine/wax-melter/wax-melter.png'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Скелет воскоплавки: JSON грузится, когда впервые нужен (в долине, после постройки). */
let loading: Promise<SkeletonData> | null = null
export const waxMelterPage = pageUrl
export function loadWaxMelter() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText)))
  return loading
}
