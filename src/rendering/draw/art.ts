import type { Variety } from '../../game/model/config'
import { Assets, Texture } from 'pixi.js'

// Пиксель-арт PixelLab, 1 px арта = 1 px мира. Грузится до создания сцены.
// Стиль один на всё (README «Стиль графики»): фронтальный вид чуть сверху, тёмно-коричневый контур,
// общая палитра tools/palette.py. Уровни улья 1–2 вырезаны из улья 3-го уровня — корпуса снимаются целиком, 4–5 — добавлены копии корпуса.

const urls = import.meta.glob<string>('../../assets/art/*.png', { eager: true, import: 'default' })
const url = (name: string) => urls[`../../assets/art/${name}.png`]!

export const DECOR_NAMES = [
  'bush-s', 'bush-white', 'bush-pink', 'rock-big', 'rock', 'stump', 'grass-1', 'grass-2',
  'flowers-purple', 'flowers-white', 'flowers-yellow', 'mushroom', 'pot', 'log', 'bucket',
] as const
export type DecorName = (typeof DECOR_NAMES)[number]

export const ART = {
  hive: [] as Texture[], // по уровню: hive[level - 1]
  patches: { clover: [], lavender: [], buckwheat: [] } as Record<Variety, Texture[]>,
  extractor: Texture.EMPTY,
  shop: Texture.EMPTY,
  yard: Texture.EMPTY, // весь двор одной картинкой: трава, дорожки, изгороди, домик, лес по краям
  can: Texture.EMPTY, // лейка — анимация полива
  jar: Texture.EMPTY, // баночка мёда — анимация сбора
  trees: [] as Texture[],
  decor: {} as Record<DecorName, Texture>,
}

/** Пиксельный шрифт интерфейса — и для надписей на поляне (подключён в main.ts). */
export const FONT = '"Tiny5", monospace'

export async function loadArt() {
  // Text в Pixi рисуется один раз — шрифт должен быть загружен до первой надписи
  await Promise.all(['400 16px "Tiny5"'].map((f) => document.fonts.load(f, 'Пасека 0')))
  const load = async (name: string) => {
    const t = await Assets.load<Texture>(url(name))
    t.source.scaleMode = 'nearest'
    return t
  }
  ART.hive = await Promise.all(['hive-1', 'hive-2', 'hive-3', 'hive-4', 'hive-5'].map(load))
  for (const variety of ['clover', 'lavender', 'buckwheat'] as const) {
    const variants = { clover: [1, 2, 3, 4], lavender: [1, 2], buckwheat: [1, 2, 3] }
    ART.patches[variety] = await Promise.all(variants[variety].map((n) => load(`patch-${variety}-${n}`)))
  }
  ART.extractor = await load('extractor')
  ART.shop = await load('shop')
  ART.yard = await load('yard')
  ART.can = await load('can')
  ART.jar = await load('jar')
  ART.trees = await Promise.all(['tree-1', 'tree-2', 'tree-3'].map(load))
  for (const name of DECOR_NAMES) ART.decor[name] = await load(name)
}
