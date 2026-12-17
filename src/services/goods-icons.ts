import bar from '../assets/goods/bar.webp'
import candle from '../assets/goods/candle.webp'
import type { WaxGood } from '../game/model/state'

/** Изделия воскоплавки — значки в заказах и в её панели. */
export const GOODS_ICONS: Record<WaxGood, string> = { bar, candle }
