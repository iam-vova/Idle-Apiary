import { FLIGHT_SECONDS, flightPose, project, wingFrame, type Point3, type FlightPhase } from './flight'
import type { GameState } from '../../game/model/state'
import { productionBeePose, syncBeeVisualRoutes, type BeeVisualRoute } from './production'
import { availableFarmPack, farmCamera, farmGeometry, farmStartView, hiveModel, type LayerKind } from './farm'
import { standaloneBoard, boardPlacement } from './board'
import { FrameInvalidation } from './frame-cache'
import { FIRST_HIVE_SLOT, buildSlot, secondHive, type FarmInteraction, type SceneSelection } from './farm-layout'

/** Пчёлы крупнее настоящего масштаба: в кадре всего хозяйства иначе теряются. */
const BEE_SCALE = 1.5

export interface PilotOptions {
  playing: boolean
  fps: 24 | 48
  count: 1 | 3
  route: boolean
  showHive?: boolean
  showFlower?: boolean
  showBoard?: boolean
  showWater?: boolean
}
export interface PilotStatus {
  phase: FlightPhase
  seconds: number
}
const load = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Не удалось загрузить ассеты теста полёта.'))
    image.src = url
  })

export async function createBlenderScene(
  host: HTMLElement,
  initial: PilotOptions,
  onStatus: (status: PilotStatus) => void,
  onSelect?: (selection: SceneSelection) => void,
) {
  const pack = availableFarmPack()
  if (!pack) throw new Error('Комплект первой главы не установлен.')
  const [ground, water, objects, atlas] = await Promise.all([
    load(pack.ground),
    Promise.all(pack.water.map(load)),
    Promise.all(
      pack.objects.map(async (obj) => ({
        ...obj,
        image: await load(obj.image),
        shadow: await load(obj.shadow),
        wet: obj.wet ? await load(obj.wet) : null,
        levels: await Promise.all(
          obj.levels.map(async (v) => ({ level: v.level, image: await load(v.image), shadow: await load(v.shadow) })),
        ),
      })),
    ),
    load(pack.atlas),
  ])
  const frame = farmCamera(pack.manifest),
    atlasInfo = pack.manifest.bee
  if (
    [
      ground,
      ...water,
      ...objects.flatMap((o) => [
        o.image,
        o.shadow,
        ...(o.wet ? [o.wet] : []),
        ...o.levels.flatMap((v) => [v.image, v.shadow]),
      ]),
    ].some((image) => image.width !== frame.width || image.height !== frame.height)
  )
    throw new Error('Размеры PNG первой главы не совпадают с манифестом.')
  const farm = farmGeometry(pack.manifest),
    farmExtra = objects.find((o) => o.id === 'hive_2')!
  const layers: {
    ground: HTMLImageElement
    objects: {
      kind: LayerKind
      image: HTMLImageElement
      shadow: HTMLImageElement
      offset: { x: number; y: number }
      size?: { width: number; height: number }
      id?: string
      wet?: HTMLImageElement | null
      levels?: { level: number; image: HTMLImageElement; shadow: HTMLImageElement }[]
    }[]
  } = { ground, objects: objects.filter((o) => o.id !== 'hive_2') }
  const entrance = farm.entrances[0]!
  // Доска пока не снята слоем хозяйства: свободный спрайт board-pilot переносится в её точку.
  if (!layers.objects.some((o) => o.kind === 'board'))
    layers.objects.push({
      kind: 'board',
      image: await load(standaloneBoard.image),
      shadow: await load(standaloneBoard.shadow),
      ...boardPlacement(standaloneBoard.anchor, farm.board, frame),
    })
  const projectPoint = (p: Point3) => project(p, frame)
  const demoPose = (time: number) => flightPose(time, entrance, farm.target, farm.departures[0])
  const [fw, fh] = atlasInfo.frame as [number, number]
  if (atlas.width !== fw * 8 || atlas.height !== fh * 8)
    throw new Error('Размер атласа пчелы не совпадает с описанием.')
  const canvas = document.createElement('canvas')
  canvas.setAttribute(
    'aria-label',
    'Пчела летает от улья к цветнику и возвращается. Колесо — приближение, перетаскивание — перемещение.',
  )
  canvas.setAttribute('role', 'img')
  const backgroundCanvas = document.createElement('canvas')
  backgroundCanvas.setAttribute('aria-hidden', 'true')
  backgroundCanvas.style.pointerEvents = 'none'
  for (const surface of [backgroundCanvas, canvas])
    Object.assign(surface.style, { position: 'absolute', left: '0', top: '0' })
  const backgroundCtx = backgroundCanvas.getContext('2d')!
  const staticCanvas = document.createElement('canvas')
  staticCanvas.width = frame.width
  staticCanvas.height = frame.height
  const staticCtx = staticCanvas.getContext('2d')!
  const invalidation = new FrameInvalidation()
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Браузер не поддерживает Canvas 2D.')
  function hitMask(
    kind: LayerKind,
    mask: HTMLImageElement,
    x: number,
    y: number,
    renderWidth: number,
    renderHeight: number,
  ) {
    const buffer = document.createElement('canvas')
    buffer.width = mask.width
    buffer.height = mask.height
    const context = buffer.getContext('2d', { willReadFrequently: true })!
    context.drawImage(mask, 0, 0)
    const rgba = context.getImageData(0, 0, mask.width, mask.height).data
    const alpha = new Uint8Array(mask.width * mask.height)
    let minX = mask.width,
      minY = mask.height,
      maxX = -1,
      maxY = -1
    for (let i = 0; i < alpha.length; i++) {
      const a = rgba[i * 4 + 3]!
      alpha[i] = a
      if (a) {
        const px = i % mask.width,
          py = Math.floor(i / mask.width)
        minX = Math.min(minX, px)
        minY = Math.min(minY, py)
        maxX = Math.max(maxX, px)
        maxY = Math.max(maxY, py)
      }
    }
    buffer.width = buffer.height = 1
    return {
      kind,
      image: mask,
      width: mask.width,
      height: mask.height,
      x,
      y,
      renderWidth,
      renderHeight,
      alpha,
      crop: { x: minX, y: minY, width: Math.max(0, maxX - minX + 1), height: Math.max(0, maxY - minY + 1) },
    }
  }
  const hitMasks = (['hive', 'flower'] as const).map((kind) =>
    hitMask(kind, layers.objects.find((o) => o.kind === kind)!.image, 0, 0, frame.width, frame.height),
  )
  const boardLayer = layers.objects.find((o) => o.kind === 'board')!
  hitMasks.push(
    hitMask(
      'board',
      boardLayer.image,
      boardLayer.offset.x,
      boardLayer.offset.y,
      boardLayer.size?.width ?? frame.width,
      boardLayer.size?.height ?? frame.height,
    ),
  )
  const site = projectPoint(farm.second)
  const extraMask = hitMask('hive', farmExtra.image, 0, 0, frame.width, frame.height)
  // Улучшенный улей — другой слой того же кадра; маска нажатия строится при первом обращении.
  type Skin = { image: HTMLImageElement; shadow: HTMLImageElement }
  const levelMasks = new Map<HTMLImageElement, typeof extraMask>([
    [farmExtra.image, extraMask],
    [hitMasks[0]!.image, hitMasks[0]!],
  ])
  const maskOf = (image: HTMLImageElement) =>
    levelMasks.get(image) ?? levelMasks.set(image, hitMask('hive', image, 0, 0, frame.width, frame.height)).get(image)!
  const skin = (obj: Skin & { levels?: (Skin & { level: number })[] }, level?: number): Skin =>
    obj.levels?.find((v) => v.level === hiveModel(level)) ?? obj
  const watered = () => (production?.flowers[0]?.water ?? 0) > 0
  const hiveSkin = (
    obj: Skin & { id?: string; kind?: LayerKind; wet?: HTMLImageElement | null; levels?: (Skin & { level: number })[] },
  ): Skin =>
    obj.id === 'hive_1'
      ? skin(obj, production?.hives[0]?.level)
      : obj.kind === 'flower' && obj.wet && watered()
        ? { image: obj.wet, shadow: obj.shadow }
        : obj
  const extraSkin = () => skin(farmExtra, extraHive()?.level)
  host.append(backgroundCanvas, canvas)
  let options = { ...initial },
    seconds = 1.6,
    previous: number | null = null,
    lastStatus = -1,
    disposed = false,
    raf = 0
  let production: GameState | null = null,
    interpolation = 0,
    productionRevision = -1
  const beeRoutes = new Map<number, BeeVisualRoute>()
  let interaction: FarmInteraction = { selection: null, building: false, siteChosen: false }
  const extraHive = () => secondHive(production)
  function drawMovable(context: CanvasRenderingContext2D, part: 'image' | 'shadow') {
    const image = extraSkin()[part]
    if (part === 'shadow') context.drawImage(image, 0, 0)
    else {
      const c = maskOf(image).crop
      context.drawImage(image, c.x, c.y, c.width, c.height, c.x, c.y, c.width, c.height)
    }
  }
  const boardMask = hitMasks.find((o) => o.kind === 'board')
  // Стройка: место и полупрозрачная модель зависят от вида постройки; первый улей и цветник тоже строит игрок.
  const firstHiveSite = () => interaction.buildKind === 'hive' && buildSlot(production, 'hive') === FIRST_HIVE_SLOT
  const constructionSite = () =>
    interaction.buildKind === 'board'
      ? projectPoint(farm.board)
      : interaction.buildKind === 'flower'
        ? projectPoint(farm.flower)
        : firstHiveSite()
          ? projectPoint(farm.first)
          : site
  const constructionMask = () =>
    interaction.buildKind === 'board'
      ? boardMask
      : interaction.buildKind === 'flower'
        ? hitMasks[1]!
        : firstHiveSite()
          ? hitMasks[0]!
          : extraMask
  const canBuildHere = () =>
    interaction.building &&
    !!interaction.buildKind &&
    (interaction.buildKind === 'board'
      ? !interaction.boardOwned && !interaction.boardPending
      : buildSlot(production, interaction.buildKind) !== null)
  function drawGhost(context: CanvasRenderingContext2D, mask: typeof extraMask) {
    const c = mask.crop
    context.drawImage(
      mask.image,
      c.x,
      c.y,
      c.width,
      c.height,
      mask.x + (c.x / mask.width) * mask.renderWidth,
      mask.y + (c.y / mask.height) * mask.renderHeight,
      (c.width / mask.width) * mask.renderWidth,
      (c.height / mask.height) * mask.renderHeight,
    )
  }
  const selectionKey = () => {
    const s = interaction.selection
    return !s || s.kind === 'site' ? '-' : s.kind === 'board' ? 'board' : `${s.kind}${s.id}`
  }
  /** Светящийся эллипс под выбранной постройкой: лежит на земле, сама постройка рисуется поверх. */
  function drawSelection(context: CanvasRenderingContext2D) {
    const s = interaction.selection
    if (!s || s.kind === 'site' || !production) return
    const world =
      s.kind === 'board'
        ? farm.board
        : s.kind === 'flower'
          ? farm.flower
          : s.id === extraHive()?.id
            ? farm.second
            : farm.first
    const p = projectPoint(world),
      rx = (frame.width / frame.ortho) * (s.kind === 'flower' ? 1.2 : s.kind === 'board' ? 0.95 : 1.05),
      ry = rx * Math.sin(frame.elevation)
    context.save()
    context.beginPath()
    context.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2)
    context.fillStyle = 'rgba(255,224,138,.24)'
    context.fill()
    context.shadowColor = 'rgba(255,224,138,.9)'
    context.shadowBlur = 16
    context.strokeStyle = '#ffe08a'
    context.lineWidth = 4
    context.stroke()
    context.restore()
  }
  // Полив: капли падают на цветник в момент полива, пока он действует — над листьями мерцают блики.
  let wasWatered: boolean | null = null,
    wateredAt = -10
  const wetSpots = [
    [-0.5, -0.3, 0.5],
    [0, -0.36, 0.62],
    [0.5, -0.28, 0.5],
    [-0.32, 0.1, 0.66],
    [0.3, 0.14, 0.6],
    [0, 0.34, 0.52],
    [-0.56, 0.3, 0.48],
    [0.58, 0.34, 0.5],
  ] as const
  function drawWatering() {
    const now = watered()
    if (wasWatered === false && now) wateredAt = seconds
    wasWatered = production ? now : null
    if (!now || !visible('flower')) return
    const unit = frame.width / frame.ortho
    ctx!.save()
    const fall = seconds - wateredAt
    if (fall < 1.4)
      for (let i = 0; i < 18; i++) {
        const t = fall * 1.6 - i * 0.045
        if (t < 0 || t > 1) continue
        const spot = wetSpots[i % wetSpots.length]!,
          p = projectPoint({
            x: farm.flower.x + spot[0] + ((i % 3) - 1) * 0.08,
            y: farm.flower.y + spot[1],
            z: 1.7 - t * 1.25,
          })
        coverActor(p.x - 4, p.y - 8, 8, 16)
        ctx!.globalAlpha = Math.min(1, (1 - t) * 3)
        ctx!.fillStyle = '#bfe6ff'
        ctx!.strokeStyle = '#4c8fb5'
        ctx!.lineWidth = 1
        ctx!.beginPath()
        ctx!.ellipse(p.x, p.y, unit * 0.025, unit * 0.055, 0, 0, Math.PI * 2)
        ctx!.fill()
        ctx!.stroke()
      }
    wetSpots.forEach((spot, i) => {
      const glow = Math.max(0, Math.sin(seconds * 2.2 + i * 1.9)) ** 3
      if (glow < 0.05) return
      const p = projectPoint({ x: farm.flower.x + spot[0], y: farm.flower.y + spot[1], z: spot[2] }),
        r = unit * 0.075 * (0.6 + glow * 0.4)
      coverActor(p.x - r, p.y - r, r * 2, r * 2)
      ctx!.globalAlpha = glow
      ctx!.fillStyle = '#ffffff'
      ctx!.beginPath()
      ctx!.moveTo(p.x, p.y - r)
      ctx!.quadraticCurveTo(p.x, p.y, p.x + r, p.y)
      ctx!.quadraticCurveTo(p.x, p.y, p.x, p.y + r)
      ctx!.quadraticCurveTo(p.x, p.y, p.x - r, p.y)
      ctx!.quadraticCurveTo(p.x, p.y, p.x, p.y - r)
      ctx!.fill()
    })
    ctx!.restore()
  }
  function drawConstructionSite() {
    const p = constructionSite(),
      radius = (frame.width / frame.ortho) * 0.66
    coverActor(p.x - radius, p.y - radius * 0.4, radius * 2, radius * 0.8)
    ctx!.save()
    ctx!.strokeStyle = '#f4c566'
    ctx!.fillStyle = 'rgba(244,197,102,.12)'
    ctx!.lineWidth = 2 / camera.scale
    ctx!.setLineDash([6 / camera.scale, 5 / camera.scale])
    ctx!.beginPath()
    ctx!.ellipse(p.x, p.y, radius, radius * 0.34, 0, 0, Math.PI * 2)
    ctx!.fill()
    ctx!.stroke()
    ctx!.restore()
  }
  // В игре улей и цветник появляются только после постройки; в лаборатории их показом управляют галочки.
  const visible = (kind: LayerKind) =>
    kind === 'board'
      ? production
        ? interaction.boardOwned === true
        : options.showBoard === true
      : kind === 'hive'
        ? production
          ? production.hives.length > 0
          : options.showHive !== false
        : production
          ? production.flowers.length > 0
          : options.showFlower !== false
  let width = 1,
    height = 1,
    fit = 1,
    zoom = 1
  let paintedBounds: { x: number; y: number; width: number; height: number } | null = null
  function coverActor(x: number, y: number, w: number, h: number) {
    const left = Math.max(0, Math.floor(camera.x + x * camera.scale) - 3)
    const top = Math.max(0, Math.floor(camera.y + y * camera.scale) - 3)
    const right = Math.min(width, Math.ceil(camera.x + (x + w) * camera.scale) + 3)
    const bottom = Math.min(height, Math.ceil(camera.y + (y + h) * camera.scale) + 3)
    if (right <= left || bottom <= top) return
    if (!paintedBounds) paintedBounds = { x: left, y: top, width: right - left, height: bottom - top }
    else {
      const r = Math.max(paintedBounds.x + paintedBounds.width, right),
        b = Math.max(paintedBounds.y + paintedBounds.height, bottom)
      paintedBounds.x = Math.min(paintedBounds.x, left)
      paintedBounds.y = Math.min(paintedBounds.y, top)
      paintedBounds.width = r - paintedBounds.x
      paintedBounds.height = b - paintedBounds.y
    }
  }
  let camera = { x: 0, y: 0, scale: 1 },
    target = { ...camera },
    startView = true
  let pointer: { x: number; y: number; startX: number; startY: number; moved: boolean } | null = null
  function clampCamera() {
    target.x =
      frame.width * target.scale <= width
        ? (width - frame.width * target.scale) / 2
        : Math.min(0, Math.max(width - frame.width * target.scale, target.x))
    target.y =
      frame.height * target.scale <= height
        ? (height - frame.height * target.scale) / 2
        : Math.min(0, Math.max(height - frame.height * target.scale, target.y))
  }
  function resetCamera() {
    startView = false
    zoom = 1
    target = { scale: fit, x: (width - frame.width * fit) / 2, y: (height - frame.height * fit) / 2 }
  }
  function startCamera() {
    startView = true
    target = farmStartView(farm.startRect, width, height, frame)
    zoom = target.scale / fit
    clampCamera()
  }
  function resize() {
    width = host.clientWidth
    height = host.clientHeight
    const dpr = Math.min(devicePixelRatio || 1, 2)
    for (const surface of [backgroundCanvas, canvas]) {
      surface.width = Math.round(width * dpr)
      surface.height = Math.round(height * dpr)
      surface.style.width = `${width}px`
      surface.style.height = `${height}px`
    }
    paintedBounds = null
    invalidation.invalidateView()
    // «Вся пасека» заполняет экран целиком: без пустых полос по краям на широких и высоких окнах.
    fit = Math.max(width / frame.width, height / frame.height)
    if (startView) startCamera()
    else resetCamera()
    camera = { ...target }
  }
  function changeZoom(value: number, x = width / 2, y = height / 2) {
    const world = { x: (x - target.x) / target.scale, y: (y - target.y) / target.scale }
    zoom = Math.max(1, Math.min(3, value))
    target.scale = fit * zoom
    target.x = x - world.x * target.scale
    target.y = y - world.y * target.scale
    clampCamera()
  }
  const wheel = (event: WheelEvent) => {
    event.preventDefault()
    const rect = canvas.getBoundingClientRect()
    changeZoom(zoom * Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top)
  }
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return
    pointer = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false }
    canvas.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent) => {
    if (!pointer) return
    target.x += event.clientX - pointer.x
    target.y += event.clientY - pointer.y
    pointer.moved ||= Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 5
    pointer.x = event.clientX
    pointer.y = event.clientY
    clampCamera()
  }
  const cancel = () => {
    pointer = null
  }
  const up = (event: PointerEvent) => {
    if (pointer && !pointer.moved && onSelect) {
      const rect = canvas.getBoundingClientRect()
      const x = (event.clientX - rect.left - camera.x) / camera.scale,
        y = (event.clientY - rect.top - camera.y) / camera.scale
      const extra = extraHive()
      if (canBuildHere()) {
        const site = constructionSite()
        const dx = (x - site.x) / ((frame.width / frame.ortho) * 0.8),
          dy = (y - site.y) / ((frame.width / frame.ortho) * 0.5)
        if (dx * dx + dy * dy <= 1) {
          onSelect({ kind: 'site', slotId: buildSlot(production, interaction.buildKind!)! })
          pointer = null
          return
        }
      }
      const extraNow = extra ? maskOf(extraSkin().image) : null
      for (const mask of [
        ...(extraNow ? [extraNow] : []),
        ...hitMasks.map((m) =>
          m.kind === 'hive'
            ? maskOf(
                skin(
                  layers.objects.find((o) => o.kind === 'hive')!,
                  production?.hives[0]?.level,
                ).image,
              )
            : m,
        ),
      ].reverse()) {
        if (!visible(mask.kind)) continue
        const px = Math.floor(((x - mask.x) / mask.renderWidth) * mask.width),
          py = Math.floor(((y - mask.y) / mask.renderHeight) * mask.height)
        if (px >= 0 && py >= 0 && px < mask.width && py < mask.height && mask.alpha[py * mask.width + px]! > 30) {
          if (mask === extraNow && extra) onSelect({ kind: 'hive', id: extra.id })
          else if (mask.kind === 'board') onSelect({ kind: 'board' })
          else {
            const id = mask.kind === 'hive' ? production?.hives[0]?.id : production?.flowers[0]?.id
            if (id !== undefined) onSelect({ kind: mask.kind, id })
          }
          break
        }
      }
    }
    pointer = null
  }
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', cancel)
  canvas.addEventListener('lostpointercapture', cancel)
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  const visibility = () => {
    previous = null
    invalidation.invalidateView()
  }
  document.addEventListener('visibilitychange', visibility)
  function report(force = false) {
    if (force || Math.abs(seconds - lastStatus) >= 0.1) {
      lastStatus = seconds
      onStatus({
        phase: demoPose(seconds).phase,
        seconds: ((seconds % FLIGHT_SECONDS) + FLIGHT_SECONDS) % FLIGHT_SECONDS,
      })
    }
  }
  let metricStarted = performance.now(),
    metricCpu = 0,
    metricFrames = 0,
    metricSlow = 0,
    staticBuilds = 0,
    backgroundPaints = 0,
    paintedFrames = 0
  function metrics(now: number) {
    if (now - metricStarted >= 1500) {
      canvas.dataset.renderStats = JSON.stringify({
        fps: (metricFrames * 1000) / (now - metricStarted),
        cpuMs: metricFrames ? metricCpu / metricFrames : 0,
        slowFrames: metricSlow,
        staticBuilds,
        backgroundPaints,
        paintedFrames,
      })
      metricStarted = now
      metricCpu = metricFrames = metricSlow = 0
    }
  }
  function paint(now: number) {
    if (disposed) return
    raf = requestAnimationFrame(paint)
    if (document.hidden) {
      previous = null
      return
    }
    const cpuStarted = performance.now()
    const dt = previous === null ? 0 : Math.max(0, (now - previous) / 1000)
    previous = now
    if (options.playing && !document.hidden) seconds += dt
    const blend = 1 - Math.exp(-dt * 12)
    let cameraMoving = false
    for (const key of ['x', 'y', 'scale'] as const) {
      const gap = target[key] - camera[key],
        weight = key === 'scale' ? frame.width : 1
      if (gap !== 0) {
        cameraMoving = true
        camera[key] = Math.abs(gap) * weight < 0.01 ? target[key] : camera[key] + gap * blend
      }
    }
    const staticKey = [
      visible('hive'),
      visible('flower'),
      visible('board'),
      options.showWater !== false,
      extraHive()?.id ?? '-',
      production?.hives[0]?.level ?? 1,
      extraHive()?.level ?? 1,
      selectionKey(),
      watered(),
    ].join(',')
    const plan = invalidation.plan(staticKey, cameraMoving, options.playing)
    if (!plan.actors) {
      metrics(now)
      return
    }
    const dpr = Math.min(devicePixelRatio || 1, 2)
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    // Only clear pixels painted by the preceding actors frame, including antialiased edges.
    if (paintedBounds) ctx!.clearRect(paintedBounds.x, paintedBounds.y, paintedBounds.width, paintedBounds.height)
    paintedBounds = null
    ctx!.translate(camera.x, camera.y)
    ctx!.scale(camera.scale, camera.scale)
    ctx!.imageSmoothingEnabled = true
    ctx!.imageSmoothingQuality = 'high'
    if (plan.rebuildStatic) {
      staticCtx.clearRect(0, 0, frame.width, frame.height)
      staticCtx.drawImage(layers.ground, 0, 0, frame.width, frame.height)
      if (options.showWater !== false)
        for (const image of water) staticCtx.drawImage(image, 0, 0, frame.width, frame.height)
      drawSelection(staticCtx)
      if (extraHive()) drawMovable(staticCtx, 'shadow')
      for (const obj of layers.objects)
        if (visible(obj.kind))
          staticCtx.drawImage(
            hiveSkin(obj).shadow,
            obj.offset.x,
            obj.offset.y,
            obj.size?.width ?? frame.width,
            obj.size?.height ?? frame.height,
          )
      if (extraHive()) drawMovable(staticCtx, 'image')
      for (const obj of layers.objects)
        if (obj.kind !== 'board' && visible(obj.kind))
          staticCtx.drawImage(
            hiveSkin(obj).image,
            obj.offset.x,
            obj.offset.y,
            obj.size?.width ?? frame.width,
            obj.size?.height ?? frame.height,
          )
      staticBuilds++
    }
    if (plan.background) {
      backgroundCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      backgroundCtx.clearRect(0, 0, width, height)
      backgroundCtx.translate(camera.x, camera.y)
      backgroundCtx.scale(camera.scale, camera.scale)
      backgroundCtx.imageSmoothingEnabled = true
      backgroundCtx.imageSmoothingQuality = 'high'
      backgroundCtx.drawImage(staticCanvas, 0, 0)
      backgroundPaints++
    }
    const extra = extraHive()
    const buildPreview = canBuildHere()
    const previewMask = constructionMask()
    if (buildPreview && previewMask) {
      drawConstructionSite()
      const c = previewMask.crop
      coverActor(
        previewMask.x + (c.x / previewMask.width) * previewMask.renderWidth,
        previewMask.y + (c.y / previewMask.height) * previewMask.renderHeight,
        (c.width / previewMask.width) * previewMask.renderWidth,
        (c.height / previewMask.height) * previewMask.renderHeight,
      )
      ctx!.save()
      ctx!.globalAlpha = interaction.siteChosen ? 0.55 : 0.28
      drawGhost(ctx!, previewMask)
      ctx!.restore()
    }
    if (interaction.boardPending && !interaction.boardOwned && boardMask) {
      const c = boardMask.crop
      coverActor(
        boardMask.x + (c.x / boardMask.width) * boardMask.renderWidth,
        boardMask.y + (c.y / boardMask.height) * boardMask.renderHeight,
        (c.width / boardMask.width) * boardMask.renderWidth,
        (c.height / boardMask.height) * boardMask.renderHeight,
      )
      ctx!.save()
      ctx!.globalAlpha = 0.45
      drawGhost(ctx!, boardMask)
      ctx!.restore()
    }
    if (options.route) {
      ctx!.save()
      ctx!.strokeStyle = '#fff4bc'
      ctx!.lineWidth = 1.5 / camera.scale
      ctx!.setLineDash([5 / camera.scale, 6 / camera.scale])
      ctx!.beginPath()
      for (let i = 0; i <= 80; i++) {
        const p = projectPoint(demoPose(0.8 + (3.5 * i) / 80).position)
        coverActor(p.x, p.y, 0, 0)
        if (i === 0) ctx!.moveTo(p.x, p.y)
        else ctx!.lineTo(p.x, p.y)
      }
      ctx!.stroke()
      ctx!.restore()
    }
    drawWatering()
    if (production) syncBeeVisualRoutes(production, beeRoutes)
    const poses = production
      ? production.bees.flatMap((bee) => {
          const hive = production!.hives.find((h) => h.id === bee.hiveId)
          if (!hive) return []
          const flower = production!.flowers.find((f) => f.id === bee.targetFlowerId)
          const hiveIndex = hive.id === extra?.id ? 1 : 0
          return [
            {
              pose: productionBeePose(
                bee,
                hive,
                flower,
                interpolation,
                beeRoutes.get(bee.id),
                farm.entrances[hiveIndex]!,
                farm.departures[hiveIndex],
                farm.pickingPoints,
                farm.target,
              ),
              i: bee.id,
            },
          ]
        })
      : Array.from({ length: options.count }, (_, i) => ({ pose: demoPose(seconds + i * 3.65), i }))
    // All airborne actors remain in front of the hive and above the lavender's tips.
    for (const { pose, i } of poses.sort(
      (a, b) => a.pose.position.x - a.pose.position.y - (b.pose.position.x - b.pose.position.y),
    )) {
      if (pose.opacity === 0) continue
      const p = projectPoint(pose.position)
      const size = ((fw * (frame.width / frame.ortho)) / atlasInfo.pixels_per_meter) * BEE_SCALE
      const wing = wingFrame(seconds, options.fps, i * 2)
      coverActor(p.x - (size * atlasInfo.pivot[0]!) / fw, p.y - (size * atlasInfo.pivot[1]!) / fh, size, size)
      ctx!.save()
      ctx!.globalAlpha = pose.opacity
      ctx!.drawImage(
        atlas,
        wing * fw,
        pose.direction * fh,
        fw,
        fh,
        p.x - (size * atlasInfo.pivot[0]!) / fw,
        p.y - (size * atlasInfo.pivot[1]!) / fh,
        size,
        size,
      )
      ctx!.restore()
    }
    // The pilot board stands in front of the demonstrated flight corridor, so its alpha
    // occludes passing bees. This is a fixed layout, not a general depth/navigation system.
    const foreground = hitMasks.find((mask) => mask.kind === 'board')
    if (foreground && visible('board') && foreground.crop.width > 0) {
      const c = foreground.crop
      coverActor(
        foreground.x + (c.x / foreground.width) * foreground.renderWidth,
        foreground.y + (c.y / foreground.height) * foreground.renderHeight,
        (c.width / foreground.width) * foreground.renderWidth,
        (c.height / foreground.height) * foreground.renderHeight,
      )
      ctx!.drawImage(
        foreground.image,
        c.x,
        c.y,
        c.width,
        c.height,
        foreground.x + (c.x / foreground.width) * foreground.renderWidth,
        foreground.y + (c.y / foreground.height) * foreground.renderHeight,
        (c.width / foreground.width) * foreground.renderWidth,
        (c.height / foreground.height) * foreground.renderHeight,
      )
    }
    metricCpu += performance.now() - cpuStarted
    metricFrames++
    paintedFrames++
    if (dt > 0.032) metricSlow++
    metrics(now)
    report()
  }
  report(true)
  raf = requestAnimationFrame(paint)
  return {
    setOptions(next: PilotOptions) {
      options = { ...next }
      previous = null
      invalidation.invalidateActors()
      report(true)
    },
    setProduction(state: GameState | null, fraction = 0, revision = 0) {
      if (state !== production || fraction !== interpolation || revision !== productionRevision)
        invalidation.invalidateActors()
      production = state
      interpolation = fraction
      productionRevision = revision
    },
    seek(time: number) {
      seconds = Math.max(0, Math.min(FLIGHT_SECONDS, time))
      previous = null
      invalidation.invalidateActors()
      report(true)
    },
    setInteraction(next: FarmInteraction) {
      interaction = next
      invalidation.invalidateActors()
    },
    siteScreenPoint() {
      const site = constructionSite()
      return { x: camera.x + site.x * camera.scale, y: camera.y + site.y * camera.scale }
    },
    boardScreenPoint() {
      const p = projectPoint({ ...farm.board, z: 2.15 })
      return { x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale }
    },
    /** Экранные точки для значков над постройками: верх каждого улья и цветник. */
    markerPoints() {
      const screen = (p: Point3) => {
        const q = projectPoint(p)
        return { x: camera.x + q.x * camera.scale, y: camera.y + q.y * camera.scale }
      }
      const top = (level?: number) => [1.8, 2.25, 2.75][hiveModel(level) - 1]!
      return {
        hives: [
          screen({ ...farm.first, z: top(production?.hives[0]?.level) }),
          screen({ ...farm.second, z: top(extraHive()?.level) }),
        ],
        flower: screen({ ...farm.flower, z: 0.8 }),
      }
    },
    focusSite() {
      const site = constructionSite()
      zoom = Math.max(zoom, 2.4)
      target.scale = fit * zoom
      target.x = width / 2 - site.x * target.scale
      target.y = height / 2 - (site.y - ((2.75 * frame.width) / frame.ortho) * 0.25) * target.scale
      clampCamera()
    },
    focusBoard() {
      const p = projectPoint({ ...farm.board, z: 0.8 })
      zoom = 2
      target.scale = fit * zoom
      target.x = width / 2 - p.x * target.scale
      target.y = height / 2 - p.y * target.scale
      clampCamera()
    },
    resetCamera,
    startCamera,
    zoomIn() {
      const p = projectPoint({ x: (farm.first.x + farm.flower.x) / 2, y: (farm.first.y + farm.flower.y) / 2, z: 0.7 })
      zoom = 2
      target.scale = fit * zoom
      target.x = width / 2 - p.x * target.scale
      target.y = height / 2 - p.y * target.scale
      clampCamera()
    },
    destroy() {
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', cancel)
      canvas.removeEventListener('lostpointercapture', cancel)
      canvas.remove()
      backgroundCanvas.remove()
      staticCanvas.width = staticCanvas.height = 1
    },
  }
}
