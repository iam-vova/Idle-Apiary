import atlasText from '../../assets/spine/honey-extractor/honey-extractor.atlas?raw'
import jsonUrl from '../../assets/spine/honey-extractor/honey-extractor.json?url'
import fullPage from '../../assets/spine/honey-extractor/honey-extractor.webp'
import halfPage from '../../assets/spine/honey-extractor/honey-extractor-half.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'
import { ATLAS_SCALE } from '../device'

/** На телефонах — вдвое уменьшенная страница атласа. */
const pageUrl = ATLAS_SCALE < 1 ? halfPage : fullPage

/** Скелет медогонки: JSON грузится, когда медогонка впервые на карте. */
let loading: Promise<SkeletonData> | null = null
export const honeyExtractorPage = pageUrl
export function loadHoneyExtractor() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText, ATLAS_SCALE)))
  return loading
}
