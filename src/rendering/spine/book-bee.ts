import atlasText from '../../assets/spine/book-bee/book-bee.atlas?raw'
import jsonUrl from '../../assets/spine/book-bee/book-bee.json?url'
import page from '../../assets/spine/book-bee/book-bee.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Пчела «Книги пасеки»: скины common и golden, циклы idle (парит), curious (осматривается), happy (подлетает). */
let loading: Promise<SkeletonData> | null = null
export const bookBeePage = page
export function loadBookBee() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText)))
  return loading
}
