import atlasText from '../../assets/spine/honey-extractor/honey-extractor.atlas?raw'
import jsonUrl from '../../assets/spine/honey-extractor/honey-extractor.json?url'
import pageUrl from '../../assets/spine/honey-extractor/honey-extractor.png'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Скелет медогонки: JSON грузится, когда медогонка впервые на карте. */
let loading: Promise<SkeletonData> | null = null
export const honeyExtractorPage = pageUrl
export function loadHoneyExtractor() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText)))
  return loading
}
