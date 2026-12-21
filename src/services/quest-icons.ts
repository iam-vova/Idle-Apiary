import bee from '../assets/game-icons/bee.webp'
import water from '../assets/game-icons/water.webp'
import honeyClover from '../assets/game-icons/honey-clover.webp'
import honeyLavender from '../assets/game-icons/honey-lavender.webp'
import honeyBuckwheat from '../assets/game-icons/honey-buckwheat.webp'
import upBed from '../assets/game-icons/up-bed.webp'
import upHive from '../assets/game-icons/up-hive.webp'
import star from '../assets/game-icons/star.webp'
import { BUILDING_ICONS } from './building-icons'
import { RAW_ICONS } from './goods-icons'

/** Значок задания на карточке телефона: постройка или ресурс, о котором задание. */
const BY_ID: Record<string, string> = {
  'first-hive': BUILDING_ICONS.hive,
  'second-home': BUILDING_ICONS.hive,
  'hive-three': BUILDING_ICONS.hive,
  'all-hives': BUILDING_ICONS.hive,
  bee,
  'second-family': bee,
  'full-family': bee,
  'first-bed': BUILDING_ICONS.clover,
  'garden-three': BUILDING_ICONS.clover,
  'second-bed': BUILDING_ICONS.clover,
  'max-beds': BUILDING_ICONS.clover,
  'bed-care': upBed,
  water,
  'auto-water': water,
  harvest: honeyClover,
  'honey-five': honeyClover,
  'honey-fifty': honeyClover,
  board: BUILDING_ICONS.board,
  accept: BUILDING_ICONS.board,
  order: BUILDING_ICONS.board,
  regulars: BUILDING_ICONS.board,
  'big-order': BUILDING_ICONS.board,
  'fair-order': BUILDING_ICONS.board,
  upgrade: upHive,
  'two-upgrades': upHive,
  'max-hive': upHive,
  extractor: BUILDING_ICONS.extractor,
  'max-extractor': BUILDING_ICONS.extractor,
  'lavender-seeds': BUILDING_ICONS.lavender,
  'lavender-bed': BUILDING_ICONS.lavender,
  'lavender-hive': BUILDING_ICONS.hive,
  'lavender-honey': honeyLavender,
  'lavender-order': honeyLavender,
  'buckwheat-seeds': BUILDING_ICONS.buckwheat,
  'buckwheat-bed': BUILDING_ICONS.buckwheat,
  'buckwheat-hive': BUILDING_ICONS.hive,
  'buckwheat-honey': honeyBuckwheat,
  shop: BUILDING_ICONS.shop,
  'shop-five': BUILDING_ICONS.shop,
  well: BUILDING_ICONS.well,
  'deep-well': BUILDING_ICONS.well,
  melter: BUILDING_ICONS.melter,
  'melter-press': BUILDING_ICONS.melter,
  'melter-medals': BUILDING_ICONS.melter,
  'wax-order': RAW_ICONS.wax,
  'wax-20': RAW_ICONS.wax,
  'wax-80': RAW_ICONS.wax,
}

export const questIcon = (id: string) => BY_ID[id] ?? star
