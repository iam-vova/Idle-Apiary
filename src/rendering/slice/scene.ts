import { Application, Assets, BlurFilter, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import type { GameState, GridObject, Point, BuildingType } from '../../game/model/state'
import { beeStateDuration } from '../../game/systems/simulation'
import { slotOf, freeSlots } from '../../game/world/slots'
import { anchorOf, PLATE, toWorld, type View } from './layout'
import valleyUrl from '../../assets/slice/valley.png'
import hiveUrl from '../../assets/slice/hive.png'
import flowersUrl from '../../assets/slice/flowers.png'
import shopUrl from '../../assets/slice/shop.png'
import beeUrl from '../../assets/slice/bees.png'

export interface SliceOverlay { placing: BuildingType | null; selected: number | null; effects: boolean }
export interface SliceCallbacks { select: (id: number) => void; build: (slot: string) => void; zoom: (value: number) => void }
const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

/** Alpha-frame trim only; source PNG remains untouched. Tiny alpha specks don't set the pivot. */
function trimmed(texture: Texture): Texture {
  const image = texture.source.resource as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = texture.source.pixelWidth; canvas.height = texture.source.pixelHeight
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let x0 = canvas.width, y0 = canvas.height, x1 = 0, y1 = 0
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    if (data[(y * canvas.width + x) * 4 + 3]! < 40) continue
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
  }
  if (x0 > x1 || y0 > y1) return texture
  return new Texture({ source: texture.source, frame: new Rectangle(x0, y0, x1 - x0 + 1, y1 - y0 + 1) })
}
function softTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!, grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,.65)'); grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64)
  return Texture.from(canvas)
}

