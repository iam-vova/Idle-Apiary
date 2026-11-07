import { Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { CONFIG, type Variety } from '../../game/model/config'
import type { BuildingType, GridObject } from '../../game/model/state'
import { ART } from '../draw/art'
import { CELL } from '../draw/landscape'
import { HIVE_BASE, drawExtractor, drawFlowerBed, drawHive, drawHiveBody, drawShop } from '../draw/sprites'

// Вид построек на поляне: спрайт + статичная подложка + динамический слой (шкалы, цветы),
// анимации появления (падение на место, «вырастание» надставки), пружинка улья, мокрая грядка, силуэты мест.

/** born — «вырастание» (надставка); dropAt — новая постройка падает на место. */
export type ObjectView = { root: Container; skin: Sprite; dynamic: Graphics; key: string; born: number; dropAt: number | null; landed: boolean; wet?: Graphics; wetSoil?: Graphics }
/** Спрайт объекта: текстура и точка привязки (anchor) в координатах объекта 64×64. */
export type Skin = { texture: Texture; x: number; y: number; ax: number; ay: number }

/** Леток на спрайте улья, px объекта. */
export const ENTRANCE = { x: 32, y: 51 }
export const hiveSkin = (level: number): Skin => ({ texture: ART.hive[level - 1]!, x: 32, y: HIVE_BASE, ax: 0.5, ay: 1 })
export const EXTRACTOR_SKIN = (): Skin => ({ texture: ART.extractor, x: 32, y: 61, ax: 0.5, ay: 1 })
export const SHOP_SKIN = (): Skin => ({ texture: ART.shop, x: 32, y: 61, ax: 0.5, ay: 1 })
export const BUSH_SKIN = (variety: Variety = 'clover', seed = 0): Skin => ({ texture: ART.patches[variety][seed % ART.patches[variety].length]!, x: 0, y: 0, ax: 0, ay: 0 })

export const FALL_MS = 300
export const SETTLE_MS = 280
export const BUILT_LABEL: Record<BuildingType, string> = { hive: 'Новый улей!', flower: 'Новая грядка!', extractor: 'Медогонка готова!', shop: 'Лавка открыта!' }

export function syncObject(
  world: Container, views: Map<number, ObjectView>, o: GridObject,
  drawStatic: (g: Graphics) => void, drawDynamic: (g: Graphics) => void, key: string, nowMs: number, skin?: Skin,
): ObjectView {
  let view = views.get(o.id)
  if (!view) {
    const root = new Container()
    root.pivot.set(CELL, 2 * CELL) // масштаб «вырастания» — от середины основания
    const base = new Graphics()
    drawStatic(base)
    const sprite = new Sprite()
    const dynamic = new Graphics()
    root.addChild(base, sprite, dynamic)
    world.addChild(root)
    view = { root, skin: sprite, dynamic, key: '\0', born: nowMs - 1000, dropAt: null, landed: true }
    views.set(o.id, view)
  }
  view.root.position.set((o.x + 1) * CELL, (o.y + 2) * CELL)
  if (skin) {
    view.skin.texture = skin.texture
    view.skin.anchor.set(skin.ax, skin.ay)
    view.skin.position.set(skin.x, skin.y)
  }
  view.root.zIndex = (o.y + 2) * CELL // основание объекта 2×2
  if (view.key !== key) {
    view.key = key
    view.dynamic.clear()
    drawDynamic(view.dynamic)
  }
  return view
}

export function removeMissing<V>(world: Container, views: Map<number, V>, seen: Set<number>, nodeOf: (v: V) => Container) {
  for (const [id, view] of views) {
    if (seen.has(id)) continue
    const node = nodeOf(view)
    world.removeChild(node)
    node.destroy({ children: true })
    views.delete(id)
  }
}

/** Улей коротко пружинит, когда в него сдают нектар: 220 мс, от основания. */
export function squash(view: ObjectView, at: number | undefined, nowMs: number) {
  if (at === undefined) return
  const k = (nowMs - at) / 220
  if (k < 0 || k >= 1) return
  const w = Math.sin(k * Math.PI)
  view.root.scale.set(1 + 0.025 * w, 1 - 0.035 * w)
}

/** Полив виден на самой посадке: влажная земля под ней, лужицы и капли на листьях. */
export function drawWet(view: ObjectView, wetness: number) {
  if (!view.wet) {
    if (wetness <= 0) return
    view.wetSoil = new Graphics()
    view.root.addChildAt(view.wetSoil, view.root.getChildIndex(view.skin))
    view.wet = new Graphics()
    view.root.addChild(view.wet)
  }
  const soil = view.wetSoil!, leaves = view.wet
  soil.clear()
  leaves.clear()
  soil.visible = leaves.visible = wetness > 0
  if (wetness <= 0) return
  // Последние 15 секунд почва и капли постепенно подсыхают.
  soil.alpha = leaves.alpha = Math.min(1, wetness * CONFIG.waterDuration / 15)
  soil.ellipse(31, 51, 24, 5).fill({ color: 0x594d30, alpha: 0.45 })
  soil.poly([9, 52, 15, 51, 21, 53, 23, 55, 18, 56, 12, 55, 8, 54]).fill({ color: 0x69898a, alpha: 0.8 })
  soil.rect(12, 53, 5, 1).rect(42, 52, 3, 1).fill(0xa5c3be)
  // Небольшие капли — часть спрайта, без значка, медальона и шкалы поверх карты.
  for (const [x, y] of [[12, 37], [30, 44], [48, 36]]) {
    leaves.rect(x!, y!, 1, 1).rect(x! - 1, y! + 1, 3, 2).fill(0x79b8bd)
    leaves.rect(x!, y! + 1, 1, 1).fill(0xd2e9dc)
  }
}

/** Падение сверху с ускорением, затем «пружинка»: сплющилась, подпрыгнула, встала. */
export function dropIn(view: ObjectView, t: number) {
  if (t < FALL_MS) {
    const k = t / FALL_MS
    view.root.position.y -= Math.round(60 * (1 - k * k))
    view.root.scale.set(0.92, 1.08)
    return
  }
  const q = (t - FALL_MS) / SETTLE_MS
  const sy = 1 - 0.2 * Math.sin(q * Math.PI * 2) * (1 - q)
  view.root.scale.set(2 - sy, sy)
}

/** Постройка «вырастает»: 0.6 → 1.08 → 1 за 350 мс, от основания. */
export function popIn(view: ObjectView, nowMs: number) {
  const k = (nowMs - view.born) / 350
  if (k >= 1) {
    if (view.root.scale.x !== 1) view.root.scale.set(1)
    return
  }
  const s = k < 0.7 ? 0.6 + (k / 0.7) * 0.48 : 1.08 - ((k - 0.7) / 0.3) * 0.08
  view.root.scale.set(s)
}

// ── силуэты будущих построек на свободных местах ─────────────────────────────

const STATIC_DRAW: Record<BuildingType, (g: Graphics) => void> = {
  hive: (g) => {
    drawHive(g)
    const lvl = CONFIG.hiveLevels[0]!
    drawHiveBody(g, { level: 1, honey: 0, honeyCap: lvl.honey, nectar: 0, nectarCap: lvl.nectar, harvestable: false, focus: false })
  },
  flower: drawFlowerBed,
  extractor: drawExtractor,
  shop: drawShop,
}

export function drawGhost(type: BuildingType): Container {
  const g = new Graphics()
  STATIC_DRAW[type](g)
  const skin = { hive: hiveSkin(1), flower: BUSH_SKIN(), extractor: EXTRACTOR_SKIN(), shop: SHOP_SKIN() }[type]
  const sprite = new Sprite(skin.texture)
  sprite.anchor.set(skin.ax, skin.ay)
  sprite.position.set(skin.x, skin.y)
  const node = new Container()
  node.addChild(sprite, g)
  return node
}
