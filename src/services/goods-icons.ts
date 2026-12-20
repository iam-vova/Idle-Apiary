import bar from '../assets/goods/bar.webp'
import candle from '../assets/goods/candle.webp'
import comb from '../assets/goods/comb.webp'
import wax from '../assets/goods/wax.webp'
import frames from '../assets/melter/frames.webp'
import molds from '../assets/melter/molds.webp'
import press from '../assets/melter/press.webp'
import base from '../assets/statue-parts/base.webp'
import body from '../assets/statue-parts/body.webp'
import head from '../assets/statue-parts/head.webp'
import wings from '../assets/statue-parts/wings.webp'
import decor from '../assets/statue-parts/decor.webp'
import type { StatuePartId, WaxGood } from '../game/model/state'

/** Изделия воскоплавки — значки в заказах и в её панели. */
export const GOODS_ICONS: Record<WaxGood, string> = { bar, candle }
/** Заготовки статуи — свои восковые формы; финальная сборка — без значка (у неё статуя под покрывалом). */
export const PART_ICONS: Partial<Record<StatuePartId, string>> = { base, body, head, wings, decor }
/** Сырьё воскоплавки: соты и расплавленный воск. */
export const RAW_ICONS = { comb, wax }
/** Улучшения воскоплавки по уровню, до которого улучшают (2…4). */
export const MELTER_UPGRADE_ICONS = [press, frames, molds]