export async function createSliceScene(host: HTMLElement, cb: SliceCallbacks) {
  const app = new Application()
  await app.init({ resizeTo: host, antialias: true, background: 0x344c34, resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true })
  host.appendChild(app.canvas)
  const raw = await Promise.all([valleyUrl, hiveUrl, flowersUrl, shopUrl, beeUrl].map(url => Assets.load<Texture>(url)))
  for (const texture of raw) texture.source.scaleMode = 'linear'
  const bg = raw[0]!, textures = { hive: trimmed(raw[1]!), flower: trimmed(raw[2]!), shop: trimmed(raw[3]!) }
  const world = new Container(), objects = new Container({ sortableChildren: true }), ghosts = new Container(), air = new Container()
  app.stage.addChild(world)
  const background = new Sprite(bg); background.width = PLATE.width; background.height = PLATE.height
  world.addChild(background)

  // All decorative effects are separate from the immutable background plate.
  const environment = new Container(), water = new Graphics(), waterMask = new Graphics()
  // Only the lower river; excludes cottage, meadow and bridge.
  waterMask.poly([0, 625, 160, 645, 215, 720, 300, 770, 450, 825, 660, 900, 850, 941, 0, 941]).fill(0xffffff)
  water.mask = waterMask
  environment.addChild(water, waterMask)
  const puffTexture = softTexture()
  const smoke = Array.from({ length: 10 }, () => { const s = new Sprite(puffTexture); s.anchor.set(.5); s.tint = 0xe0d8bb; environment.addChild(s); return s })
  const pollen = Array.from({ length: 22 }, (_, i) => { const s = new Sprite(puffTexture); s.anchor.set(.5); s.tint = i % 3 ? 0xffe5a1 : 0xfff7db; environment.addChild(s); return s })
  const cloud = new Graphics().ellipse(0, 0, 190, 65).fill({ color: 0x425244, alpha: .08 })
  cloud.filters = [new BlurFilter({ strength: 22, quality: 3 })]
  environment.addChild(cloud)
  world.addChild(environment, objects, ghosts, air)
  const frames = Array.from({ length: 12 }, (_, i) => new Texture({ source: raw[4]!.source, frame: new Rectangle((i % 4) * 362, Math.floor(i / 4) * 362, 362, 362) }))
  const bees = new Map<number, { sprite: Sprite; shadow: Graphics; p: Point; direction: number }>()
  const views = new Map<number, { sprite: Sprite; shadow: Graphics; ring: Graphics; water: Graphics; born: number; kind: string }>()
  let currentState: GameState | null = null, overlay: SliceOverlay = { selected: null, placing: null, effects: true }
  let view: View = { x: 0, y: 0, scale: 0 }, target = { ...view }, overview = true, lastMs = 0, dragging = false
  let down: Point | null = null, pointer: Point | null = null, ghostKey = ''
  const camera = () => {
    const min = Math.max(app.screen.width / PLATE.width, app.screen.height / PLATE.height)
    return { min, max: Math.max(min * 2.8, 1.7) }
  }
  const clamp = (v: View) => {
    v.scale = Math.max(camera().min, Math.min(camera().max, v.scale))
    v.x = Math.min(0, Math.max(app.screen.width - PLATE.width * v.scale, v.x))
    v.y = Math.min(0, Math.max(app.screen.height - PLATE.height * v.scale, v.y))
  }
  const reset = () => {
    const { min } = camera(); target = { scale: min, x: (app.screen.width - PLATE.width * min) / 2, y: (app.screen.height - PLATE.height * min) / 2 }; overview = true
  }
  reset()
  const pointOf = (o: GridObject) => { const slot = slotOf(o); return slot ? anchorOf(slot.id) : { x: 800, y: 500 } }
  const kindOf = (id: number) => currentState?.hives.some(h => h.id === id) ? 'hive' : currentState?.flowers.some(f => f.id === id) ? 'flower' : 'shop'
  function zoom(factor: number, at: Point = { x: app.screen.width / 2, y: app.screen.height / 2 }) {
    const p = toWorld(at, target), scale = Math.max(camera().min, Math.min(camera().max, target.scale * factor))
    target = { scale, x: at.x - p.x * scale, y: at.y - p.y * scale }; clamp(target); overview = false
  }
  function focus(id: number) {
    if (!currentState) return
    const all = [...currentState.hives, ...currentState.flowers, ...(currentState.shop ? [currentState.shop] : [])]
    const o = all.find(o => o.id === id); if (!o) return
    const p = pointOf(o), scale = Math.min(camera().max, camera().min * 1.55)
    target = { scale, x: app.screen.width * .5 - p.x * scale, y: app.screen.height * .56 - (p.y - 35) * scale }; clamp(target); overview = false
  }
  const local = (e: PointerEvent | WheelEvent) => { const r = app.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const onDown = (e: PointerEvent) => { if (e.button !== 0) return; down = local(e); pointer = down; dragging = false; app.canvas.setPointerCapture(e.pointerId) }
  const onMove = (e: PointerEvent) => {
    const p = local(e)
    if (down && pointer) {
      if (Math.hypot(p.x - down.x, p.y - down.y) > 5) dragging = true
      if (dragging) { target.x += p.x - pointer.x; target.y += p.y - pointer.y; clamp(target); overview = false }
    }
    pointer = p
    app.canvas.style.cursor = dragging ? 'grabbing' : overlay.placing ? 'crosshair' : 'grab'
  }
  const onUp = (e: PointerEvent) => {
    if (!down || !currentState) return
    const clicked = !dragging, p = toWorld(local(e), view); down = null; dragging = false
    if (!clicked) return
    if (overlay.placing) {
      const nearest = freeSlots(currentState, overlay.placing).map(s => ({ s, p: anchorOf(s.id) })).find(s => Math.hypot(p.x - s.p.x, p.y - s.p.y + 28) < 65)
      if (nearest) cb.build(nearest.s.id)
      return
    }
    const hit = [...views.entries()].filter(([, v]) => {
      const b = v.sprite.getBounds(); const screen = local(e)
      return screen.x >= b.x && screen.x <= b.x + b.width && screen.y >= b.y && screen.y <= b.y + b.height
    }).sort((a, b) => b[1].sprite.y - a[1].sprite.y)[0]
    if (hit) cb.select(hit[0])
  }
  const onWheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0012), local(e)) }
  const onCancel = () => { down = null; dragging = false }
  app.canvas.addEventListener('pointerdown', onDown); app.canvas.addEventListener('pointermove', onMove); app.canvas.addEventListener('pointerup', onUp)
  app.canvas.addEventListener('pointercancel', onCancel); app.canvas.addEventListener('wheel', onWheel, { passive: false })

  function render(state: GameState, now: number, ui: SliceOverlay) {
    if (currentState && currentState !== state) {
      for (const v of views.values()) { v.sprite.destroy(); v.shadow.destroy(); v.ring.destroy(); v.water.destroy() }
      views.clear()
      for (const b of bees.values()) { b.sprite.destroy(); b.shadow.destroy() }
      bees.clear(); ghostKey = '\0'
    }
    currentState = state; overlay = ui
    const dt = Math.min(.1, Math.max(0, (now - lastMs) / 1000)); lastMs = now
    if (overview) reset()
    clamp(target)
    if (!view.scale) view = { ...target }
    const smooth = 1 - Math.exp(-dt * 9)
    view = { x: view.x + (target.x - view.x) * smooth, y: view.y + (target.y - view.y) * smooth, scale: view.scale + (target.scale - view.scale) * smooth }
    clamp(view); world.position.set(view.x, view.y); world.scale.set(view.scale)
    cb.zoom(Math.round(view.scale / camera().min * 100))
    const all = [...state.hives, ...state.flowers, ...(state.shop ? [state.shop] : [])], seen = new Set(all.map(o => o.id))
    for (const o of all) {
      const kind = kindOf(o.id) as keyof typeof textures, p = pointOf(o)
      let v = views.get(o.id)
      if (!v) {
        const sprite = new Sprite(textures[kind]); sprite.anchor.set(.5, 1)
        const height = kind === 'shop' ? 165 : kind === 'hive' ? 128 : 95
        sprite.scale.set(height / sprite.texture.height)
        const shadow = new Graphics().ellipse(0, -2, kind === 'flower' ? 62 : 52, 12).fill({ color: 0x302a16, alpha: .22 })
        shadow.filters = [new BlurFilter({ strength: 3, quality: 2 })]
        const ring = new Graphics(), water = new Graphics()
        objects.addChild(shadow, sprite, water, ring)
        v = { sprite, shadow, ring, water, born: now, kind }; views.set(o.id, v)
      }
      v.sprite.position.set(p.x, p.y); v.sprite.zIndex = p.y
      v.shadow.position.set(p.x + 9, p.y + 2); v.shadow.zIndex = p.y - .1
      v.water.position.set(p.x, p.y); v.water.zIndex = p.y + .1
      v.ring.position.set(p.x, p.y); v.ring.zIndex = p.y + .2; v.ring.clear()
      const t = Math.min(1, (now - v.born) / 450), growth = 1 - Math.pow(1 - t, 3)
      v.sprite.alpha = .2 + .8 * growth
      v.sprite.y = p.y - (1 - growth) * 18
      if (ui.selected === o.id) v.ring.ellipse(0, 1, kind === 'flower' ? 67 : 57, 15).stroke({ color: 0xffe7a3, alpha: .85, width: 2 })
      v.water.clear()
      if (kind === 'flower' && state.flowers.find(f => f.id === o.id)!.water > 0) {
        v.water.ellipse(-25, -3, 18, 4).fill({ color: 0x86bdbb, alpha: .55 })
        for (let i = 0; i < 3; i++) v.water.circle(-38 + 30 * i, -25 - Math.sin(now / 500 + i) * 2, 1.5).fill(0xd1f0df)
      }
    }
    for (const [id, v] of views) if (!seen.has(id)) { v.sprite.destroy(); v.shadow.destroy(); v.ring.destroy(); v.water.destroy(); views.delete(id) }
    const key = (ui.placing ?? '') + (ui.placing ? freeSlots(state, ui.placing).map(s => s.id).join() : '')
    if (key !== ghostKey) {
      ghostKey = key
      for (const child of ghosts.removeChildren()) child.destroy()
      if (ui.placing && ui.placing !== 'extractor') for (const s of freeSlots(state, ui.placing)) {
        const ghost = new Sprite(textures[ui.placing]); ghost.anchor.set(.5, 1)
        ghost.height = ui.placing === 'hive' ? 128 : ui.placing === 'shop' ? 165 : 95; ghost.scale.x = ghost.scale.y
        const p = anchorOf(s.id); ghost.position.set(p.x, p.y); ghosts.addChild(ghost)
      }
    }
    ghosts.alpha = .3 + Math.sin(now / 400) * .08
    const extra = Math.min(.2, Math.max(0, now - state.lastUpdatedAt) / 1000)
    for (const bee of state.bees) {
      const hive = state.hives.find(h => h.id === bee.hiveId)!, flower = state.flowers.find(f => f.id === bee.targetFlowerId)
      const home = pointOf(hive), entrance = { x: home.x, y: home.y - 27 }
      let p = entrance, groundY = home.y
      if (flower && (bee.state === 'FlyingToFlower' || bee.state === 'Collecting')) {
        const bed = pointOf(flower), bloom = { x: bed.x + Math.sin(bee.id * 3) * 25, y: bed.y - 32 }
        if (bee.state === 'Collecting') { p = { x: bloom.x + Math.sin(now / 300 + bee.id) * 3, y: bloom.y }; groundY = bed.y }
        else {
          const k = Math.min(1, (bee.progress + extra) / beeStateDuration(bee, hive, flower))
          groundY = home.y + (bed.y - home.y) * k
          p = lerp(entrance, bloom, k); p.y -= Math.sin(k * Math.PI) * (16 + bee.id % 3 * 8)
        }
      } else if (bee.state === 'Returning' && bee.legFrom) {
        const source = state.flowers.find(f => f.x + 1 === bee.legFrom!.x && f.y + 1 === bee.legFrom!.y)
        const from = source ? pointOf(source) : home
        const k = Math.min(1, (bee.progress + extra) / beeStateDuration(bee, hive, undefined))
        groundY = from.y + (home.y - from.y) * k
        p = lerp({ x: from.x, y: from.y - 32 }, entrance, k); p.y -= Math.sin(k * Math.PI) * 25
      }
      let v = bees.get(bee.id)
      if (!v) { const sprite = new Sprite(frames[0]); sprite.anchor.set(.5); const shadow = new Graphics().ellipse(0, 0, 7, 2.5).fill({ color: 0x2d3519, alpha: .25 }); air.addChild(shadow, sprite); v = { sprite, shadow, p: { ...entrance }, direction: 1 }; bees.set(bee.id, v) }
      const dx = p.x - v.p.x
      v.p = lerp(v.p, p, Math.min(1, dt * 12))
      const row = bee.carryingNectar > 0 ? 2 : bee.id % 2
      v.sprite.texture = frames[row * 4 + Math.floor(now / 85 + bee.id) % 4]!
      v.sprite.width = 57; v.sprite.height = 57
      if (Math.abs(dx) > .2) v.direction = Math.sign(dx)
      v.sprite.scale.x = Math.abs(v.sprite.scale.x) * v.direction
      v.sprite.position.set(v.p.x, v.p.y - 4 + Math.sin(now / 170 + bee.id) * 2)
      v.shadow.position.set(v.p.x + 5, groundY + 2); v.shadow.alpha = bee.state === 'Collecting' ? .7 : .4
    }
    for (const [id, b] of bees) if (!state.bees.some(bee => bee.id === id)) { b.sprite.destroy(); b.shadow.destroy(); bees.delete(id) }
    environment.visible = ui.effects
    if (ui.effects) {
      const t = now / 1000
      water.clear()
      for (let i = 0; i < 26; i++) {
        const x = 120 + ((i * 71 + t * 11) % 650), y = 765 + i % 5 * 31 + Math.sin(t + i) * 5
        water.ellipse(x, y, 6 + i % 3 * 3, 1.1).stroke({ width: 1.3, color: 0xe0fbf3, alpha: .12 + Math.sin(t * 2 + i) ** 2 * .25 })
      }
      smoke.forEach((s, i) => { const life = (t * .16 + i / smoke.length) % 1; s.position.set(600 + Math.sin(life * 5 + i) * 15 + life * 22, 86 - life * 85); s.scale.set(.25 + life * .8); s.alpha = Math.sin(life * Math.PI) * .28 })
      pollen.forEach((s, i) => { s.position.set(450 + i * 43 % 800 + Math.sin(t * .3 + i) * 16, 330 + i * 73 % 400 - (t * 5 + i * 4) % 40); s.scale.set(.04 + (i % 3) * .012); s.alpha = .2 + Math.sin(t + i) ** 2 * .4 })
      cloud.position.set(500 + Math.sin(t * .035) * 450, 450 + Math.cos(t * .025) * 120)
    }
  }
  return { render, focus, zoom, overview: reset, destroy() {
    app.canvas.removeEventListener('pointerdown', onDown); app.canvas.removeEventListener('pointermove', onMove); app.canvas.removeEventListener('pointerup', onUp); app.canvas.removeEventListener('pointercancel', onCancel); app.canvas.removeEventListener('wheel', onWheel)
    app.destroy(true, { children: true }); puffTexture.destroy(true)
    for (const frame of frames) frame.destroy()
    for (const texture of Object.values(textures)) texture.destroy()
  }, app }
}
