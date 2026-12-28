import hives from '../../assets/spine/beehives/beehives.atlas?url'
import hivesJson from '../../assets/spine/beehives/beehives.json?url'
import hivesPage from '../../assets/spine/beehives/beehives.webp'
import beds from '../../assets/spine/flowerbeds/flowerbeds.atlas?url'
import bedsJson from '../../assets/spine/flowerbeds/flowerbeds.json?url'
import bedsFull from '../../assets/spine/flowerbeds/flowerbeds.webp'
import bedsHalf from '../../assets/spine/flowerbeds/flowerbeds-half.webp'
import shop from '../../assets/spine/honey-shop/honey-shop.atlas?url'
import shopJson from '../../assets/spine/honey-shop/honey-shop.json?url'
import shopFull from '../../assets/spine/honey-shop/honey-shop.webp'
import shopHalf from '../../assets/spine/honey-shop/honey-shop-half.webp'
import wellAtlas from '../../assets/spine/well/well.atlas?url'
import wellJson from '../../assets/spine/well/well.json?url'
import wellFull from '../../assets/spine/well/well.webp'
import wellHalf from '../../assets/spine/well/well-half.webp'
import keeperAtlas from '../../assets/spine/keeper/keeper.atlas?url'
import keeperJson from '../../assets/spine/keeper/keeper.json?url'
import keeperManifest from '../../assets/spine/keeper/manifest.json'
import keeperFull from '../../assets/spine/keeper/keeper.webp'
import keeper2x from '../../assets/spine/keeper/keeper-2x.webp'
import keeperAtlas2x from '../../assets/spine/keeper/keeper-2x.atlas?url'
import beeAtlas from '../../assets/spine/bee/bee.atlas?url'
import beeJson from '../../assets/spine/bee/bee.json?url'
import beeFull from '../../assets/spine/bee/bee.webp'
import beeHalf from '../../assets/spine/bee/bee-half.webp'
import catAtlas from '../../assets/spine/cat/cat.atlas?url'
import catJson from '../../assets/spine/cat/cat.json?url'
import catFull from '../../assets/spine/cat/cat.webp'
import catHalf from '../../assets/spine/cat/cat-half.webp'
import { ATLAS_SCALE, COARSE } from '../device'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Страница атласа под устройство: на телефонах — вдвое уменьшенная (меньше загрузка и память). */
const pick = (full: string, half: string) => (ATLAS_SCALE < 1 ? half : full)

/** Скелет грузится, когда впервые нужен: JSON и атлас по сети параллельно (атласы не раздувают основной чанк). */
function loader(atlas: string, json: string, scale = ATLAS_SCALE) {
  let loading: Promise<SkeletonData> | null = null
  return () =>
    (loading ??= Promise.all([fetch(json).then((r) => r.json()), fetch(atlas).then((r) => r.text())]).then(
      ([data, text]) => parseSkeleton(data, parseAtlas(text, scale)),
    ))
}
/** Ульи: скины L1…L5 (уровень улья), клип Idle — пчела у летка, у 4–5 уровней качается фонарь. */
export const beehives = { page: hivesPage, load: loader(hives, hivesJson, 1) }
/** Клумбы: скины «Clover-1»…«Buckwheat-3», клипы Idle, Water, Watered, Dry. */
export const flowerbeds = { page: pick(bedsFull, bedsHalf), load: loader(beds, bedsJson) }
/** Медовая лавка: скины «Shop-01»…«Shop-12», клипы Idle, Sale, Upgrade. */
export const honeyShop = { page: pick(shopFull, shopHalf), load: loader(shop, shopJson) }
/** Колодец: клипы Idle, DrawWater (ведро вниз и вверх), Collect (воду забрали), Full, Lower, Raise, Cycle. */
export const well = { page: pick(wellFull, wellHalf), load: loader(wellAtlas, wellJson) }
/**
 * Пасечник: скины — направления (E…NE), клипы «idle-SE», «walk-SE», «carry-…», «parcel-…», «wave-…», «sit-SW».
 * manifest — длины клипов и шаг за цикл (strideMeters).
 */
export const keeperSpine = {
  // Пасечника видно вблизи (приближение до 3×), а у фигуры мелкие детали: на телефоне — обычный атлас, а не
  // уменьшенный, на компьютере — исходный вдвое крупнее (720 px роста). Иначе лицо и шляпа расплывались.
  page: COARSE ? keeperFull : keeper2x,
  load: COARSE ? loader(keeperAtlas, keeperJson, 1) : loader(keeperAtlas2x, keeperJson, 1),
  manifest: keeperManifest,
}
/** Пчела: скины — направления головы на экране (E…NE), клипы «fly-SE» (взмахи, 1/3 с) и «hover-SE» (у цветка). */
export const beeSpine = { page: pick(beeFull, beeHalf), load: loader(beeAtlas, beeJson) }
/** Окрасы пчёл книги и поляны — разметка атласа одна, у каждого вида своя картинка. */
const BEE_LOOKS = import.meta.glob<string>('../../assets/spine/bee/*.webp', { eager: true, import: 'default' })
/** Страница атласа пчелы нужного окраса (под устройство); неизвестный окрас — обычная лесная пчела. */
export function beeLookPage(look: string): string {
  const url = (name: string) => BEE_LOOKS[`../../assets/spine/bee/${name}.webp`]
  return pick(url(look) ?? beeFull, url(`${look}-half`) ?? beeHalf)
}
/** Регистрируем все спрайты из каталога. Иначе загрузчик сочтёт новый окрас слоем карты и отклонит его по размеру. */
export const beeLookPages = Object.keys(BEE_LOOKS)
  .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.webp'.length))
  .filter((look) => look !== 'bee' && !look.endsWith('-half'))
  .map(beeLookPage)
/** Котик-пчёлка: скины E (летит вправо) и W, клипы «fly-E» и «caught-E» (поймали — подскок, 0,7 с). */
export const catSpine = { page: pick(catFull, catHalf), load: loader(catAtlas, catJson) }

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
const buyerPages = import.meta.glob<string>('../../assets/spine/buyer-*/*.webp', {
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
    page: pick(buyerPages[file('webp')]!, buyerPages[`${dir}/${kind}-half.webp`]!),
    load: loader(buyerAtlases[file('atlas')]!, buyerJsons[file('json')]!),
  }
})
