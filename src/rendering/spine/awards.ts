import atlasText from '../../assets/spine/awards/awards.atlas?raw'
import liteText from '../../assets/spine/awards/awards-lite.atlas?raw'
import full from '../../assets/spine/awards/awards.webp'
import lite from '../../assets/spine/awards/awards-lite.webp'
import { ATLAS_SCALE } from '../device'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/**
 * Значки достижений на Spine: у каждого свой скелет (rigs/<id>.json), атлас общий. Клипы idle (4 с, цикл),
 * tap (1,6 с, по нажатию), unlock (2,2 с, получение). Центр корневой кости — центр значка, около 600 единиц.
 * На телефонах — уменьшенный атлас со своей раскладкой (размеры вложений берутся из скелета).
 */
const LITE = ATLAS_SCALE < 1
const RIGS = import.meta.glob<string>('../../assets/spine/awards/rigs/*.json', { query: '?url', import: 'default' })
export const awardsPage = LITE ? lite : full
let regions: ReturnType<typeof parseAtlas> | null = null
const loaded = new Map<string, Promise<SkeletonData>>()
export const hasAwardRig = (id: string) => `../../assets/spine/awards/rigs/${id}.json` in RIGS
export function loadAward(id: string): Promise<SkeletonData> {
  let p = loaded.get(id)
  if (!p) {
    const rig = RIGS[`../../assets/spine/awards/rigs/${id}.json`]
    p = rig
      ? rig()
          .then((url) => fetch(url))
          .then((r) => r.json())
          .then((json) => parseSkeleton(json, (regions ??= parseAtlas(LITE ? liteText : atlasText))))
      : Promise.reject(new Error(`no award rig ${id}`))
    loaded.set(id, p)
  }
  return p
}
