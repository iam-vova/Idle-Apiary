import atlasText from '../../assets/spine/awards/awards.atlas?raw'
import liteText from '../../assets/spine/awards/awards-lite.atlas?raw'
import full from '../../assets/spine/awards/awards.webp'
import lite from '../../assets/spine/awards/awards-lite.webp'
import farmText from '../../assets/spine/awards/farm.atlas?raw'
import farmLiteText from '../../assets/spine/awards/farm-lite.atlas?raw'
import farmFull from '../../assets/spine/awards/farm.webp'
import farmLite from '../../assets/spine/awards/farm-lite.webp'
import gladeText from '../../assets/spine/awards/glade.atlas?raw'
import gladeLiteText from '../../assets/spine/awards/glade-lite.atlas?raw'
import gladeFull from '../../assets/spine/awards/glade.webp'
import gladeLite from '../../assets/spine/awards/glade-lite.webp'
import { ATLAS_SCALE } from '../device'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/**
 * У каждого достижения свой скелет Spine (rigs/<id>.json). Клипы idle (4 с, цикл),
 * tap (1,6 с, по нажатию), unlock (2,2 с, получение). Центр корневой кости — центр значка, около 600 единиц.
 * На телефонах — уменьшенный атлас со своей раскладкой (размеры вложений берутся из скелета).
 */
const LITE = ATLAS_SCALE < 1
const RIGS = import.meta.glob<string>('../../assets/spine/awards/rigs/*.json', { query: '?url', import: 'default' })
const main = { page: LITE ? lite : full, regions: parseAtlas(LITE ? liteText : atlasText) }
const farm = { page: LITE ? farmLite : farmFull, regions: parseAtlas(LITE ? farmLiteText : farmText) }
const glade = { page: LITE ? gladeLite : gladeFull, regions: parseAtlas(LITE ? gladeLiteText : gladeText) }
// Область <id>/art определяет страницу и для загрузки текстуры, и для координат всех частей скелета.
const atlasFor = (id: string) => [glade, farm].find((a) => a.regions.has(`${id}/art`)) ?? main
export const awardsPage = (id: string) => atlasFor(id).page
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
          .then((json) => parseSkeleton(json, atlasFor(id).regions))
      : Promise.reject(new Error(`no award rig ${id}`))
    loaded.set(id, p)
  }
  return p
}
