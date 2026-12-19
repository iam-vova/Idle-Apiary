import hives from '../../assets/spine/beehives/beehives.atlas?url'
import hivesJson from '../../assets/spine/beehives/beehives.json?url'
import hivesPage from '../../assets/spine/beehives/beehives.png'
import beds from '../../assets/spine/flowerbeds/flowerbeds.atlas?url'
import bedsJson from '../../assets/spine/flowerbeds/flowerbeds.json?url'
import bedsPage from '../../assets/spine/flowerbeds/flowerbeds.png'
import shop from '../../assets/spine/honey-shop/honey-shop.atlas?url'
import shopJson from '../../assets/spine/honey-shop/honey-shop.json?url'
import shopPage from '../../assets/spine/honey-shop/honey-shop.png'
import wellAtlas from '../../assets/spine/well/well.atlas?url'
import wellJson from '../../assets/spine/well/well.json?url'
import wellPage from '../../assets/spine/well/well.png'
import keeperAtlas from '../../assets/spine/keeper/keeper.atlas?url'
import keeperJson from '../../assets/spine/keeper/keeper.json?url'
import keeperManifest from '../../assets/spine/keeper/manifest.json'
import keeperPage from '../../assets/spine/keeper/keeper.png'
import beeAtlas from '../../assets/spine/bee/bee.atlas?url'
import beeJson from '../../assets/spine/bee/bee.json?url'
import beePage from '../../assets/spine/bee/bee.png'
import catAtlas from '../../assets/spine/cat/cat.atlas?url'
import catJson from '../../assets/spine/cat/cat.json?url'
import catPage from '../../assets/spine/cat/cat.png'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Скелет грузится, когда впервые нужен: JSON и атлас по сети параллельно (атласы не раздувают основной чанк). */
function loader(atlas: string, json: string) {
  let loading: Promise<SkeletonData> | null = null
  return () =>
    (loading ??= Promise.all([fetch(json).then((r) => r.json()), fetch(atlas).then((r) => r.text())]).then(
      ([data, text]) => parseSkeleton(data, parseAtlas(text)),
    ))
}
/** Ульи: скины L1…L5 (уровень улья), клип Idle — пчела у летка, у 4–5 уровней качается фонарь. */
export const beehives = { page: hivesPage, load: loader(hives, hivesJson) }
/** Клумбы: скины «Clover-1»…«Buckwheat-3», клипы Idle, Water, Watered, Dry. */
export const flowerbeds = { page: bedsPage, load: loader(beds, bedsJson) }
/** Медовая лавка: скины «Shop-01»…«Shop-12», клипы Idle, Sale, Upgrade. */
export const honeyShop = { page: shopPage, load: loader(shop, shopJson) }
/** Колодец: клипы Idle, DrawWater (ведро вниз и вверх), Collect (воду забрали), Full, Lower, Raise, Cycle. */
export const well = { page: wellPage, load: loader(wellAtlas, wellJson) }
/**
 * Пасечник: скины — направления (E…NE), клипы «idle-SE», «walk-SE», «carry-…», «parcel-…», «wave-…», «sit-SW».
 * manifest — длины клипов и шаг за цикл (strideMeters).
 */
export const keeperSpine = { page: keeperPage, load: loader(keeperAtlas, keeperJson), manifest: keeperManifest }
/** Пчела: скины — направления головы на экране (E…NE), клипы «fly-SE» (взмахи, 1/3 с) и «hover-SE» (у цветка). */
export const beeSpine = { page: beePage, load: loader(beeAtlas, beeJson) }
/** Котик-пчёлка: скины E (летит вправо) и W, клипы «fly-E» и «caught-E» (поймали — подскок, 0,7 с). */
export const catSpine = { page: catPage, load: loader(catAtlas, catJson) }

export interface CharacterManifest {
  skins: string[]
  fps: number
  strideMeters?: number
  heightMeters?: number
  animations: Record<string, { duration: number; loop: boolean; events?: { name: string; time: number }[] }>
}
const buyerManifests = import.meta.glob<CharacterManifest>('../../assets/spine/buyer-*/manifest.json', {
  eager: true,
  import: 'default',
})
const buyerAtlases = import.meta.glob<string>('../../assets/spine/buyer-*/*.atlas', {
  eager: true,
  query: '?url',
  import: 'default',
})
const buyerJsons = import.meta.glob<string>(['../../assets/spine/buyer-*/*.json', '!**/manifest.json'], {
  eager: true,
  query: '?url',
  import: 'default',
})
const buyerPages = import.meta.glob<string>('../../assets/spine/buyer-*/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
/**
 * Покупатели: по скелету на персонажа (grandma, rain, chef, cheerful, garden, meadow), скины — направления,
 * клипы «walk-SE», «carry-…», «idle-…», «greet-…», «take-…» (событие handOff), «cheer-…», «dance-…» (только SE, S, SW).
 */
export const buyerSpines = Object.entries(buyerManifests).map(([path, manifest]) => {
  const dir = path.slice(0, path.lastIndexOf('/')),
    kind = dir.slice(dir.lastIndexOf('/') + 1)
  const file = (ext: string) => `${dir}/${kind}.${ext}`
  return {
    name: kind.slice('buyer-'.length),
    manifest,
    page: buyerPages[file('png')]!,
    load: loader(buyerAtlases[file('atlas')]!, buyerJsons[file('json')]!),
  }
})
