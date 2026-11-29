import movableHiveUrl from '../../assets/blender/buildings/hive-pilot.png'
import movableShadowUrl from '../../assets/blender/buildings/hive-shadow-pilot.png'
import gardenUrl from '../../assets/blender/garden-scene.png'
import atlasUrl from '../../assets/blender/bee-atlas.png'
import legacyAtlasInfo from '../../assets/blender/bee-atlas.json'
import hiveUrl from '../../assets/blender/hive-mask.png'
import flowerUrl from '../../assets/blender/flower-mask.png'
import { CAMERA, FLIGHT_SECONDS, flightPose, project, wingFrame, ENTRANCE, type CameraFrame, type Point3, type FlightPhase, FLOWER } from './flight'
import type { GameState } from '../../game/model/state'
import { productionBeePose, syncBeeVisualRoutes, type BeeVisualRoute } from './production'
import { availableLayerPack, type LayerKind } from './layers'
import { availableValleyPack, point3, valleyCamera } from './valley'
import { availableFarmPack, farmGeometry, farmStartView } from './farm'
import { availableStandaloneBoard, boardPlacement } from './board'
import { FrameInvalidation } from './frame-cache'
import { BOARD_SITE, HIVE_SITE, hiveEntrance, secondHive, type FarmInteraction, type SceneSelection } from './farm-layout'

export type SceneKind = 'farm' | 'valley' | 'garden'

export interface PilotOptions { playing: boolean; fps: 24 | 48; count: 1 | 3; route: boolean; showHive?: boolean; showFlower?: boolean; showBoard?: boolean; showWater?: boolean }
export interface PilotStatus { phase: FlightPhase; seconds: number }
const load = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error('Не удалось загрузить ассеты теста полёта.'))
  image.src = url
})

