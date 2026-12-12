import board from '../assets/building-icons/board.webp'
import buckwheat from '../assets/building-icons/buckwheat.webp'
import clover from '../assets/building-icons/clover.webp'
import festival from '../assets/building-icons/festival.webp'
import extractor from '../assets/building-icons/extractor.webp'
import hive from '../assets/building-icons/hive.webp'
import jar from '../assets/building-icons/jar.webp'
import lavender from '../assets/building-icons/lavender.webp'
import shop from '../assets/building-icons/shop.webp'
import statue from '../assets/building-icons/statue.webp'
import well from '../assets/building-icons/well.webp'

/** Миниатюры игровых моделей построек (вырезаны из слоёв фермы) — значки в шапках панелей и в магазине. */
export const BUILDING_ICONS = { hive, clover, lavender, buckwheat, well, extractor, shop, board, festival, jar, statue }
export type BuildingIcon = keyof typeof BUILDING_ICONS
