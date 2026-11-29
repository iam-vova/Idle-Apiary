import { Application, Assets, BlurFilter, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js'
import type { GameState, GridObject, Point, BuildingType } from '../../game/model/state'
import { beeStateDuration } from '../../game/systems/simulation'
import { slotOf, freeSlots } from '../../game/world/slots'
import { anchorOf, PLATE, toWorld, type View } from './layout'
import valleyUrl from '../../assets/slice/valley-planned.png'
import hiveUrl from '../../assets/slice/hive.png'
import flowersUrl from '../../assets/slice/flowers.png'
import shopUrl from '../../assets/slice/shop.png'
import beeUrl from '../../assets/slice/bees-volume.png'
import boardUrl from '../../assets/slice/board.png'
import keeperUrl from '../../assets/slice/keeper-walk.png'
import buyerUrl from '../../assets/slice/buyer-walk.png'
import grassUrl from '../../assets/slice/groundcover-clean.png'
import { LANDMARKS } from '../../game/slice/map'
import { keeperStatus, type Actor, type Homestead } from '../../game/slice/homestead'

export interface SliceOverlay { placing: BuildingType | null; selected: number | null; effects: boolean; homestead?: Homestead }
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
  const raw = await Promise.all([valleyUrl, hiveUrl, flowersUrl, shopUrl, beeUrl, boardUrl, keeperUrl, buyerUrl, grassUrl].map(url => Assets.load<Texture>(url)))
  for (const texture of raw) texture.source.scaleMode = 'linear'
  const bg = raw[0]!, textures = { hive: trimmed(raw[1]!), flower: trimmed(raw[2]!), shop: trimmed(raw[3]!), board: trimmed(raw[5]!) }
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
  // Equal cells preserve alignment across wingbeat/walk phases.
  const sheet = (texture: Texture) => Array.from({ length: 4 }, (_, i) => new Texture({ source: texture.source, frame: new Rectangle(i * texture.width / 4, 0, texture.width / 4, texture.height) }))
  const frames = sheet(raw[4]!), keeperFrames = sheet(raw[6]!), buyerFrames = sheet(raw[7]!)
  const grassTexture = trimmed(raw[8]!)
  const makeActor = (texture: Texture) => {
    const sprite = new Sprite(texture); sprite.anchor.set(.5, .93)
    const shadow = new Graphics().ellipse(0, 0, 15, 4).fill({ color: 0x283219, alpha: .3 })
    shadow.filters = [new BlurFilter({ strength: 1.8 })]
    objects.addChild(shadow, sprite)
    return { sprite, shadow }
  }
  const keeperView = makeActor(keeperFrames[1]!), buyerView = makeActor(buyerFrames[1]!)
  const departingViews = new Map<number, ReturnType<typeof makeActor>>()
  // Screen-space status stays readable at any zoom; queue opens only on selection.
  const keeperHud = new Container(), keeperBubble = new Graphics()
  const keeperText = new Text({ text: '', style: { fontFamily: 'Nunito', fontSize: 11, fontWeight: '700', fill: 0xfff5d6, wordWrap: true, wordWrapWidth: 220, align: 'center' } })
  keeperText.anchor.set(.5); keeperHud.addChild(keeperBubble, keeperText); app.stage.addChild(keeperHud)
  let lastKeeperText = '', lastKeeperSelected = false
  const badge = new Text({ text: '!', style: { fontFamily: 'Nunito', fontSize: 22, fontWeight: '800', fill: 0xffe8a4, stroke: { color: 0x475a31, width: 5 } } }); badge.anchor.set(.5); air.addChild(badge)
  const parcel = new Text({ text: '⬡', style: { fontSize: 18, fill: 0xffd67c, stroke: { color: 0x775329, width: 4 } } }); parcel.anchor.set(.5); air.addChild(parcel)
  const bees = new Map<number, { sprite: Sprite; shadow: Graphics; p: Point; direction: number }>()
  const views = new Map<number, { sprite: Sprite; shadow: Container; ring: Graphics; water: Graphics; cover: Container; born: number; kind: string }>()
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
  const pointOf = (o: GridObject) => { if (o.id === -2 && overlay.homestead) return overlay.homestead.keeper.point; if (o.id === -1) return LANDMARKS.board; const slot = slotOf(o); return slot ? anchorOf(slot.id) : { x: 800, y: 500 } }
  const kindOf = (id: number) => id === -1 ? 'board' : currentState?.hives.some(h => h.id === id) ? 'hive' : currentState?.flowers.some(f => f.id === id) ? 'flower' : 'shop'
  function zoom(factor: number, at: Point = { x: app.screen.width / 2, y: app.screen.height / 2 }) {
    const p = toWorld(at, target), scale = Math.max(camera().min, Math.min(camera().max, target.scale * factor))
    target = { scale, x: at.x - p.x * scale, y: at.y - p.y * scale }; clamp(target); overview = false
  }
  function focus(id: number) {
    if (!currentState) return
    const all = [...currentState.hives, ...currentState.flowers, ...(currentState.shop ? [currentState.shop] : []), { id: -1, x: 0, y: 0 }, { id: -2, x: 0, y: 0 }]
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
    const screen = local(e), actorBounds = keeperView.sprite.getBounds(), labelBounds = keeperHud.getBounds()
    const inside = (b: { x: number; y: number; width: number; height: number }) => screen.x >= b.x && screen.x <= b.x + b.width && screen.y >= b.y && screen.y <= b.y + b.height
    if (overlay.homestead && (inside(actorBounds) || (keeperHud.visible && inside(labelBounds)))) { cb.select(-2); return }
    if (overlay.placing) {
      const offset = overlay.placing === 'shop' ? 85 : overlay.placing === 'hive' ? 40 : 24
      const nearest = freeSlots(currentState, overlay.placing).filter(s => !uiPending(s.id)).map(s => {
        const at = anchorOf(s.id)
        return { s, distance: Math.hypot(p.x - at.x, p.y - at.y + offset) }
      }).sort((a, b) => a.distance - b.distance)[0]
      if (nearest && nearest.distance < 55) cb.build(nearest.s.id)
      return
    }
    const hit = [...views.entries()].filter(([, v]) => {
      const b = v.sprite.getBounds(); const screen = local(e)
      return screen.x >= b.x && screen.x <= b.x + b.width && screen.y >= b.y && screen.y <= b.y + b.height
    }).sort((a, b) => b[1].sprite.y - a[1].sprite.y)[0]
    if (hit && (hit[0] !== -1 || overlay.homestead?.board)) cb.select(hit[0])
  }
  const onWheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0012), local(e)) }
  const onCancel = () => { down = null; dragging = false }
  app.canvas.addEventListener('pointerdown', onDown); app.canvas.addEventListener('pointermove', onMove); app.canvas.addEventListener('pointerup', onUp)
  app.canvas.addEventListener('pointercancel', onCancel); app.canvas.addEventListener('wheel', onWheel, { passive: false })

  const uiPending = (slot: string) => !!overlay.homestead && [...overlay.homestead.queue, ...(overlay.homestead.current ? [overlay.homestead.current] : [])].some(t => t.slot === slot)

  function render(state: GameState, now: number, ui: SliceOverlay) {
    if (currentState && currentState !== state) {
      for (const v of views.values()) { v.sprite.destroy(); v.shadow.destroy({ children: true }); v.ring.destroy(); v.water.destroy(); v.cover.destroy({ children: true }) }
      views.clear()
      for (const b of bees.values()) { b.sprite.destroy(); b.shadow.destroy() }
      bees.clear()
      for (const v of departingViews.values()) { v.sprite.destroy(); v.shadow.destroy() }
      departingViews.clear(); ghostKey = '\0'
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
    const all = [...state.hives, ...state.flowers, ...(state.shop ? [state.shop] : []), ...(ui.homestead?.board || ui.homestead?.current?.kind === 'board' || ui.homestead?.queue.some(t => t.kind === 'board') ? [{ id: -1, x: 0, y: 0 }] : [])], seen = new Set(all.map(o => o.id))
    for (const o of all) {
      const kind = kindOf(o.id) as keyof typeof textures, p = pointOf(o)
      let v = views.get(o.id)
      if (!v) {
        const sprite = new Sprite(textures[kind]); sprite.anchor.set(.5, 1)
        const height = kind === 'shop' ? 160 : kind === 'hive' ? 90 : kind === 'board' ? 109 : 52
        sprite.scale.set(height / sprite.texture.height)
        // Project the actual silhouette away from upper-left light; dense contact below feet.
        const shadow = new Container(), cast = new Sprite(textures[kind]); cast.anchor.set(.5, 1)
        cast.width = sprite.width; cast.height = height * .26; cast.skew.x = -.7; cast.rotation = -.12
        cast.position.set(13, 2); cast.tint = 0x27351c; cast.alpha = .24
        cast.filters = [new BlurFilter({ strength: 4, quality: 2 })]
        const contact = new Graphics().ellipse(0, -1, sprite.width * .38, 5).fill({ color: 0x302d16, alpha: .28 })
        for (const x of [-1, 1]) contact.ellipse(x * sprite.width * .29, -2, 8, 3).fill({ color: 0x252b15, alpha: .26 })
        contact.filters = [new BlurFilter({ strength: 1.5 })]; shadow.addChild(cast, contact)
        const ring = new Graphics(), water = new Graphics(), cover = new Container()
        const grass = new Sprite(grassTexture); grass.anchor.set(.5, 1); grass.width = kind === 'flower' ? 44 : 46; grass.scale.y = Math.abs(grass.scale.x)
        grass.position.set((o.id % 3 - 1) * 13, 4); grass.tint = 0xe2dfae; grass.alpha = .9; cover.addChild(grass)
        sprite.tint = [0xeee6c8, 0xf2e9cf, 0xe8e1c3][Math.abs(o.id) % 3]!
        objects.addChild(shadow, sprite, water, ring, cover)
        v = { sprite, shadow, ring, water, cover, born: now, kind }; views.set(o.id, v)
      }
      v.sprite.position.set(p.x, p.y); v.sprite.zIndex = p.y
      v.shadow.position.set(p.x + 9, p.y + 2); v.shadow.zIndex = -1000 + p.y
      v.cover.position.set(p.x, p.y); v.cover.zIndex = p.y + .3
      v.water.position.set(p.x, p.y); v.water.zIndex = p.y + .1
      v.ring.position.set(p.x, p.y); v.ring.zIndex = p.y + .2; v.ring.clear()
      const t = Math.min(1, (now - v.born) / 450), growth = 1 - Math.pow(1 - t, 3)
      const buildingBoard = o.id === -1 && !ui.homestead?.board
      v.sprite.alpha = buildingBoard ? .35 : .2 + .8 * growth
      v.shadow.alpha = v.cover.alpha = buildingBoard ? .2 : 1
      v.sprite.y = p.y - (1 - growth) * 18
      if (ui.selected === o.id) v.ring.ellipse(0, 1, kind === 'flower' ? 36 : kind === 'shop' ? 82 : 40, 15).stroke({ color: 0xffe7a3, alpha: .85, width: 2 })
      v.water.clear()
      if (kind === 'flower' && state.flowers.find(f => f.id === o.id)!.water > 0) {
        v.water.ellipse(-25, -3, 18, 4).fill({ color: 0x86bdbb, alpha: .55 })
        for (let i = 0; i < 3; i++) v.water.circle(-38 + 30 * i, -25 - Math.sin(now / 500 + i) * 2, 1.5).fill(0xd1f0df)
      }
    }
    for (const [id, v] of views) if (!seen.has(id)) { v.sprite.destroy(); v.shadow.destroy({ children: true }); v.ring.destroy(); v.water.destroy(); v.cover.destroy({ children: true }); views.delete(id) }
    const construction = [...(ui.homestead?.queue ?? []), ...(ui.homestead?.current ? [ui.homestead.current] : [])].filter(t => t.kind === 'build' && t.slot && t.building)
    const key = construction.map(t => t.slot).join() + (ui.placing ?? '') + (ui.placing ? freeSlots(state, ui.placing).filter(s => !uiPending(s.id)).map(s => s.id).join() : '')
    if (key !== ghostKey) {
      ghostKey = key
      for (const child of ghosts.removeChildren()) child.destroy()
      if (ui.placing && ui.placing !== 'extractor') for (const s of freeSlots(state, ui.placing).filter(s => !uiPending(s.id))) {
        const ghost = new Sprite(textures[ui.placing]); ghost.anchor.set(.5, 1)
        ghost.height = ui.placing === 'hive' ? 90 : ui.placing === 'shop' ? 160 : 52; ghost.scale.x = ghost.scale.y
        const p = anchorOf(s.id); ghost.position.set(p.x, p.y); ghosts.addChild(ghost)
      }
      for (const t of construction) {
        const kind = t.building! as 'hive' | 'flower' | 'shop'
        if (!textures[kind]) continue
        const ghost = new Sprite(textures[kind]); ghost.anchor.set(.5, 1)
        ghost.height = kind === 'hive' ? 90 : kind === 'shop' ? 160 : 52; ghost.scale.x = ghost.scale.y
        const p = anchorOf(t.slot!); ghost.position.set(p.x, p.y); ghosts.addChild(ghost)
      }
    }
    ghosts.alpha = .3 + Math.sin(now / 400) * .08
    const extra = Math.min(.2, Math.max(0, now - state.lastUpdatedAt) / 1000)
    for (const bee of state.bees) {
      const hive = state.hives.find(h => h.id === bee.hiveId)!, flower = state.flowers.find(f => f.id === bee.targetFlowerId)
      const home = pointOf(hive), entrance = { x: home.x, y: home.y - 27 }
      let p = entrance, groundY = home.y
      if (flower && (bee.state === 'FlyingToFlower' || bee.state === 'Collecting')) {
        const bed = pointOf(flower), bloom = { x: bed.x + Math.sin(bee.id * 3) * 18, y: bed.y - 32 }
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
      v.sprite.texture = frames[Math.floor(now / 75 + bee.id) % 4]!
      v.sprite.width = 32; v.sprite.height = 32 * frames[0]!.height / frames[0]!.width
      if (Math.abs(dx) > .2) v.direction = Math.sign(dx)
      v.sprite.scale.x = Math.abs(v.sprite.scale.x) * v.direction
      v.sprite.position.set(v.p.x, v.p.y - 4 + Math.sin(now / 170 + bee.id) * 2)
      v.shadow.position.set(v.p.x + 5, groundY + 2); v.shadow.alpha = bee.state === 'Collecting' ? .7 : .4
    }
    for (const [id, b] of bees) if (!state.bees.some(bee => bee.id === id)) { b.sprite.destroy(); b.shadow.destroy(); bees.delete(id) }
    const drawActor = (actor: Actor | null, v: typeof keeperView, frames: Texture[]) => {
      v.sprite.visible = v.shadow.visible = !!actor
      if (!actor) return
      v.sprite.texture = frames[actor.moving ? Math.floor(now / 145) % 4 : 1]!
      const height = 78; v.sprite.height = height; v.sprite.scale.x = Math.abs(v.sprite.scale.y) * actor.facing
      v.sprite.position.set(actor.point.x, actor.point.y); v.sprite.zIndex = actor.point.y
      v.shadow.position.set(actor.point.x + 4, actor.point.y); v.shadow.zIndex = -1000 + actor.point.y
    }
    drawActor(ui.homestead?.keeper ?? null, keeperView, keeperFrames)
    drawActor(ui.homestead?.buyer ?? null, buyerView, buyerFrames)
    const departing = ui.homestead?.departing ?? [], departedIds = new Set(departing.map(b => b.id))
    for (const b of departing) {
      let v = departingViews.get(b.id)
      if (!v) { v = makeActor(buyerFrames[1]!); departingViews.set(b.id, v) }
      drawActor(b.actor, v, buyerFrames)
    }
    for (const [id, v] of departingViews) if (!departedIds.has(id)) { v.sprite.destroy(); v.shadow.destroy(); departingViews.delete(id) }
    const keeper = ui.homestead?.keeper
    const status = ui.homestead ? (ui.homestead.current || ui.homestead.phase === 'arriving' || ui.homestead.phase === 'waiting' ? keeperStatus(ui.homestead) : 'Пасечник') + (ui.homestead.queue.length ? ` · +${ui.homestead.queue.length}` : '') : ''
    if (status !== lastKeeperText || (ui.selected === -2) !== lastKeeperSelected) {
      keeperText.text = status; lastKeeperText = status; lastKeeperSelected = ui.selected === -2
      const w = keeperText.width + 18, h = keeperText.height + 12
      keeperBubble.clear().roundRect(-w / 2, -h / 2, w, h, 6).fill({ color: 0x3b4d2e, alpha: .94 }).stroke({ color: ui.selected === -2 ? 0xffdf8b : 0xb2bc86, width: ui.selected === -2 ? 2 : 1 })
    }
    if (keeper) {
      const x = keeper.point.x * view.scale + view.x, y = (keeper.point.y - 72) * view.scale + view.y - 15
      keeperHud.position.set(Math.max(keeperText.width / 2 + 12, Math.min(app.screen.width - keeperText.width / 2 - 12, x)), Math.max(18, y))
      keeperHud.visible = x > -20 && x < app.screen.width + 20 && y > -40 && y < app.screen.height
    } else keeperHud.visible = false
    badge.visible = !!ui.homestead?.board && ui.homestead.unread && !state.orders.active
    badge.position.set(LANDMARKS.board.x, LANDMARKS.board.y - 124 + Math.sin(now / 350) * 2)
    badge.rotation = Math.sin(now / 470) * .10
    parcel.visible = !!ui.homestead && ['packing', 'arriving', 'waiting', 'handover'].includes(ui.homestead.phase)
    if (ui.homestead) {
      const p = ['packing', 'handover'].includes(ui.homestead.phase) ? ui.homestead.keeper.point : ui.homestead.deliveryPoint ?? ui.homestead.keeper.point
      parcel.position.set(p.x + 13, p.y - 26)
    }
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
    for (const frame of [...frames, ...keeperFrames, ...buyerFrames]) frame.destroy()
    grassTexture.destroy()
    for (const texture of Object.values(textures)) texture.destroy()
  }, app }
}
