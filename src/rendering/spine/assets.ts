import hives from '../../assets/spine/beehives/beehives.atlas?raw'
import hivesJson from '../../assets/spine/beehives/beehives.json?url'
import hivesPage from '../../assets/spine/beehives/beehives.png'
import beds from '../../assets/spine/flowerbeds/flowerbeds.atlas?raw'
import bedsJson from '../../assets/spine/flowerbeds/flowerbeds.json?url'
import bedsPage from '../../assets/spine/flowerbeds/flowerbeds.png'
import shop from '../../assets/spine/honey-shop/honey-shop.atlas?raw'
import shopJson from '../../assets/spine/honey-shop/honey-shop.json?url'
import shopPage from '../../assets/spine/honey-shop/honey-shop.png'
import wellAtlas from '../../assets/spine/well/well.atlas?raw'
import wellJson from '../../assets/spine/well/well.json?url'
import wellPage from '../../assets/spine/well/well.png'
import keeperAtlas from '../../assets/spine/keeper/keeper.atlas?raw'
import keeperJson from '../../assets/spine/keeper/keeper.json?url'
import keeperManifest from '../../assets/spine/keeper/manifest.json'
import keeperPage from '../../assets/spine/keeper/keeper.png'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/** Скелет грузится, когда впервые нужен: JSON по сети, атлас-текст уже в сборке. */
function loader(atlas: string, json: string) {
  let loading: Promise<SkeletonData> | null = null
  return () =>
    (loading ??= fetch(json)
      .then((r) => r.json())
      .then((data) => parseSkeleton(data, parseAtlas(atlas))))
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
