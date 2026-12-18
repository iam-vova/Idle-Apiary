import bar from '../assets/goods/bar.webp'
import candle from '../assets/goods/candle.webp'
import comb from '../assets/goods/comb.webp'
import wax from '../assets/goods/wax.webp'
import frames from '../assets/melter/frames.webp'
import molds from '../assets/melter/molds.webp'
import press from '../assets/melter/press.webp'
import type { WaxGood } from '../game/model/state'

/** Изделия воскоплавки — значки в заказах и в её панели. */
export const GOODS_ICONS: Record<WaxGood, string> = { bar, candle }
/** Сырьё воскоплавки: соты и расплавленный воск. */
export const RAW_ICONS = { comb, wax }
/** Улучшения воскоплавки по уровню, до которого улучшают (2…4). */
export const MELTER_UPGRADE_ICONS = [press, frames, molds]