export async function createBlenderScene(host: HTMLElement, initial: PilotOptions, onStatus: (status: PilotStatus) => void, onSelect?: (selection: SceneSelection) => void, sceneKind: SceneKind = 'farm') {
  const [garden, legacyAtlas, hiveMask, flowerMask, movableHive, movableShadow] = sceneKind === 'farm' ? [new Image(), new Image(), new Image(), new Image(), new Image(), new Image()] as const : await Promise.all([load(gardenUrl), load(atlasUrl), load(hiveUrl), load(flowerUrl), load(movableHiveUrl), load(movableShadowUrl)])
  let atlas = legacyAtlas, atlasInfo = legacyAtlasInfo
  let frame: CameraFrame = CAMERA, entrance = ENTRANCE
  let water: HTMLImageElement[] = [], isValley = false
  let layers: { ground: HTMLImageElement; objects: { kind: LayerKind; image: HTMLImageElement; shadow: HTMLImageElement; offset: { x: number; y: number }; size?: { width: number; height: number } }[] } | null = null
  let layerWarning = ''
  let farm: ReturnType<typeof farmGeometry> | null = null
  let farmExtra: { image: HTMLImageElement; shadow: HTMLImageElement } | null = null
  if (sceneKind === 'farm') {
    const pack = availableFarmPack()
    if (!pack) throw new Error('Комплект первой главы не установлен.')
    const [ground, waters, objects, bee] = await Promise.all([
      load(pack.ground), Promise.all(pack.water.map(load)),
      Promise.all(pack.objects.map(async obj => ({ ...obj, image: await load(obj.image), shadow: await load(obj.shadow) }))), load(pack.atlas),
    ])
    frame = valleyCamera(pack.manifest)
    if ([ground, ...waters, ...objects.flatMap(o => [o.image, o.shadow])].some(image => image.width !== frame.width || image.height !== frame.height) || bee.width !== 768 || bee.height !== 768) throw new Error('Размеры PNG первой главы не совпадают с манифестом.')
    farm = farmGeometry(pack.manifest); farmExtra = objects.find(o => o.id === 'hive_2')!
    layers = { ground, objects: objects.filter(o => o.id !== 'hive_2') }; water = waters; atlas = bee
    atlasInfo = { ...legacyAtlasInfo, ...pack.manifest.bee }; entrance = farm.entrances[0]!
    if (!layers.objects.some(o => o.kind === 'board')) {
      const board = availableStandaloneBoard()
      if (board) layers.objects.push({ kind: 'board', image: await load(board.image), shadow: await load(board.shadow), ...boardPlacement(board.anchor, farm.board, frame) })
    }
  }
  if (sceneKind === 'valley') try {
    const pack = availableValleyPack()
    if (!pack) throw new Error('Комплект долины не установлен. Открыта проверочная поляна.')
    const [ground, waters, objects, bee] = await Promise.all([
      load(pack.ground), Promise.all(pack.water.map(load)),
      Promise.all(pack.objects.map(async obj => ({ kind: obj.kind, image: await load(obj.image), shadow: await load(obj.shadow), offset: obj.offset }))), load(pack.atlas),
    ])
    const nextFrame = valleyCamera(pack.manifest)
    if ([ground, ...waters, ...objects.flatMap(o => [o.image, o.shadow])].some(image => image.width !== nextFrame.width || image.height !== nextFrame.height) || bee.width !== 768 || bee.height !== 768) throw new Error('Размеры PNG долины не совпадают с манифестом.')
    layers = { ground, objects }; water = waters; frame = nextFrame; atlas = bee
    atlasInfo = { ...legacyAtlasInfo, ...pack.manifest.bee }
    entrance = point3(pack.manifest.points.hive_entrance!.world)
    isValley = true
  } catch (error) { layerWarning = error instanceof Error ? error.message : String(error) }
  if (!layers) try {
    const pack = availableLayerPack()
    if (pack) {
      const ground = await load(pack.ground)
      const objects = await Promise.all(pack.objects.map(async obj => ({ kind: obj.kind, image: await load(obj.image), shadow: await load(obj.shadow), offset: obj.offset })))
      if ([ground, ...objects.flatMap(o => [o.image, o.shadow])].some(image => image.width !== CAMERA.width || image.height !== CAMERA.height)) throw new Error('Размеры PNG слоёв не совпадают с общей камерой.')
      layers = { ground, objects }
    }
  } catch (error) { layerWarning ||= error instanceof Error ? error.message : String(error) }
  const projectPoint = (p: Point3) => project(p, frame)
  const demoPose = (time: number) => flightPose(time, entrance, farm?.target ?? FLOWER, farm?.departures[0])
  const [fw, fh] = atlasInfo.frame as [number, number]
  if (atlas.width !== fw * 8 || atlas.height !== fh * 8) throw new Error('Размер атласа пчелы не совпадает с описанием.')
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-label', 'Пчела летает от улья к цветнику и возвращается. Колесо — приближение, перетаскивание — перемещение.')
  canvas.setAttribute('role', 'img')
  const backgroundCanvas = document.createElement('canvas')
  backgroundCanvas.setAttribute('aria-hidden', 'true')
  backgroundCanvas.style.pointerEvents = 'none'
  for (const surface of [backgroundCanvas, canvas]) Object.assign(surface.style, { position: 'absolute', left: '0', top: '0' })
  const backgroundCtx = backgroundCanvas.getContext('2d')!
  const staticCanvas = document.createElement('canvas')
  staticCanvas.width = frame.width; staticCanvas.height = frame.height
  const staticCtx = staticCanvas.getContext('2d')!
  const invalidation = new FrameInvalidation()
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Браузер не поддерживает Canvas 2D.')
  const maskSize = 2.75 * frame.width / frame.ortho
  const maskPivotY = .5 + .78 * Math.cos(frame.elevation) / 2.75
  function hitMask(kind: LayerKind, mask: HTMLImageElement, x: number, y: number, renderWidth: number, renderHeight: number) {
    const buffer = document.createElement('canvas'); buffer.width = mask.width; buffer.height = mask.height
    const context = buffer.getContext('2d', { willReadFrequently: true })!
    context.drawImage(mask, 0, 0)
    const rgba = context.getImageData(0, 0, mask.width, mask.height).data
    const alpha = new Uint8Array(mask.width * mask.height)
    let minX = mask.width, minY = mask.height, maxX = -1, maxY = -1
    for (let i = 0; i < alpha.length; i++) {
      const a = rgba[i * 4 + 3]!; alpha[i] = a
      if (a) { const px = i % mask.width, py = Math.floor(i / mask.width); minX = Math.min(minX, px); minY = Math.min(minY, py); maxX = Math.max(maxX, px); maxY = Math.max(maxY, py) }
    }
    buffer.width = buffer.height = 1
    return { kind, image: mask, width: mask.width, height: mask.height, x, y, renderWidth, renderHeight, alpha, crop: { x: minX, y: minY, width: Math.max(0, maxX - minX + 1), height: Math.max(0, maxY - minY + 1) } }
  }
  const hitMasks = ([['hive', hiveMask, { x: 0, y: 0, z: 0 }], ['flower', flowerMask, { x: 1.95, y: -.30, z: 0 }]] as const).map(([kind, fallback, position]) => {
    const mask = layers?.objects.find(o => o.kind === kind)?.image ?? fallback
    const p = projectPoint(position)
    return hitMask(kind, mask, layers ? 0 : p.x - maskSize / 2, layers ? 0 : p.y - maskSize * maskPivotY, layers ? frame.width : maskSize, layers ? frame.height : maskSize)
  })
  const boardLayer = layers?.objects.find(o => o.kind === 'board')
  const boardImage = boardLayer?.image
  if (boardLayer) hitMasks.push(hitMask('board', boardLayer.image, boardLayer.offset.x, boardLayer.offset.y, boardLayer.size?.width ?? frame.width, boardLayer.size?.height ?? frame.height))
  const siteWorld = farm?.second ?? (isValley ? HIVE_SITE.position : { x: -.75, y: -1.6, z: 0 })
  const site = projectPoint(siteWorld)
  const movableSize = 2.75 * frame.width / frame.ortho
  const extraImage = farmExtra?.image ?? movableHive, extraShadow = farmExtra?.shadow ?? movableShadow
  const extraMask = farmExtra ? hitMask('hive', extraImage, 0, 0, frame.width, frame.height) : hitMask('hive', extraImage, site.x - movableSize / 2, site.y - movableSize * maskPivotY, movableSize, movableSize)
  host.append(backgroundCanvas, canvas)
  let options = { ...initial }, seconds = 1.6, previous: number | null = null, lastStatus = -1, disposed = false, raf = 0
  let production: GameState | null = null, interpolation = 0, productionRevision = -1
  const beeRoutes = new Map<number, BeeVisualRoute>()
  let interaction: FarmInteraction = { selection: null, building: false, siteChosen: false }
  const extraHive = () => secondHive(production)
  function drawMovable(context: CanvasRenderingContext2D, image: HTMLImageElement) {
    if (!farm) context.drawImage(image, extraMask.x, extraMask.y, extraMask.renderWidth, extraMask.renderHeight)
    else if (image === extraShadow) context.drawImage(image, 0, 0)
    else { const c = extraMask.crop; context.drawImage(image, c.x, c.y, c.width, c.height, c.x, c.y, c.width, c.height) }
  }
  const boardMask = hitMasks.find(o => o.kind === 'board')
  const constructionSite = () => interaction.buildKind === 'board' && farm ? projectPoint(farm.board) : site
  const constructionMask = () => interaction.buildKind === 'board' ? boardMask : extraMask
  function drawGhost(context: CanvasRenderingContext2D, mask: typeof extraMask) {
    const c = mask.crop
    context.drawImage(mask.image, c.x, c.y, c.width, c.height, mask.x + c.x / mask.width * mask.renderWidth, mask.y + c.y / mask.height * mask.renderHeight, c.width / mask.width * mask.renderWidth, c.height / mask.height * mask.renderHeight)
  }
  function drawConstructionSite() {
    const p = constructionSite(), radius = frame.width / frame.ortho * .66
    coverActor(p.x - radius, p.y - radius * .4, radius * 2, radius * .8)
    ctx!.save(); ctx!.strokeStyle = '#f4c566'; ctx!.fillStyle = 'rgba(244,197,102,.12)'; ctx!.lineWidth = 2 / camera.scale
    ctx!.setLineDash([6 / camera.scale, 5 / camera.scale])
    ctx!.beginPath(); ctx!.ellipse(p.x, p.y, radius, radius * .34, 0, 0, Math.PI * 2); ctx!.fill(); ctx!.stroke(); ctx!.restore()
  }
  const visible = (kind: LayerKind) => kind === 'board' ? (production ? interaction.boardOwned === true : options.showBoard === true) : !layers || (kind === 'hive' ? options.showHive !== false : options.showFlower !== false)
  let width = 1, height = 1, fit = 1, zoom = 1
  let paintedBounds: { x: number; y: number; width: number; height: number } | null = null
  function coverActor(x: number, y: number, w: number, h: number) {
    const left = Math.max(0, Math.floor(camera.x + x * camera.scale) - 3)
    const top = Math.max(0, Math.floor(camera.y + y * camera.scale) - 3)
    const right = Math.min(width, Math.ceil(camera.x + (x + w) * camera.scale) + 3)
    const bottom = Math.min(height, Math.ceil(camera.y + (y + h) * camera.scale) + 3)
    if (right <= left || bottom <= top) return
    if (!paintedBounds) paintedBounds = { x: left, y: top, width: right - left, height: bottom - top }
    else {
      const r = Math.max(paintedBounds.x + paintedBounds.width, right), b = Math.max(paintedBounds.y + paintedBounds.height, bottom)
      paintedBounds.x = Math.min(paintedBounds.x, left); paintedBounds.y = Math.min(paintedBounds.y, top)
      paintedBounds.width = r - paintedBounds.x; paintedBounds.height = b - paintedBounds.y
    }
  }
  let camera = { x: 0, y: 0, scale: 1 }, target = { ...camera }, startView = !!farm
  let pointer: { x: number; y: number; startX: number; startY: number; moved: boolean } | null = null
  function clampCamera() {
    target.x = frame.width * target.scale <= width ? (width - frame.width * target.scale) / 2 : Math.min(0, Math.max(width - frame.width * target.scale, target.x))
    target.y = frame.height * target.scale <= height ? (height - frame.height * target.scale) / 2 : Math.min(0, Math.max(height - frame.height * target.scale, target.y))
  }
  function resetCamera() {
    startView = false; zoom = 1
    target = { scale: fit, x: (width - frame.width * fit) / 2, y: (height - frame.height * fit) / 2 }
  }
  function startCamera() {
    if (!farm) { resetCamera(); return }
    startView = true
    target = farmStartView(farm.startRect, width, height, frame)
    zoom = target.scale / fit; clampCamera()
  }
  function resize() {
    width = host.clientWidth; height = host.clientHeight
    const dpr = Math.min(devicePixelRatio || 1, 2)
    for (const surface of [backgroundCanvas, canvas]) {
      surface.width = Math.round(width * dpr); surface.height = Math.round(height * dpr)
      surface.style.width = `${width}px`; surface.style.height = `${height}px`
    }
    paintedBounds = null; invalidation.invalidateView()
    fit = Math.min(width / frame.width, height / frame.height)
    if (startView) startCamera(); else resetCamera(); camera = { ...target }
  }
  function changeZoom(value: number, x = width / 2, y = height / 2) {
    const world = { x: (x - target.x) / target.scale, y: (y - target.y) / target.scale }
    zoom = Math.max(1, Math.min(3, value))
    target.scale = fit * zoom
    target.x = x - world.x * target.scale; target.y = y - world.y * target.scale
    clampCamera()
  }
  const wheel = (event: WheelEvent) => {
    event.preventDefault()
    const rect = canvas.getBoundingClientRect()
    changeZoom(zoom * Math.exp(-event.deltaY * .0015), event.clientX - rect.left, event.clientY - rect.top)
  }
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return
    pointer = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false }; canvas.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent) => {
    if (!pointer) return
    target.x += event.clientX - pointer.x; target.y += event.clientY - pointer.y
    pointer.moved ||= Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 5
    pointer.x = event.clientX; pointer.y = event.clientY; clampCamera()
  }
  const cancel = () => { pointer = null }
  const up = (event: PointerEvent) => {
    if (pointer && !pointer.moved && onSelect) {
      const rect = canvas.getBoundingClientRect()
      const x = (event.clientX - rect.left - camera.x) / camera.scale, y = (event.clientY - rect.top - camera.y) / camera.scale
      const extra = extraHive()
      if (interaction.building && (interaction.buildKind === 'board' ? !interaction.boardOwned && !interaction.boardPending : !extra)) {
        const site = constructionSite()
        const dx = (x - site.x) / (frame.width / frame.ortho * .8), dy = (y - site.y) / (frame.width / frame.ortho * .5)
        if (dx * dx + dy * dy <= 1) { onSelect({ kind: 'site', slotId: interaction.buildKind === 'board' ? BOARD_SITE : HIVE_SITE.slotId }); pointer = null; return }
      }
      for (const mask of [...(extra ? [extraMask] : []), ...hitMasks].reverse()) {
        if (!visible(mask.kind)) continue
        const px = Math.floor((x - mask.x) / mask.renderWidth * mask.width), py = Math.floor((y - mask.y) / mask.renderHeight * mask.height)
        if (px >= 0 && py >= 0 && px < mask.width && py < mask.height && mask.alpha[py * mask.width + px]! > 30) { if (mask === extraMask && extra) onSelect({ kind: 'hive', id: extra.id }); else if (mask.kind === 'board') onSelect({ kind: 'board' }); else { const id = mask.kind === 'hive' ? production?.hives[0]?.id : production?.flowers[0]?.id; if (id !== undefined) onSelect({ kind: mask.kind, id }) }; break }
      }
    }
    pointer = null
  }
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel); canvas.addEventListener('lostpointercapture', cancel)
  const observer = new ResizeObserver(resize); observer.observe(host); resize()
  const visibility = () => { previous = null; invalidation.invalidateView() }
  document.addEventListener('visibilitychange', visibility)
  function report(force = false) {
    if (force || Math.abs(seconds - lastStatus) >= .1) {
      lastStatus = seconds
      onStatus({ phase: demoPose(seconds).phase, seconds: ((seconds % FLIGHT_SECONDS) + FLIGHT_SECONDS) % FLIGHT_SECONDS })
    }
  }
  let metricStarted = performance.now(), metricCpu = 0, metricFrames = 0, metricSlow = 0, staticBuilds = 0, backgroundPaints = 0, paintedFrames = 0
  function metrics(now: number) {
    if (now - metricStarted >= 1500) {
      canvas.dataset.renderStats = JSON.stringify({ fps: metricFrames * 1000 / (now - metricStarted), cpuMs: metricFrames ? metricCpu / metricFrames : 0, slowFrames: metricSlow, staticBuilds, backgroundPaints, paintedFrames, scene: farm ? 'farm' : isValley ? 'valley' : 'garden' })
      metricStarted = now; metricCpu = metricFrames = metricSlow = 0
    }
  }
  function paint(now: number) {
    if (disposed) return
    raf = requestAnimationFrame(paint)
    if (document.hidden) { previous = null; return }
    const cpuStarted = performance.now()
    const dt = previous === null ? 0 : Math.max(0, (now - previous) / 1000)
    previous = now
    if (options.playing && !document.hidden) seconds += dt
    const blend = 1 - Math.exp(-dt * 12)
    let cameraMoving = false
    for (const key of ['x', 'y', 'scale'] as const) {
      const gap = target[key] - camera[key], weight = key === 'scale' ? frame.width : 1
      if (gap !== 0) { cameraMoving = true; camera[key] = Math.abs(gap) * weight < .01 ? target[key] : camera[key] + gap * blend }
    }
    const staticKey = [visible('hive'), visible('flower'), visible('board'), options.showWater !== false, extraHive()?.id ?? '-'].join(',')
    const plan = invalidation.plan(staticKey, cameraMoving, options.playing)
    if (!plan.actors) { metrics(now); return }
    const dpr = Math.min(devicePixelRatio || 1, 2)
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    // Only clear pixels painted by the preceding actors frame, including antialiased edges.
    if (paintedBounds) ctx!.clearRect(paintedBounds.x, paintedBounds.y, paintedBounds.width, paintedBounds.height)
    paintedBounds = null
    ctx!.translate(camera.x, camera.y); ctx!.scale(camera.scale, camera.scale)
    ctx!.imageSmoothingEnabled = true; ctx!.imageSmoothingQuality = 'high'
    if (plan.rebuildStatic) {
      staticCtx.clearRect(0, 0, frame.width, frame.height)
      staticCtx.drawImage(layers?.ground ?? garden, 0, 0, frame.width, frame.height)
      if (options.showWater !== false) for (const image of water) staticCtx.drawImage(image, 0, 0, frame.width, frame.height)
      if (extraHive()) drawMovable(staticCtx, extraShadow)
      if (layers) {
        for (const obj of layers.objects) if (visible(obj.kind)) staticCtx.drawImage(obj.shadow, obj.offset.x, obj.offset.y, obj.size?.width ?? frame.width, obj.size?.height ?? frame.height)
        if (extraHive()) drawMovable(staticCtx, extraImage)
        for (const obj of layers.objects) if (obj.kind !== 'board' && visible(obj.kind)) staticCtx.drawImage(obj.image, obj.offset.x, obj.offset.y, obj.size?.width ?? frame.width, obj.size?.height ?? frame.height)
      }
      staticBuilds++
    }
    if (plan.background) {
      backgroundCtx.setTransform(dpr, 0, 0, dpr, 0, 0); backgroundCtx.clearRect(0, 0, width, height)
      backgroundCtx.translate(camera.x, camera.y); backgroundCtx.scale(camera.scale, camera.scale)
      backgroundCtx.imageSmoothingEnabled = true; backgroundCtx.imageSmoothingQuality = 'high'
      backgroundCtx.drawImage(staticCanvas, 0, 0); backgroundPaints++
    }
    const extra = extraHive()
    const buildPreview = interaction.building && (interaction.buildKind === 'board' ? !interaction.boardOwned && !interaction.boardPending : !extra)
    const previewMask = constructionMask()
    if (buildPreview && previewMask) {
      drawConstructionSite()
      const c = previewMask.crop
      coverActor(previewMask.x + c.x / previewMask.width * previewMask.renderWidth, previewMask.y + c.y / previewMask.height * previewMask.renderHeight, c.width / previewMask.width * previewMask.renderWidth, c.height / previewMask.height * previewMask.renderHeight)
      ctx!.save(); ctx!.globalAlpha = interaction.siteChosen ? .55 : .28; drawGhost(ctx!, previewMask); ctx!.restore()
    }
    if (interaction.boardPending && !interaction.boardOwned && boardMask) {
      const c = boardMask.crop
      coverActor(boardMask.x + c.x / boardMask.width * boardMask.renderWidth, boardMask.y + c.y / boardMask.height * boardMask.renderHeight, c.width / boardMask.width * boardMask.renderWidth, c.height / boardMask.height * boardMask.renderHeight)
      ctx!.save(); ctx!.globalAlpha = .45; drawGhost(ctx!, boardMask); ctx!.restore()
    }
    if (options.route) {
      ctx!.save(); ctx!.strokeStyle = '#fff4bc'; ctx!.lineWidth = 1.5 / camera.scale; ctx!.setLineDash([5 / camera.scale, 6 / camera.scale]); ctx!.beginPath()
      for (let i = 0; i <= 80; i++) {
        const p = projectPoint(demoPose(.8 + 3.5 * i / 80).position)
        coverActor(p.x, p.y, 0, 0)
        if (i === 0) ctx!.moveTo(p.x, p.y); else ctx!.lineTo(p.x, p.y)
      }
      ctx!.stroke(); ctx!.restore()
    }
    if (production) syncBeeVisualRoutes(production, beeRoutes)
    const poses = production ? production.bees.flatMap(bee => {
      const hive = production!.hives.find(h => h.id === bee.hiveId)
      if (!hive) return []
      const flower = production!.flowers.find(f => f.id === bee.targetFlowerId)
      const hiveIndex = hive.id === extra?.id ? 1 : 0
      const start = farm ? farm.entrances[hiveIndex]! : hiveEntrance(hive, entrance, siteWorld)
      const departure = farm ? farm.departures[hiveIndex] : hiveIndex === 1 ? { x: siteWorld.x + 1.35, y: siteWorld.y - .7, z: 1.05 } : undefined
      return [{ pose: productionBeePose(bee, hive, flower, interpolation, beeRoutes.get(bee.id), start, departure, farm?.pickingPoints, farm?.target), i: bee.id }]
    }) : Array.from({ length: options.count }, (_, i) => ({ pose: demoPose(seconds + i * 3.65), i }))
    // All airborne actors remain in front of the hive and above the lavender's tips.
    for (const { pose, i } of poses.sort((a, b) => (a.pose.position.x - a.pose.position.y) - (b.pose.position.x - b.pose.position.y))) {
      if (pose.opacity === 0) continue
      const p = projectPoint(pose.position)
      const size = fw * (frame.width / frame.ortho) / atlasInfo.pixels_per_meter
      const wing = wingFrame(seconds, options.fps, i * 2)
      coverActor(p.x - size * atlasInfo.pivot[0]! / fw, p.y - size * atlasInfo.pivot[1]! / fh, size, size)
      ctx!.save(); ctx!.globalAlpha = pose.opacity
      ctx!.drawImage(atlas, wing * fw, pose.direction * fh, fw, fh, p.x - size * atlasInfo.pivot[0]! / fw, p.y - size * atlasInfo.pivot[1]! / fh, size, size)
      ctx!.restore()
    }
    // The pilot board stands in front of the demonstrated flight corridor, so its alpha
    // occludes passing bees. This is a fixed layout, not a general depth/navigation system.
    const foreground = hitMasks.find(mask => mask.kind === 'board')
    if (foreground && visible('board') && foreground.crop.width > 0) {
      const c = foreground.crop
      coverActor(foreground.x + c.x / foreground.width * foreground.renderWidth, foreground.y + c.y / foreground.height * foreground.renderHeight,
        c.width / foreground.width * foreground.renderWidth, c.height / foreground.height * foreground.renderHeight)
      ctx!.drawImage(foreground.image, c.x, c.y, c.width, c.height,
        foreground.x + c.x / foreground.width * foreground.renderWidth, foreground.y + c.y / foreground.height * foreground.renderHeight,
        c.width / foreground.width * foreground.renderWidth, c.height / foreground.height * foreground.renderHeight)
    }
    metricCpu += performance.now() - cpuStarted; metricFrames++; paintedFrames++; if (dt > .032) metricSlow++
    metrics(now); report()
  }
  report(true); raf = requestAnimationFrame(paint)
  return {
    isLayered: layers !== null,
    hasBoard: boardImage !== undefined,
    hasWater: water.length > 0,
    sceneKind: farm ? 'farm' as const : isValley ? 'valley' as const : 'garden' as const,
    layerWarning,
    setOptions(next: PilotOptions) { options = { ...next }; previous = null; invalidation.invalidateActors(); report(true) },
    setProduction(state: GameState | null, fraction = 0, revision = 0) {
      if (state !== production || fraction !== interpolation || revision !== productionRevision) invalidation.invalidateActors()
      production = state; interpolation = fraction; productionRevision = revision
    },
    seek(time: number) { seconds = Math.max(0, Math.min(FLIGHT_SECONDS, time)); previous = null; invalidation.invalidateActors(); report(true) },
    setInteraction(next: FarmInteraction) { interaction = next; invalidation.invalidateActors() },
    siteScreenPoint() { const site = constructionSite(); return { x: camera.x + site.x * camera.scale, y: camera.y + site.y * camera.scale } },
    boardScreenPoint() { const p = farm ? projectPoint({ ...farm.board, z: 2.15 }) : { x: boardMask ? boardMask.x + (boardMask.crop.x + boardMask.crop.width / 2) / boardMask.width * boardMask.renderWidth : 0, y: boardMask ? boardMask.y + boardMask.crop.y / boardMask.height * boardMask.renderHeight : 0 }; return { x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale } },
    focusSite() {
      const site = constructionSite()
      zoom = Math.max(zoom, farm ? 2.4 : 1.6); target.scale = fit * zoom
      target.x = width / 2 - site.x * target.scale; target.y = height / 2 - (site.y - movableSize * .25) * target.scale; clampCamera()
    },
    focusBoard() {
      if (!farm) return
      const p = projectPoint({ ...farm.board, z: .8 }); zoom = 2; target.scale = fit * zoom
      target.x = width / 2 - p.x * target.scale; target.y = height / 2 - p.y * target.scale; clampCamera()
    },
    resetCamera, startCamera,
    zoomIn() {
      const p = projectPoint(farm ? { x: (farm.first.x + farm.flower.x) / 2, y: (farm.first.y + farm.flower.y) / 2, z: .7 } : { x: .9, y: -.45, z: .45 })
      zoom = 2; target.scale = fit * zoom
      target.x = width / 2 - p.x * target.scale; target.y = height / 2 - p.y * target.scale
      clampCamera()
    },
    destroy() {
      disposed = true; cancelAnimationFrame(raf); observer.disconnect(); document.removeEventListener('visibilitychange', visibility)
      canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', cancel); canvas.removeEventListener('lostpointercapture', cancel)
      canvas.remove(); backgroundCanvas.remove(); staticCanvas.width = staticCanvas.height = 1
    },
  }
}
