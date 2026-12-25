import atlasText from '../../assets/spine/away/bonus.atlas?raw'
import jsonUrl from '../../assets/spine/away/coin.json?url'
import page from '../../assets/spine/away/bonus.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Монета окна «С возвращением!»: появляется (welcome, 2,4 с), блестит (idle, 4 с), радуется (happy). 540 единиц. */
let loading: Promise<SkeletonData> | null = null
export const awayCoinPage = page
export function loadAwayCoin() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText)))
  return loading
}
