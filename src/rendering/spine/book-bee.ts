import atlasText from '../../assets/spine/book-bee/book-bee.atlas?raw'
import liteText from '../../assets/spine/book-bee/book-bee-lite.atlas?raw'
import jsonUrl from '../../assets/spine/book-bee/book-bee.json?url'
import full from '../../assets/spine/book-bee/book-bee.webp'
import lite from '../../assets/spine/book-bee/book-bee-lite.webp'
import { ATLAS_SCALE } from '../device'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/**
 * Пчела «Книги пасеки» в ракурсе листа: скины forest, scout, lavender, buckwheat, dew, wax, festival, golden;
 * циклы idle (4 с) и fly, разовые collect, happy (подскоки и искры), welcome (приподнимается и подмигивает).
 * Скелет 560 × 600 единиц. На телефонах — уменьшенный атлас со своей раскладкой: размеры вложений вдвое больше.
 */
const LITE = ATLAS_SCALE < 1
let loading: Promise<SkeletonData> | null = null
export const bookBeePage = LITE ? lite : full
export function loadBookBee() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => {
      const regions = parseAtlas(LITE ? liteText : atlasText)
      if (LITE) for (const r of regions.values()) Object.assign(r, { width: r.width * 2, height: r.height * 2 })
      return parseSkeleton(json, regions)
    })
  return loading
}
