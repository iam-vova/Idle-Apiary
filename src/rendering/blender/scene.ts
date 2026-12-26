import cottageUrl from '../../assets/blender/cottage/cottage.webp'
import { project, type Point3 } from './flight'
import type { GameState, RareBeeKind } from '../../game/model/state'
import { centerOf } from '../../game/world/grid'
import { honeyJarMeta, honeyJarPage, honeyPose, loadHoneyJar } from '../spine/honey-jar'
import { loadWaxStatue, statueSkin, waxStatueMeta, waxStatuePage } from '../spine/wax-statue'
import type { LookKind } from './farm'
import { drawSkeleton, replaceSlot, type Pose, type SkeletonData } from '../spine/skeleton'
import { loadWaxMelter, waxMelterPage } from '../spine/wax-melter'
import {
  FESTIVAL_LAYERS,
  FESTIVAL_OFFSETS,
  FESTIVAL_SHADOWS,
  FESTIVAL_SPINE,
  festivalPage,
  loadFestival,
} from '../spine/festival'
import { honeyExtractorPage, loadHoneyExtractor } from '../spine/honey-extractor'
import {
  beeLookPage,
  beeLookPages,
  beeSpine,
  beehives,
  buyerSpines,
  catSpine,
  flowerbeds,
  honeyShop,
  keeperSpine,
  well,
} from '../spine/assets'
import { productionBeePose, syncBeeVisualRoutes, type BeeVisualRoute } from './production'
import { availableFarmPack, farmCamera, farmGeometry, farmStartView, type LayerKind } from './farm'
import { bedKey, extractorKey, hiveKey, hiveModel, shopKey } from '../../game/model/look-keys'
import { standaloneBoard, boardPlacement } from './board'
import { FrameInvalidation } from './frame-cache'
import { createWalkWorld } from './walk'
import { COARSE } from '../device'
import benchUrl from '../../assets/blender/bench/bench.webp'
import benchRig from '../../assets/blender/bench/bench.json'
import mapRightUrl from '../../assets/blender/map-right/right.webp'
import mapRightJarUrl from '../../assets/blender/map-right/right-jar.webp'
import { MAP_GRADE, gradeImage } from './color-grade'
import { layerOf, slotLayer, type FarmInteraction, type SceneSelection } from './farm-layout'
import { blocked, clearPoint, createKeeper, keeperMeta, pathGraph, route, type Ground, type Obstacle } from './keeper'
import { buyerSkin, createVisitor, farthestEnd, type BuyerSkin, type Visitor } from './buyers'
import { onLocaleChange, t } from '../../i18n'
import {
  PACKING,
  cellRect,
  clipFrame,
  clipSeconds,
  gatheringState,
  GIVE_CLIP,
  giveCell,
  waveDone,
  waveReady,
  waitCell,
  packingCell,
  packingSpots,
  type PackClip,
} from './packing'

/** Пасечник крупнее масштаба домика: рядом с ульями он должен читаться как человек. */
const KEEPER_SCALE = 2
/**
 * Посылка покупателя — закрытый ящик со стола упаковки, 8 направлений по 256 × 240 px (400 px на метр).
 * Размер — 91 % кадра, низ у кисти; повару на SE и S чуть ниже: ящик заходил на бороду.
 */
const PARCEL_DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
const parcelParts = (buyer: string) =>
  Object.fromEntries(
    PARCEL_DIRS.map((dir, i) => [
      dir,
      {
        sx: i * 256,
        sy: 0,
        sw: 256,
        sh: 240,
        width: 232.96,
        height: 218.4,
        x: 0,
        y: buyer === 'chef' && (dir === 'SE' || dir === 'S') ? 29.4 : 39.4,
      },
    ]),
  )
/** Направления по экрану — скины пчелы и персонажей на Spine; номер — как у направления полёта и шага. */
const SCREEN_DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
/** Пчела в экспорте Spine — 0,55 м в размахе; на карте как прежде — около 0,34 м. */
const BEE_SCALE = 0.62
/** Скелету нечего пропускать. */
const noSlots: ReadonlySet<string> = new Set()
/** Время повторяющегося клипа по кругу: проигрыватель за концом клипа держит последний кадр. */
const looped = (data: SkeletonData, name: string, time: number) => {
  const d = data.animations[name]?.duration
  return d ? ((time % d) + d) % d : time
}
/** Потолок плотности пикселей: на ретине 1,5 почти не отличим от 2, а рисовать вдвое меньше; на телефоне — ещё меньше. */
const MAX_DPR = COARSE ? 1.25 : 1.5
/**
 * Холсты пасечника, пчёл и гостей — чётче фона: у фигур мелкие детали (лицо, шляпа), при приближении
 * на телефоне с 1.25 они расплывались. Фон (статичный слой) и так растягивается из картинки карты.
 */
const ACTOR_DPR = 2
/** Качество масштабирования спрайтов: 'high' на телефоне заметно дороже и почти не виден на мелком экране. */
const SMOOTHING: ImageSmoothingQuality = COARSE ? 'medium' : 'high'
/**
 * Минимальный интервал между кадрами, где движутся только актёры (пчёлы, пасечник), — около 30 к/с на телефоне.
 * Движение камеры и смена слоёв рисуются в каждом кадре.
 */
const ACTOR_FRAME_MS = COARSE ? 30 : 0
/** Сколько мёда лавка должна собрать, чтобы пасечник отнёс к ней ящик. */
const KEEPER_SHOP_BATCH = 4

export interface SceneOptions {
  playing: boolean
  /** Сценарий «Большая банка»: загрузить слои банки (в кампании они не нужны). */
  jar?: boolean
  /** Сценарий «Восковой шедевр»: та же планировка, на месте банки — подставка со статуей. */
  statue?: boolean
  /** Только при создании: глава окружения и хозяйство, чтобы загрузить сразу нужные слои, а не все. */
  stage?: number
  /** URL продолжения карты для среза долины. */
  valleyGround?: string
  state?: GameState | null
  /** Звуки фигур на карте: покупатель машет, берёт посылку, пасечник садится на лавку (сцена звук не играет сама). */
  onSound?: (sound: SceneSound) => void
  /** Нажали на покупателя: точка над его головой на экране; waved — помахал в ответ (стоит и ждёт). */
  onBuyerTap?: (at: { x: number; y: number }, waved: boolean) => void
  /** Ширина правого края холста, закрытого интерфейсом (колонка панели в альбоме телефона): камера центрирует левее. */
  viewInset?: () => number
  /** Высота низа холста под шторкой панели (телефон): камера центрирует выше. */
  viewInsetBottom?: () => number
}
export type SceneSound = 'greet' | 'parcel' | 'bench'
/** Картинка слоя: загруженная или собранная на холсте (банка с мёдом нужного уровня). */
type Picture = HTMLImageElement | HTMLCanvasElement
const load = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Не удалось загрузить ассеты карты.'))
    image.src = url
  })

/** Слой дома (art-src/blender/farm-layers/render_cottage.py): левый верхний угол относительно точки дома на карте. */
const COTTAGE_LAYER = { x: 1142 - 1365.9, y: 103 - 383.3 }

export async function createBlenderScene(
  host: HTMLElement,
  initial: SceneOptions,
  /** null — тап по пустой земле: панель закрывается. */
  onSelect?: (selection: SceneSelection | null) => void,
  onProgress?: (share: number) => void,
) {
  const pack = availableFarmPack(
    initial.valleyGround ? 'lavender-valley' : initial.jar ? 'jar' : initial.statue ? 'statue' : undefined,
  )
  if (!pack) throw new Error('Комплект первой главы не установлен.')
  const frame = farmCamera(pack.manifest)
  /** Где в кадре карты стоит обрезанный слой; без записи картинка — во весь кадр. */
  const placement = new WeakMap<Picture, { x: number; y: number }>()
  /** Спрайты со своим местом и размером (доска, слой дома, анимация медогонки, атлас Spine воскоплавки): не слои во весь кадр. */
  const sprites = new Set([
    PACKING.atlas,
    PACKING.half,
    standaloneBoard.image,
    standaloneBoard.shadow,
    cottageUrl,
    ...pack.objects.flatMap((o) => (o.animation ? [o.animation.image] : [])),
    waxMelterPage,
    honeyExtractorPage,
    festivalPage,
    beehives.page,
    flowerbeds.page,
    honeyShop.page,
    well.page,
    keeperSpine.page,
    beeSpine.page,
    ...beeLookPages,
    catSpine.page,
  ])
  /** layer — слой карты: без записи о месте он должен быть во весь кадр. */
  // Цветокоррекция карты: все слои проходят её при загрузке. Фон «Большой банки» уже скорректирован вручную —
  // его не трогаем (он же фон «Воскового шедевра»).
  const handGraded = initial.jar || initial.statue
  // Полоса леса справа от рендера (догенерирована из его же леса, art-src/map-right): карту можно сдвинуть
  // дальше вправо, чтобы панели не закрывали правый край. Первые RIGHT_OVERLAP столбцов лежат поверх рендера.
  const rightUrl = handGraded ? mapRightJarUrl : mapRightUrl
  const ungraded = new Set(handGraded ? [pack.ground, rightUrl] : [])
  const fetchImage = (url: string, layer = true): Promise<Picture> =>
    load(url).then((loaded) => {
      const image = ungraded.has(url) ? loaded : gradeImage(loaded, MAP_GRADE)
      const at = pack.offsets.get(url) ?? FESTIVAL_OFFSETS.get(url)
      if (at) placement.set(image, { x: at[0], y: at[1] })
      else if (layer && !sprites.has(url) && (image.width !== frame.width || image.height !== frame.height))
        throw new Error('Размеры слоёв карты не совпадают с манифестом.')
      return image
    })

  // --- Слои построек грузятся по мере надобности: при старте — только те, что стоят в сохранении ---
  type Src = { image: string; shadow: string }
  const objects: Layer[] = pack.objects.map((o) => ({ ...o, src: { image: o.image, shadow: o.shadow } }))
  if (!objects.some((o) => o.kind === 'board'))
    // Доска пока не снята слоем хозяйства: свободный спрайт board-pilot переносится в её точку.
    objects.push({
      kind: 'board',
      src: { image: standaloneBoard.image, shadow: standaloneBoard.shadow },
      wet: null,
      looks: [],
      look: null,
      animation: null,
      ...boardPlacement(standaloneBoard.anchor, farmGeometry(pack.manifest).board, frame),
    })
  const layerById = new Map(objects.filter((o) => o.id).map((o) => [o.id!, o]))
  const boardLayer = objects.find((o) => o.kind === 'board')!
  /** Вид постройки по ключу (сорт и уровень); пока его нет — вид по умолчанию. */
  const variants = (layer: Layer, key?: string): Src[] => {
    const own = key === undefined ? undefined : layer.looks.find((v) => v.key === key)
    return own ? [own, layer.src] : [layer.src]
  }
  const art = new Map<string, Picture>()
  const pending = new Set<string>()
  /** Растёт с каждой догруженной картинкой: статичный слой карты перерисовывается с ней. */
  let artVersion = 0
  function request(url: string) {
    if (art.has(url) || pending.has(url)) return
    pending.add(url)
    fetchImage(url)
      .then((image) => {
        if (!art.has(url)) art.set(url, image)
        artVersion++
        invalidation.invalidateActors()
      })
      .catch(() => undefined)
      .finally(() => pending.delete(url))
  }
  // слой дома нужен сразу при выборе дома — грузится заранее
  request(cottageUrl)

  const pic = (url: string) => {
    const image = art.get(url)
    if (!image) request(url)
    return image
  }
  /**
   * Заслон постройки в этой главе: ограда, куст или столб, что стоят перед ней, — кусок земли главы поверх
   * постройки и её скелета (постройки на Spine нарисованы не в сцене Blender, окружение их само не закрывает).
   */
  // в историях окружение одно — как у главы 4 (ограды и фонари до неё): заслоны берутся от неё
  const coverStage = () => (initial.jar || initial.statue ? 4 : groundStage)
  const coverOf = (id: string) => {
    const url = pack?.covers.get(id)?.get(coverStage())
    return url ? pic(url) : undefined
  }
  const ready = (src: Src): Skin | undefined => {
    const image = art.get(src.image),
      shadow = art.get(src.shadow)
    return image && shadow ? { image, shadow } : undefined
  }
  /** Вид постройки сейчас: нужный, если загружен; пока грузится — прежний загруженный (нижний уровень, сухая). */
  function look(layer: Layer, key?: string, wet = false, next?: string): Skin | undefined {
    const want = variants(layer, key)
    if (wet && layer.wet) {
      const image = pic(layer.wet),
        shadow = pic(layer.src.shadow)
      if (image && shadow) return { image, shadow }
    }
    pic(want[0]!.image)
    pic(want[0]!.shadow)
    // заранее — следующий уровень и политая клумба: улучшение и полив не ждут сети
    const ahead = next === undefined ? undefined : layer.looks.find((v) => v.key === next)
    if (ahead) [ahead.image, ahead.shadow].forEach(request)
    if (layer.wet) request(layer.wet)
    for (const src of want) {
      const skin = ready(src)
      if (skin) return skin
    }
    return undefined
  }
  /** Картинки, без которых хозяйство из сохранения не показать: их ждёт загрузочный экран. */
  function startUrls(state: GameState | null | undefined) {
    const urls = [boardLayer.src.image, boardLayer.src.shadow]
    const add = (id: string | undefined, key?: string, wet = false) => {
      const layer = id ? layerById.get(id) : undefined
      if (!layer) return
      const src = variants(layer, key)[0]!
      urls.push(src.image, src.shadow)
      if (wet && layer.wet) urls.push(layer.wet)
      if (layer.animation) urls.push(layer.animation.image)
    }
    for (const hive of state?.hives ?? []) add(layerOf(hive), hiveKey(hive))
    for (const bed of state?.flowers ?? []) add(layerOf(bed), bedKey(bed), bed.water > 0)
    if (state?.wellLevel) add('well')
    if (state?.extractor) add('extractor', extractorKey(state.extractor))
    if (state?.shop) add('shop', shopKey(state.shop))
    if (state?.melter) add('melter')
    return [...new Set(urls)]
  }

  // Окружение — сразу той главы, с которой начинается игра: не грузим первое, чтобы тут же заменить.
  const groundUrls = pack.grounds
  const groundFor = (n: number) =>
    Math.max(
      1,
      ...Object.keys(groundUrls)
        .map(Number)
        .filter((k) => k <= n),
    )
  const firstStage = groundFor(initial.stage ?? 1)
  const stageOneGround = pack.ground
  const firstGround = firstStage === 1 ? stageOneGround : groundUrls[firstStage]!
  const first = startUrls(initial.state)
  // Доля для загрузочного экрана: сколько картинок карты уже пришло из ожидаемых.
  const expected =
    3 +
    pack.water.length +
    pack.lanterns.length +
    first.length +
    Number(!!initial.valleyGround) +
    (initial.jar ? 1 : 0) +
    (initial.statue ? 1 : 0)
  let loaded = 0
  const counted = (url: string, layer = true) =>
    fetchImage(url, layer).then((image) => {
      loaded += 1
      onProgress?.(Math.min(1, loaded / expected))
      return image
    })
  const [ground, water, lanterns, , pilotValley, mapRight] = await Promise.all([
    counted(firstGround),
    Promise.all(pack.water.map((url) => counted(url))),
    Promise.all(pack.lanterns.map(async (l) => ({ ...l, image: await counted(l.image, false) }))),
    Promise.all(first.map(async (url) => art.set(url, await counted(url)))),
    initial.valleyGround ? counted(initial.valleyGround, false) : null,
    counted(rightUrl, false),
  ])
  // Цель сценария на Spine: скелет и атлас грузятся до показа карты. Предметы работы над статуей — картинки.
  const goalSpine = initial.jar
    ? { data: await loadHoneyJar(), page: await counted(honeyJarPage, false) }
    : initial.statue
      ? { data: await loadWaxStatue(), page: await counted(waxStatuePage, false) }
      : null
  const pair = async (p: { image: string; shadow: string }) => ({
    image: await counted(p.image, false),
    shadow: await counted(p.shadow, false),
  })
  // предметы вокруг статуи по готовым деталям убраны: на карте меняется только покрывало
  const statueProps: Awaited<ReturnType<typeof pair>>[] = []
  // Пасечник на Spine: сцена не ждёт скелет, пасечник появится, когда загрузится.
  const keeperPack = { meta: keeperMeta(keeperSpine.manifest, KEEPER_SCALE) }
  /** Покупатели на Spine: по скелету на персонажа; масштаб — как у пасечника (рост в экспорте уже на карте). */
  const buyerPack = buyerSpines.length
    ? {
        meta: {
          rows: keeperPack.meta.rows,
          buyers: buyerSpines.map((b) => buyerSkin(b.name, b.manifest, KEEPER_SCALE)),
        },
      }
    : null
  /**
   * Атласы покупателей тяжёлые в памяти (около 10 МБ распакованными): грузим скелет и атлас персонажа, когда он
   * пришёл на карту, и выгружаем, когда на карте его больше нет.
   */
  const buyerArt = new Map<string, { data: SkeletonData | null; image: Picture | null }>()
  let parcelPage: Promise<Picture> | null = null
  const parcelSheet = () => (parcelPage ??= fetchImage(PACKING.parcel, false))
  function wantSheets(skin: BuyerSkin) {
    if (buyerArt.has(skin.name)) return
    const spine = buyerSpines.find((b) => b.name === skin.name)
    if (!spine) return
    const sheet: { data: SkeletonData | null; image: Picture | null } = { data: null, image: null }
    buyerArt.set(skin.name, sheet)
    void Promise.all([spine.load(), load(spine.page), parcelSheet()])
      .then(([data, image, parcel]) => {
        // пока грузилось, посетитель мог уйти — тогда атлас не нужен
        if (buyerArt.get(skin.name) !== sheet || disposed) return
        // В руках покупателя — тот же ящик, что пасечник упаковал на столе.
        replaceSlot(data, 'parcel', parcel, parcelParts(skin.name))
        sheet.data = data
        sheet.image = gradeImage(image, MAP_GRADE)
        invalidation.invalidateActors()
      })
      .catch(() => buyerArt.delete(skin.name))
  }
  /** Выгрузить атласы персонажей, которых нет на карте. */
  function dropSheets() {
    const used = new Set(visitors.map((x) => x.skin.name))
    for (const [name, art] of buyerArt)
      if (!used.has(name)) {
        if (art.image instanceof HTMLCanvasElement) art.image.width = art.image.height = 0
        buyerArt.delete(name)
      }
  }
  const farm = farmGeometry(pack.manifest)
  /** Слой во всю карту: обрезанный ставится на своё место. */
  const blitLayer = (context: CanvasRenderingContext2D, image: Picture) => {
    const at = placement.get(image)
    if (at) context.drawImage(image, at.x, at.y)
    else context.drawImage(image, 0, 0, frame.width, frame.height)
  }
  /** Кусок слоя в прямоугольнике карты (x, y, w, h) — там же, где он лежит в кадре. */
  const blitPart = (context: CanvasRenderingContext2D, image: Picture, x: number, y: number, w: number, h: number) => {
    const at = placement.get(image) ?? { x: 0, y: 0 }
    const x0 = Math.max(x, at.x),
      y0 = Math.max(y, at.y),
      x1 = Math.min(x + w, at.x + image.width),
      y1 = Math.min(y + h, at.y + image.height)
    if (x1 > x0 && y1 > y0) context.drawImage(image, x0 - at.x, y0 - at.y, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0)
  }
  type Skin = { image: Picture; shadow: Picture }
  type Layer = {
    kind: LayerKind
    offset: { x: number; y: number }
    size?: { width: number; height: number }
    id?: string
    /** Адреса картинок: сам слой, политая клумба, уровни улья, анимация. Загружаются по надобности. */
    src: { image: string; shadow: string }
    wet: string | null
    /** Виды по ключу: улей и клумба — сорт-уровень, лавка — уровень. look — тип вида (null — один вид). */
    looks: { key: string; image: string; shadow: string }[]
    look: LookKind | null
    animation: {
      image: string
      x: number
      y: number
      width: number
      height: number
      frames: number
      fps: number
    } | null
  }
  const layers: { ground: Picture } = { ground }
  // Окружение главы грузится, когда глава открывается; до загрузки остаётся прежнее.
  let stage = initial.stage ?? 1,
    groundStage = firstStage
  const grounds = new Map<number, Picture>([[firstStage, ground]])
  function useStage(next: number) {
    const want = groundFor(next)
    stage = next
    if (want === groundStage) return
    const ready = grounds.get(want)
    if (ready) {
      layers.ground = ready
      groundStage = want
      // В памяти держим только нынешнее окружение: кадр карты — 14 МБ.
      for (const key of [...grounds.keys()]) if (key !== want) grounds.delete(key)
      return
    }
    void fetchImage(want === 1 ? stageOneGround : groundUrls[want]!).then((image) => {
      grounds.set(want, image)
      if (stage >= want) useStage(stage)
    })
  }
  const projectPoint = (p: Point3) => project(p, frame)
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-label', t('buildings.scene.canvasLabel'))
  const offLocale = onLocaleChange(() => canvas.setAttribute('aria-label', t('buildings.scene.canvasLabel')))
  canvas.setAttribute('role', 'img')
  const backgroundCanvas = document.createElement('canvas')
  backgroundCanvas.setAttribute('aria-hidden', 'true')
  backgroundCanvas.style.pointerEvents = 'none'
  for (const surface of [backgroundCanvas, canvas])
    Object.assign(surface.style, { position: 'absolute', left: '0', top: '0' })
  const backgroundCtx = backgroundCanvas.getContext('2d')!
  // Котик-пчёлка летит над значками построек (доска заказов, мёд): у него свой холст выше слоя значков
  // и под панелями интерфейса; щелчки проходят насквозь к карте.
  const catCanvas = document.createElement('canvas')
  catCanvas.setAttribute('aria-hidden', 'true')
  Object.assign(catCanvas.style, { position: 'absolute', left: '0', top: '0', zIndex: '2', pointerEvents: 'none' })
  const catCtx = catCanvas.getContext('2d')!
  let catPainted = false
  let mapHeight = frame.height
  const RIGHT_OVERLAP = 64
  const mapWidth = frame.width - RIGHT_OVERLAP + mapRight.width
  /**
   * Пробная сцена лавандовой долины: готовая картинка ровно под кадром.
   */
  let valleyGround: Picture | null = pilotValley,
    valleyTop = frame.height,
    valleyShown = false
  const staticCanvas = document.createElement('canvas')
  staticCanvas.width = mapWidth
  staticCanvas.height = frame.height
  const staticCtx = staticCanvas.getContext('2d')!
  const invalidation = new FrameInvalidation()
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Браузер не поддерживает Canvas 2D.')
  function hitMask(kind: LayerKind, mask: Picture, x: number, y: number, renderWidth: number, renderHeight: number) {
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
  // Маски нажатия строятся при первом обращении: у каждого вида постройки (уровень улья, мокрая клумба) своя.
  const masks = new Map<Picture, ReturnType<typeof hitMask>>()
  /** Пересекает ли непрозрачная часть постройки прямоугольник кадра: лишние drawImage дороги. */
  const touches = (
    item: { layer: Layer; skin: { image: Picture }; hit?: Picture; ghost?: true },
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    // будущая площадка полупрозрачна: повторный кусок поверх фигур лёг бы вторым слоем и стал бы плотнее
    if (item.ghost) return false
    const mask = maskOf(item.layer, item.hit ?? item.skin.image),
      c = mask.crop,
      bx = mask.x + (c.x / mask.width) * mask.renderWidth,
      by = mask.y + (c.y / mask.height) * mask.renderHeight
    return (
      bx < x + w &&
      by < y + h &&
      bx + (c.width / mask.width) * mask.renderWidth > x &&
      by + (c.height / mask.height) * mask.renderHeight > y
    )
  }
  const maskOf = (layer: Layer, image: Picture) =>
    masks.get(image) ??
    masks
      .set(
        image,
        hitMask(
          layer.kind,
          image,
          ...((at) =>
            at
              ? ([at.x, at.y, image.width, image.height] as const)
              : ([
                  layer.offset.x,
                  layer.offset.y,
                  layer.size?.width ?? frame.width,
                  layer.size?.height ?? frame.height,
                ] as const))(placement.get(image)),
        ),
      )
      .get(image)!
  const boardMask = maskOf(boardLayer, art.get(boardLayer.src.image)!)
  const anchorOf = (id: string) => farm.places.get(id)!.anchor
  /** Постройка на карте: слой, её вид (уровень улья, политая клумба) и объект игры. */
  interface Placed {
    layer: Layer
    skin: Skin
    gameId?: number
    key: string
    /** Картинка для нажатия, если вид меняется часто (банка с мёдом): маска строится по ней один раз. */
    hit?: Picture
    /** Только вид (будущая площадка фестиваля): не нажимается, пасечник к ней не ходит. */
    ghost?: true
  }
  // --- Большая банка: мёд под стеклом рисуется кодом, банка — два слоя Blender (за полостью и спереди) ---
  /** Наполнение банки 0…1; null — банки нет (кампания). */
  let jarFill: number | null = null
  /**
   * Цель сценария на точке площадки фестиваля: большая банка или восковая статуя — скелеты Spine. В статичном слое
   * карты — только тени (и маска нажатия), сам скелет рисуется поверх, как постройки на Spine (drawGoal).
   */
  const goalAnchor = pack.manifest.objects.find((o) => o.id === 'festival')?.anchor.pixel
  const goalScale = frame.width / frame.ortho / 400 // экспорт — 400 px на метр
  const goalArt =
    goalSpine &&
    goalAnchor &&
    (() => {
      const { data, page } = goalSpine
      const [ax, ay] = goalAnchor,
        b = data.bounds
      const x0 = Math.floor(ax + b.x * goalScale),
        y0 = Math.floor(ay - (b.y + b.height) * goalScale)
      const make = () => {
        const c = document.createElement('canvas')
        c.width = Math.ceil(b.width * goalScale) + 2
        c.height = Math.ceil(b.height * goalScale) + 2
        placement.set(c, { x: x0, y: y0 })
        return c
      }
      const view = make(),
        shade = make(),
        hit = make()
      const origin = { x: ax - x0, y: ay - y0, scale: goalScale }
      const body = new Set(['shadow']),
        shadowOnly = new Set(data.slots.map((s) => s.name).filter((n) => n !== 'shadow'))
      const putProp = (target: HTMLCanvasElement, p: Picture) => {
        const at = placement.get(p)!
        target.getContext('2d')!.drawImage(p, at.x - x0, at.y - y0)
      }
      if (initial.jar) drawSkeleton(hit.getContext('2d')!, data, page, 'Idle', 0, origin, body, undefined, honeyPose(1))
      else {
        drawSkeleton(hit.getContext('2d')!, data, page, 'Idle', 0, origin, body, 'Veiled-6')
        for (const p of statueProps) putProp(hit, p.image)
      }
      let drawn = ''
      /** Тени: у банки — всегда, у статуи — с постаментом, плюс тени готовых предметов. */
      const paint = () => {
        const s = production?.statue
        const props = s?.pedestal ? Math.min(statueProps.length, s.parts.length) : 0
        const key = initial.jar ? 'jar' : `${!!s?.pedestal}|${props}`
        if (key === drawn) return key
        drawn = key
        const g = shade.getContext('2d')!
        g.clearRect(0, 0, shade.width, shade.height)
        if (initial.jar || s?.pedestal) drawSkeleton(g, data, page, 'Idle', 0, origin, shadowOnly, 'Pedestal')
        for (const p of statueProps.slice(0, props)) putProp(shade, p.shadow)
        return key
      }
      return { view, hit, paint, shadow: shade, rect: { x: x0, y: y0, width: view.width, height: view.height } }
    })()
  /** Уровень наряда площадки: пройденные этапы, после праздника — 3. */
  const festivalLevel = () => Math.max(0, Math.min(3, interaction.festivalLevel ?? 0))
  const festivalSpineReady = () => typeof skeletons.get('festival') === 'object'
  /** Пустой холст размером со слой и на его месте: площадку рисует скелет, слой остаётся для глубины и нажатий. */
  const blanks = new WeakMap<Picture, HTMLCanvasElement>()
  const blankOf = (image: Picture) => {
    let c = blanks.get(image)
    if (!c) {
      c = document.createElement('canvas')
      c.width = image.width
      c.height = image.height
      const at = placement.get(image)
      if (at) placement.set(c, at)
      blanks.set(image, c)
    }
    return c
  }
  /** Полупрозрачная копия слоя на его месте: будущая площадка фестиваля, пока копится мёд. */
  const ghosts = new WeakMap<Picture, HTMLCanvasElement>()
  const ghostOf = (image: Picture) => {
    let c = ghosts.get(image)
    if (!c) {
      c = document.createElement('canvas')
      c.width = image.width
      c.height = image.height
      const g = c.getContext('2d')!
      g.globalAlpha = 0.45
      g.drawImage(image as CanvasImageSource, 0, 0)
      const at = placement.get(image)
      if (at) placement.set(c, at)
      ghosts.set(image, c)
    }
    return c
  }
  const pictureIds = new WeakMap<Picture, number>()
  let pictureCount = 0
  const pictureId = (p: Picture) => pictureIds.get(p) ?? pictureIds.set(p, ++pictureCount).get(p)!
  /** Постройки меняются редко, а спрашивают их много раз за кадр: список пересобирается, только когда меняется их вид. */
  let placedMemo: { signature: string; list: Placed[]; key: string } | null = null
  const placedSignature = () => {
    if (!production) return `-:${artVersion}`
    const p = production
    let sig = `${artVersion}|${p.wellLevel}|${!!p.extractor || !!p.statue?.workshop}|${!!p.shop}|${!!p.melter}|${interaction.festival ?? ''}:${festivalLevel()}:${festivalSpineReady()}:${interaction.festivalDream ?? ''}|${jarFill !== null}|`
    for (const h of p.hives) sig += `h${h.id}:${h.x},${h.y}:${hiveKey(h)};`
    for (const b of p.flowers) sig += `f${b.id}:${b.x},${b.y}:${bedKey(b)}:${b.water > 0};`
    if (p.shop) sig += `s${shopKey(p.shop)}`
    if (p.extractor) sig += `x${extractorKey(p.extractor)}`
    return sig
  }
  function placed(): Placed[] {
    const signature = placedSignature()
    if (placedMemo?.signature === signature) return placedMemo.list
    const list = buildPlaced()
    // В ключе статичного слоя — какие картинки показаны: догруженный заранее уровень улья его не меняет.
    placedMemo = { signature, list, key: list.map((p) => `${p.key}#${pictureId(p.skin.image)}`).join(';') }
    return list
  }
  function buildPlaced(): Placed[] {
    const list: Placed[] = []
    /**
     * Площадка фестиваля в кампании наряжается по этапам: тень и нажатие — по слою уровня, саму площадку рисует
     * скелет (drawFestival), пока он не загрузился — слой уровня. В историях на её месте банка или статуя.
     */
    const putFestival = () => {
      const layer = layerById.get('festival')
      if (initial.jar || initial.statue || !layer) return put('festival')
      const level = festivalLevel(),
        hit = pic(FESTIVAL_LAYERS[level]!),
        shadow = pic(FESTIVAL_SHADOWS[level]!)
      if (!hit || !shadow) return put('festival')
      const image = festivalSpineReady() ? blankOf(hit) : hit
      list.push({ layer, skin: { image, shadow }, hit, key: `festival:${level}` })
    }
    const put = (id: string | undefined, gameId?: number, key?: string, wet = false, next?: string) => {
      const layer = id ? layerById.get(id) : undefined
      if (!layer) return
      const skin = look(layer, key, wet, next)
      if (skin) list.push({ layer, gameId, skin, key: `${id}:${key ?? ''}:${wet}` })
    }
    if (production) {
      for (const hive of production.hives)
        put(layerOf(hive), hive.id, hiveKey(hive), false, hiveKey({ ...hive, level: hive.level + 1 }))
      for (const bed of production.flowers)
        put(layerOf(bed), bed.id, bedKey(bed), bed.water > 0, bedKey({ ...bed, level: bed.level + 1 }))
      if (production.wellLevel > 0) put('well')
      if (production.extractor)
        put(
          'extractor',
          undefined,
          extractorKey(production.extractor),
          false,
          extractorKey({ level: production.extractor.level + 1 }),
        )
      else if (production.statue?.workshop) put('extractor')
      if (production.shop)
        put('shop', undefined, shopKey(production.shop), false, shopKey({ level: production.shop.level + 1 }))
      if (production.melter) put('melter')
      if (interaction.festival && interaction.festival !== 'none') putFestival()
      else if (interaction.festivalDream !== undefined && !initial.jar && !initial.statue) {
        // мёд к фестивалю копится — на пустом месте проступает будущий праздник, с каждой третью наряднее
        const layer = layerById.get('festival'),
          level = Math.max(0, Math.min(3, interaction.festivalDream)),
          image = pic(FESTIVAL_LAYERS[level]!),
          shadow = pic(FESTIVAL_SHADOWS[level]!)
        if (layer && image && shadow)
          list.push({
            layer,
            skin: { image: ghostOf(image), shadow: ghostOf(shadow) },
            key: `dream:${level}`,
            ghost: true,
          })
      }
      // Банка стоит на точке площадки фестиваля (в планировке сценария — на месте колодца) и сортируется по глубине.
      const place = layerById.get('festival')
      // Холст банки один на все уровни мёда: наполнение перерисовывает его и только его место на карте.
      if (goalArt && jarFill !== null && place)
        list.push({ layer: place, skin: { image: goalArt.view, shadow: goalArt.shadow }, key: 'jar', hit: goalArt.hit })
    }
    // Дальние постройки рисуются раньше ближних.
    const depth = (p: Placed) => projectPoint(anchorOf(p.layer.id!)).y
    return list.sort((a, b) => depth(a) - depth(b))
  }
  const boardVisible = () => interaction.boardOwned === true
  host.append(backgroundCanvas, canvas, catCanvas)
  let options = { ...initial },
    seconds = 1.6,
    previous: number | null = null,
    disposed = false,
    raf = 0
  let production: GameState | null = null,
    interpolation = 0,
    productionRevision = -1
  const beeRoutes = new Map<number, BeeVisualRoute>()
  // Пасечник: дом у крыльца на первой дорожке. Дела от игры — осмотреть новое, отнести мёд домой
  // и ящик к доске заказов; без дел бродит между постройками.
  // Дорожки по главам: пасечник ходит по тем, что уже видны на карте (глава окружения ≥ главы дорожки).
  const walk = createWalkWorld(pack.manifest, farm.places, lanterns, frame)
  /** Стол упаковки у доски: где стоит пасечник, где стол и покупатель. */
  const packing = packingSpots()
  const pathsUpTo = walk.pathsUpTo
  /** Дорожки открытых глав — по ним ходят покупатели (пасечник получает тот же граф). */
  let walkGraph = pathGraph(pathsUpTo(1))
  const home = walk.home
  let keeperObstacles: Obstacle[] = []
  let obstacleKey = ''
  let keeperGroundStage = groundStage
  walkGraph = pathGraph(pathsUpTo(keeperGroundStage))
  /** Где стоять у постройки: перед входом, за пределами всех оснований. */
  const spotOf = (id: string) => walk.spotOf(id, keeperObstacles)
  /**
   * Лавка у дома. Нарисованная в окружении мала для пасечника (он вдвое крупнее карты) — поверх неё
   * ставим свою, покрупнее (assets/blender/bench). Сиденье смотрит в −y на земле (SW на экране).
   */
  const benchAt = walk.benchAt
  let benchImage: Picture | null = null
  if (benchAt)
    void load(benchUrl)
      .then((image) => (benchImage = gradeImage(image, MAP_GRADE)))
      .catch(() => undefined)
  const benchSeat = () => {
    if (!benchAt) return undefined
    // таз — над серединой сиденья, чуть впереди центра лавки
    const seat = { x: benchAt.x, y: benchAt.y - 0.05 }
    return { seat, front: { x: seat.x, y: seat.y - 0.85 } }
  }
  const keeper =
    keeperPack &&
    createKeeper(walkGraph, home, keeperPack.meta, {
      scale: KEEPER_SCALE,
      obstacles: () => keeperObstacles,
      bench: benchSeat(),
      spots: () =>
        [...placed().flatMap((p) => (p.ghost ? [] : [p.layer.id!])), ...(boardVisible() ? ['board'] : [])]
          .map(spotOf)
          .filter((s): s is NonNullable<typeof s> => s !== null),
    })
  let keeperSeen: {
    keys: Set<string>
    honey: Map<number, number>
    water: Map<number, number>
    orders: number
    board: boolean
    made: number
  } | null = null
  /** С лавкой мёд забирается сам: пасечник время от времени носит ящики от ульев к лавке. */
  let shopHoney = 0,
    shopTurn = 0
  const keeperJob = (kind: 'look' | 'carry', id: string, label: string, to?: Ground) => {
    const spot = spotOf(id)
    if (keeper && spot) keeper.add({ kind, ...spot, label, ...(to ? { to } : {}) })
  }
  /** Что изменилось в игре — то пасечник и делает. */
  function syncKeeper(dt: number) {
    if (!keeper) return
    if (keeperGroundStage !== groundStage) {
      keeperGroundStage = groundStage
      walkGraph = pathGraph(pathsUpTo(keeperGroundStage))
      keeper.setGraph(walkGraph)
    }
    const items = placed()
    const obstacleIds = [
      'cottage',
      ...items.flatMap((item) => (item.ghost ? [] : [item.layer.id!])),
      ...(boardVisible() ? ['board'] : []),
    ]
    const key = keeperGroundStage + ':' + obstacleIds.join(',')
    if (key !== obstacleKey) {
      obstacleKey = key
      keeperObstacles = walk.obstacles(obstacleIds, keeperGroundStage)
      // стол упаковки у доски: обходят его, но пасечник встаёт вплотную к нему сзади
      if (boardVisible()) keeperObstacles.push({ at: packing.table, half: { x: 0.8, y: 0.4 } })
      keeper.refreshObstacles()
    }
    if (production) {
      const keys = new Set(items.map((p) => p.key.replace(/:(true|false)$/, ''))),
        honey = new Map(production.hives.map((h) => [h.id, h.honey])),
        water = new Map(production.flowers.map((f) => [f.id, f.water])),
        orders = Object.values(production.stats.ordersByVariety).reduce((a, b) => a + b, 0),
        board = interaction.boardOwned === true,
        made = production.stats.honeyProduced
      if (keeperSeen) {
        for (const key of keys)
          if (!keeperSeen.keys.has(key)) keeperJob('look', key.split(':')[0]!, t('buildings.keeper.inspect'))
        if (board && !keeperSeen.board) keeperJob('look', 'board', t('buildings.keeper.inspectBoard'))
        for (const hive of production.hives) {
          const before = keeperSeen.honey.get(hive.id),
            id = layerOf(hive)
          if (before !== undefined && hive.honey < before && id) keeperJob('carry', id, t('buildings.keeper.honeyHome'))
        }
        for (const bed of production.flowers) {
          const before = keeperSeen.water.get(bed.id),
            id = layerOf(bed)
          if (before !== undefined && before <= 0 && bed.water > 0 && id)
            keeperJob('look', id, t('buildings.keeper.checkWater'))
        }
        if (orders > keeperSeen.orders) {
          // Заказ оплачен: покупатель забирает посылку. Без покупателей (праздничный набор, нет атласов) —
          // пасечник, как раньше, относит ящик к доске.
          const visit = visitors.find((x) => x.order !== undefined && !x.v.paid)
          const boardSpot = spotOf('board')
          if (visit) visit.v.pay()
          else if (boardSpot)
            keeper.add({
              kind: 'carry',
              at: home,
              face: home,
              to: boardSpot.at,
              label: t('buildings.keeper.crateToBoard'),
            })
        }
        const shopSpot = production.shop && spotOf('shop')
        if (shopSpot) {
          shopHoney += made - keeperSeen.made
          const hives = production.hives.map(layerOf).filter((id): id is string => !!id)
          if (shopHoney >= KEEPER_SHOP_BATCH && !keeper.busy && hives.length) {
            shopHoney = 0
            keeperJob('carry', hives[shopTurn++ % hives.length]!, t('buildings.keeper.honeyToShop'), shopSpot.at)
          }
        }
      }
      keeperSeen = { keys, honey, water, orders, board, made }
    } else keeperSeen = null
    // шагами не длиннее 0,05 с: на телефоне кадр бывает реже 20 к/с — урезанное время замедляло пасечника
    for (let left = Math.min(dt, 0.5); left > 0; left -= 0.05) keeper.update(Math.min(left, 0.05))
  }
  // --- Покупатели и гости праздника ---
  /** Заказ ждёт покупатель — он приходит с края карты; гости праздника танцуют у площадки. */
  const visitors: {
    v: Visitor
    skin: BuyerSkin
    role: 'buyer' | 'guest'
    order?: number
    /** Куда пасечник несёт посылку. */
    keeperTo?: Ground
    called?: boolean
  }[] = []
  /**
   * Откуда приходят покупатели и куда уходят: из-за края карты по дороге через мост (в игре покупатель идёт
   * той же дорогой). Конец дороги за мостом продлеваем, пока фигура целиком не скроется за краем кадра.
   */
  const yardGate = (() => {
    const bridge = pack.manifest.points.bridge_far?.world
    // дорога через мост: уходит за край кадра
    const road =
      bridge &&
      (pack.manifest.paths ?? []).find(
        (p) => p.chapter <= 1 && p.world.some(([x, y]) => Math.hypot(x - bridge[0]!, y - bridge[1]!) < 0.05),
      )
    if (!road || road.world.length < 2) return () => farthestEnd(walkGraph, home)
    const [ax, ay] = road.world.at(-2)!,
      [bx, by] = road.world.at(-1)!,
      d = Math.hypot(bx - ax, by - ay) || 1
    const out = (q: Ground) => {
      const p = projectPoint({ ...q, z: 0 }),
        margin = 0.1 * frame.width // запас на рост фигуры
      return p.x < -margin || p.x > frame.width + margin || p.y < -margin || p.y > frame.height + margin
    }
    let gate = { x: bx, y: by }
    for (let i = 0; i < 40 && !out(gate); i++)
      gate = { x: gate.x + ((bx - ax) / d) * 0.5, y: gate.y + ((by - ay) / d) * 0.5 }
    return () => gate
  })()
  const skinFor = (n: number) => buyerPack!.meta.buyers[n % buyerPack!.meta.buyers.length]!
  /** Где покупатель ждёт посылку и куда её подносит пасечник: у доски заказов (без неё — у лавки или крыльца). */
  function meeting() {
    // у доски — стол упаковки: пасечник за ним, покупатель перед ним
    if (boardVisible())
      return { buyer: clearPoint(packing.buyer, keeperObstacles) ?? packing.buyer, keeper: packing.keeper }
    for (const id of ['board', 'shop']) {
      const place =
          id === 'board'
            ? boardVisible()
              ? farm.places.get('board')
              : undefined
            : production?.shop
              ? farm.places.get('shop')
              : undefined,
        spot = place && spotOf(id)
      if (!place || !spot) continue
      const dx = spot.at.x - place.anchor.x,
        dy = spot.at.y - place.anchor.y,
        d = Math.hypot(dx, dy) || 1
      const buyer = { x: spot.at.x + (dx / d) * 1.4, y: spot.at.y + (dy / d) * 1.4 } // фигуры вдвое крупнее карты
      return { buyer: clearPoint(buyer, keeperObstacles) ?? buyer, keeper: spot.at }
    }
    const way = route(walkGraph, home, farthestEnd(walkGraph, home)).find(
      (p) => Math.hypot(p.x - home.x, p.y - home.y) > 0.3,
    )
    const dx = (way?.x ?? home.x + 1) - home.x,
      dy = (way?.y ?? home.y - 1) - home.y,
      d = Math.hypot(dx, dy) || 1
    return {
      buyer: { x: home.x + (dx / d) * 1.1, y: home.y + (dy / d) * 1.1 },
      keeper: { x: home.x + (dx / d) * 0.3, y: home.y + (dy / d) * 0.3 },
    }
  }
  /**
   * Заказ на карте идёт по часам игры: упаковали — пасечник несёт посылку к доске и ждёт с ней;
   * покупатель приходит к доске тогда же, когда в игре; передача — берёт посылку и уносит.
   */
  type Handoff = {
    visit?: (typeof visitors)[number]
    over: boolean
    missing: number
    handless?: boolean
    paced?: boolean
    /**
     * Стол у доски, секунды сцены: at — взялся за упаковку, wait — ждёт покупателя, give — передаёт ящик,
     * took — покупатель взял его (с этого кадра клип передачи идёт дальше), done — отпустили пасечника.
     */
    pack?: { clip: PackClip; at?: number; wait?: number; wave?: number; give?: number; took?: number; done?: boolean }
  }
  const handoffs = new Map<number, Handoff>()
  type Pack = NonNullable<Handoff['pack']>
  /** Кадр передачи: до кадра handoff — пока покупатель не взял ящик, дальше — от его «взял». */
  const giveFrame = (p: Pack) =>
    p.took === undefined
      ? Math.min(GIVE_CLIP.handoff, Math.floor((seconds - p.give!) * PACKING.fps))
      : GIVE_CLIP.handoff + Math.floor((seconds - p.took) * PACKING.fps)
  /** Пасечник за столом нарисован в клипах стола, а не на Spine: от упаковки до конца передачи. */
  const packingNow = () => {
    for (const h of handoffs.values()) if (h.pack?.at !== undefined && !h.over && !h.pack.done) return h.pack
    return null
  }
  /** Что стоит на столе упаковки сейчас (кадр атласа). */
  function tableCell() {
    for (const h of handoffs.values()) {
      const p = h.pack
      if (!p || h.over || p.done) continue
      if (p.at === undefined) return packingCell(gatheringState(1))
      if (p.give !== undefined) return giveCell(giveFrame(p))
      if (p.wait !== undefined) return waitCell(seconds - p.wait, p.wave === undefined ? undefined : seconds - p.wave)
      return packingCell({ clip: p.clip, frame: clipFrame(p.clip, seconds - p.at) })
    }
    const crate = interaction.crate
    return packingCell(crate ? gatheringState(crate.fill) : 'bare')
  }
  /**
   * Ход пасечника за столом, каждый кадр, пока он там: упаковка → спокойное ожидание → один взмах подошедшему
   * покупателю → передача. true — отпустить пасечника.
   */
  function packStep(h: Handoff, p: Pack) {
    if (h.over) return true
    if (p.at === undefined) {
      p.at = seconds
      initial.onSound?.('parcel')
    }
    if (seconds - p.at < clipSeconds(p.clip)) return false
    const v = h.visit?.v
    if (p.give === undefined) {
      p.wait ??= p.at + clipSeconds(p.clip)
      // покупатель подошёл и заплатил: пасечник машет ему один раз и протягивает ящик
      if (v?.waiting && v.paid) {
        if (p.wave === undefined) {
          if (waveReady(seconds - p.wait)) p.wave = seconds
        } else if (waveDone(seconds - p.wave)) {
          p.give = seconds
          v.hand()
        }
      }
      return false
    }
    if (p.took === undefined) {
      if ((seconds - p.give) * PACKING.fps >= GIVE_CLIP.handoff && (v?.took ?? true)) p.took = seconds
      return false
    }
    // проводил покупателя взглядом и помахал вслед — теперь можно идти дальше
    if (giveFrame(p) < GIVE_CLIP.frames) return false
    p.done = true
    return true
  }
  /** Пасечник — к столу у доски: упаковать заказ, дождаться покупателя и передать ящик. */
  function sendToTable(h: Handoff) {
    const pack = h.pack
    if (!keeper || !pack) return
    keeper.rush({
      kind: 'pack',
      label: t('buildings.keeper.packOrder'),
      at: packing.keeper,
      face: packing.table,
      holdFace: packing.buyer,
      hold: () => packStep(h, pack),
    })
  }
  function syncVisitors(dt: number) {
    if (!buyerPack) return
    const order = interaction.order
    if (order && production) {
      let handoff = handoffs.get(order.id)
      if (!handoff) {
        handoff = { over: false, missing: 0 }
        handoffs.set(order.id, handoff)
        const m = meeting(),
          h = handoff
        if (boardVisible() && keeper) {
          // Заказ собран: пасечник идёт к столу у доски и упаковывает ящик (клип со столом), потом ждёт покупателя.
          h.pack = { clip: interaction.crate?.wax ? 'wax' : 'jars' }
          sendToTable(h)
        }
        // Упаковали — пасечник сразу, откуда стоит, несёт посылку к доске (в игре он упаковывает её там же)
        // и держит, пока покупатель не возьмёт или заказ не отменят. Пока держит у доски — посылку можно брать.
        const from = keeper?.pose().point
        if (!h.pack)
          keeper?.rush({
            kind: 'carry',
            prop: 'parcel',
            label: t('buildings.keeper.giveParcel'),
            at: from ?? home,
            face: m.keeper,
            to: m.keeper,
            holdFace: m.buyer,
            hold: () => {
              h.visit?.v.hand()
              return h.over || (h.visit?.v.took ?? false)
            },
          })
        if (!keeper) handoff.handless = true
      }
      // упаковка не начата, а дела «упаковать» у пасечника нет (потерялось по дороге) — зовём к столу снова
      if (handoff.pack && handoff.pack.at === undefined && !handoff.over && keeper && !keeper.has('pack'))
        sendToTable(handoff)
      // покупатель выходит из-за края карты, как только заказ упакован: путь на карте длиннее, чем в игре
      if (!handoff.visit) {
        const m = meeting(),
          skin = skinFor(order.id)
        const v = createVisitor({
          graph: walkGraph,
          skin,
          rows: buyerPack.meta.rows,
          exit: () => yardGate(),
          spot: { at: m.buyer, face: m.keeper },
          kind: 'buyer',
          scale: KEEPER_SCALE,
          obstacles: () => keeperObstacles,
        })
        handoff.visit = { v, skin, role: 'buyer', order: order.id }
        // без пасечника на карте посылку некому поднести — покупатель возьмёт сам
        if (handoff.handless) v.hand()
        visitors.push(handoff.visit)
        wantSheets(skin)
      }
      // в игре покупатель вышел с моста — на карте он подгоняет шаг, чтобы прийти тогда же
      if (order.phase !== 'packing' && !handoff.paced) {
        handoff.paced = true
        handoff.visit.v.arriveIn(order.eta ?? 0)
      }
      // передача в игре началась — заказ оплачен; берёт покупатель, когда пасечник рядом с посылкой
      if (order.phase === 'handover' && handoff.visit && !handoff.visit.v.paid) handoff.visit.v.pay()
    }
    for (const [id, handoff] of handoffs) {
      if (id === order?.id) continue
      // заказа больше нет: оплачен (покупатель уже заплатил в syncKeeper) или отменён;
      // оплата доходит до сцены вместе с ходом игры — даём ей полторы секунды
      handoff.missing += dt
      if (!handoff.visit?.v.paid && handoff.missing > 1.5) {
        handoff.visit?.v.cancel()
        handoff.over = true
      }
      // за столом пасечник ещё машет вслед — запись нужна, пока не кончится клип передачи
      const atTable = handoff.pack?.at !== undefined && !handoff.pack.done && !handoff.over
      if ((handoff.over || handoff.visit?.v.took) && !atTable) handoffs.delete(id)
    }
    for (const x of visitors) {
      const before = x.v.pose().anim
      x.v.update(dt)
      const now = x.v.pose().anim
      if (now !== before && x.role === 'buyer' && (now === 'greet' || now === 'take'))
        initial.onSound?.(now === 'greet' ? 'greet' : 'parcel')
      // покупатель из чита: посылку пасечник несёт, когда тот уже ждёт
      if (x.order === undefined && x.role === 'buyer' && x.v.waiting && !x.called && x.keeperTo) {
        x.called = true
        const v = x.v
        keeper?.add({
          kind: 'carry',
          prop: 'parcel',
          label: t('buildings.keeper.carryParcel'),
          at: home,
          face: home,
          to: x.keeperTo,
          done: () => v.hand(),
        })
        if (!keeper) v.hand()
      }
    }
    const before = visitors.length
    for (let i = visitors.length - 1; i >= 0; i--) if (visitors[i]!.v.done) visitors.splice(i, 1)
    if (visitors.length < before) dropSheets()
  }
  /** Гости праздника: полукругом перед площадкой, лицом к камере. */
  function partyCrowd(id: string) {
    const place = farm.places.get(id)
    if (!place || !buyerPack) return
    // к камере на земле — (1, −1), вправо по экрану — (1, 1)
    const toCam = { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
      side = { x: Math.SQRT1_2, y: Math.SQRT1_2 },
      // на телефоне гостей меньше: каждый — ещё несколько атласов в памяти
      n = Math.min(COARSE ? 4 : 6, buyerPack.meta.buyers.length),
      exit = () => yardGate(),
      shift = Math.floor(Math.random() * buyerPack.meta.buyers.length)
    // свободные места перед площадкой: не в постройках и грядках и не друг в друге; ближние к площадке — первыми
    const spots: Ground[] = []
    const candidates: Ground[] = []
    for (let depth = 1.6; depth <= 5; depth += 0.45)
      for (let across = -3.2; across <= 3.2; across += 0.55)
        candidates.push({
          x: place.anchor.x + toCam.x * depth + side.x * across,
          y: place.anchor.y + toCam.y * depth + side.y * across,
        })
    candidates.sort(
      (a, b) =>
        Math.hypot(a.x - place.anchor.x, a.y - place.anchor.y) - Math.hypot(b.x - place.anchor.x, b.y - place.anchor.y),
    )
    for (const c of candidates) {
      if (spots.length >= n) break
      if (blocked(c, keeperObstacles)) continue
      if (spots.some((q) => Math.hypot(c.x - q.x, c.y - q.y) < 1)) continue
      spots.push(c)
    }
    spots.forEach((at, i) => {
      const skin = skinFor(i + shift)
      visitors.push({
        v: createVisitor({
          graph: walkGraph,
          skin,
          rows: buyerPack.meta.rows,
          exit,
          spot: { at, face: place.anchor },
          kind: 'guest',
          scale: KEEPER_SCALE,
          obstacles: () => keeperObstacles,
        }),
        skin,
        role: 'guest',
      })
      wantSheets(skin)
    })
  }
  /** Фигура на карте: кадр атласа и точка стоп на земле. */
  type Figure = {
    point: Ground
    sheet: Picture
    sx: number
    sy: number
    frame: [number, number]
    pivot: [number, number]
    ppm: number
    /** Во сколько раз крупнее масштаба карты (фигуры — KEEPER_SCALE, лавка — 1). */
    scale?: number
    /** Точка для порядка рисования, если не совпадает с point (лавка — по спинке, чтобы сидящий был перед ней). */
    depth?: Ground
    /** Тень уже нарисована в картинке. */
    baked?: boolean
    /** Фигура на Spine (пасечник): sheet — страница атласа, начало скелета — в point, тень — слот shadow. */
    spine?: { data: SkeletonData; animation: string; time: number; skin: string }
  }
  /** Лавка, пасечник и посетители, у кого атласы уже загружены. */
  function figures(): Figure[] {
    const out: Figure[] = []
    if (benchAt && benchImage)
      out.push({
        point: benchAt,
        sheet: benchImage,
        sx: 0,
        sy: 0,
        frame: [benchImage.width, benchImage.height],
        pivot: benchRig.pivot as [number, number],
        ppm: benchRig.pixels_per_meter,
        scale: 1,
        depth: { x: benchAt.x, y: benchAt.y + 0.25 },
        baked: true,
      })
    const table = boardVisible() && pic(COARSE ? PACKING.half : PACKING.atlas)
    if (table) {
      // на телефоне атлас вдвое меньше: и ячейка, и пикселей на метр
      const k = COARSE ? 0.5 : 1,
        { sx, sy } = cellRect(tableCell())
      out.push({
        point: packing.keeper,
        sheet: table,
        sx: sx * k,
        sy: sy * k,
        frame: [PACKING.cell[0] * k, PACKING.cell[1] * k],
        pivot: [PACKING.pivot[0] * k, PACKING.pivot[1] * k],
        ppm: PACKING.ppm * k,
        scale: 1,
        depth: packing.front,
        baked: true,
      })
    }
    const keeperData = keeper && skeleton('keeper', keeperSpine.load),
      keeperImage = pic(keeperSpine.page)
    if (keeper && keeperData && keeperImage && !packingNow()) {
      const pose = keeper.pose(),
        dirs = keeperPack.meta.animations[pose.anim]?.dirs ?? keeperPack.meta.rows,
        dir = dirs[pose.row] ?? 'S'
      out.push({
        point: pose.point,
        sheet: keeperImage,
        sx: 0,
        sy: 0,
        frame: [1, 1],
        pivot: [0, 0],
        ppm: 1,
        spine: { data: keeperData, animation: `${pose.anim}-${dir}`, time: pose.time, skin: dir },
      })
    }
    for (const x of visitors) {
      const art = buyerArt.get(x.skin.name)
      if (!art?.data || !art.image) continue
      const pose = x.v.pose(),
        dir = x.skin.animations[pose.anim].dirs[pose.row] ?? 'S'
      out.push({
        point: pose.point,
        sheet: art.image,
        sx: 0,
        sy: 0,
        frame: [1, 1],
        pivot: [0, 0],
        ppm: 1,
        spine: { data: art.data, animation: `${pose.anim}-${dir}`, time: pose.time, skin: dir },
      })
    }
    return out
  }
  /** Рамка фигуры в кадре хозяйства; ближние постройки дорисовываются поверх неё. */
  const shadowSlot = new Set(['shadow'])
  const shadowCanvas = document.createElement('canvas')
  /** Слоты фигуры без тени: тень рисуется отдельно. */
  const bodySlots = new WeakMap<SkeletonData, Set<string>>()
  /** Фигура на Spine: тень (слот shadow) — там, где её не закрывают постройки, затем фигура, затем ближние постройки. */
  function drawSpineFigure(f: Figure, spine: NonNullable<Figure['spine']>, withShadow: boolean) {
    const p = projectPoint({ ...f.point, z: 0 }),
      m = frame.width / frame.ortho,
      scale = m / 400 // экспорт — 400 px на метр карты, рост в нём уже на карте (1,8 м)
    const box = { x: p.x - 0.7 * m, y: p.y - 2.1 * m, width: 1.4 * m, height: 2.4 * m }
    coverActor(box.x, box.y, box.width, box.height)
    let body = bodySlots.get(spine.data)
    if (!body)
      bodySlots.set(spine.data, (body = new Set(spine.data.slots.map((s) => s.name).filter((n) => n !== 'shadow'))))
    const at = { x: p.x, y: p.y, scale },
      x = Math.max(0, box.x),
      y = Math.max(0, box.y),
      w = Math.min(frame.width, box.x + box.width) - x,
      h = Math.min(mapHeight, box.y + box.height) - y
    if (withShadow) {
      // Тень лежит на земле: рисуем её на отдельном холсте и стираем там, где землю закрывают постройки, —
      // на общем холсте стирание задело бы уже нарисованные анимации построек (лавку, клумбы).
      const rx = Math.floor(p.x - 0.7 * m),
        ry = Math.floor(p.y - 0.35 * m),
        rw = Math.ceil(1.4 * m),
        rh = Math.ceil(0.7 * m)
      shadowCanvas.width = rw
      shadowCanvas.height = rh
      const g = shadowCanvas.getContext('2d')!
      g.translate(-rx, -ry)
      drawSkeleton(g, spine.data, f.sheet, spine.animation, spine.time, at, body, spine.skin)
      g.globalCompositeOperation = 'destination-out'
      for (const item of placed()) if (touches(item, rx, ry, rw, rh)) blitPart(g, item.skin.image, rx, ry, rw, rh)
      ctx!.drawImage(shadowCanvas, rx, ry)
    }
    drawSkeleton(ctx!, spine.data, f.sheet, spine.animation, spine.time, at, shadowSlot, spine.skin)
    if (w > 0 && h > 0) {
      for (const item of placed())
        if (projectPoint(anchorOf(item.layer.id!)).y > p.y && touches(item, x, y, w, h))
          blitPart(ctx!, item.skin.image, x, y, w, h)
      for (const lantern of lanterns)
        if (lantern.chapter <= groundStage && lantern.base[1] > p.y) blitPart(ctx!, lantern.image, x, y, w, h)
    }
    return p.y
  }
  function drawFigure(f: Figure, withShadow = true) {
    if (f.spine) return drawSpineFigure(f, f.spine, withShadow)
    if (f.baked) withShadow = false
    const p = projectPoint({ ...f.point, z: 0 }),
      k = (frame.width / frame.ortho / f.ppm) * (f.scale ?? KEEPER_SCALE),
      [fw, fh] = f.frame
    const box = { x: p.x - f.pivot[0] * k, y: p.y - f.pivot[1] * k, width: fw * k, height: fh * k }
    // Тень — мягкое пятно под ногами, чуть вправо-вниз, как от солнца сцены.
    const m = (frame.width / frame.ortho) * KEEPER_SCALE,
      sx = p.x + 0.1 * m,
      sy = p.y + 0.03 * m
    coverActor(Math.min(box.x, sx - 0.45 * m), box.y, box.width + 0.9 * m, box.height + 0.2 * m)
    if (withShadow) {
      const g = ctx!.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, 'rgb(30 40 10 / 50%)')
      g.addColorStop(1, 'rgb(40 50 20 / 0%)')
      ctx!.save()
      ctx!.translate(sx, sy)
      ctx!.scale(0.42 * m, 0.17 * m)
      ctx!.fillStyle = g
      ctx!.beginPath()
      ctx!.arc(0, 0, 1, 0, Math.PI * 2)
      ctx!.fill()
      ctx!.restore()
      // Тень лежит на земле: там, где её закрывают постройки, стираем.
      const r = { x: sx - 0.45 * m, y: sy - 0.17 * m, w: 0.9 * m, h: 0.34 * m }
      const cx = Math.max(0, r.x),
        cy = Math.max(0, r.y),
        cw = Math.min(frame.width, r.x + r.w) - cx,
        ch = Math.min(mapHeight, r.y + r.h) - cy
      if (cw > 0 && ch > 0) {
        ctx!.save()
        ctx!.globalCompositeOperation = 'destination-out'
        for (const item of placed()) if (touches(item, cx, cy, cw, ch)) blitPart(ctx!, item.skin.image, cx, cy, cw, ch)
        ctx!.restore()
      }
    }
    ctx!.drawImage(f.sheet, f.sx, f.sy, fw, fh, box.x, box.y, box.width, box.height)
    const x = Math.max(0, box.x),
      y = Math.max(0, box.y),
      w = Math.min(frame.width, box.x + box.width) - x,
      h = Math.min(mapHeight, box.y + box.height) - y
    if (w > 0 && h > 0) {
      for (const item of placed())
        if (projectPoint(anchorOf(item.layer.id!)).y > p.y && touches(item, x, y, w, h))
          blitPart(ctx!, item.skin.image, x, y, w, h)
      // Фонари окружения ближе фигуры закрывают её, как постройки.
      for (const lantern of lanterns)
        if (lantern.chapter <= groundStage && lantern.base[1] > p.y) blitPart(ctx!, lantern.image, x, y, w, h)
    }
    return p.y
  }
  // Праздник: конфетти взлетает над площадкой тремя залпами и осыпается.
  type Confetto = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; color: string; life: number }
  const CONFETTI_COLORS = ['#f6b93b', '#e8574a', '#5aa9e6', '#7cc36a', '#f4f0e0', '#c86dd7']
  let confetti: Confetto[] = []
  function burst(at: { x: number; y: number }, count: number) {
    const m = frame.width / frame.ortho
    for (let i = 0; i < count; i++)
      confetti.push({
        x: at.x + (Math.random() - 0.5) * m,
        y: at.y,
        vx: (Math.random() - 0.5) * 4.5 * m,
        vy: -(3 + Math.random() * 3.5) * m,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 14,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
        life: 3.5 + Math.random() * 1.5,
      })
  }
  function drawConfetti(dt: number) {
    if (!confetti.length) return
    const m = frame.width / frame.ortho
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    for (const c of confetti) {
      c.vy += 4.5 * m * dt
      c.vx *= 1 - 1.2 * dt
      c.vy = Math.min(c.vy, 1.4 * m) // бумажки падают медленно, покачиваясь
      c.x += (c.vx + Math.sin(c.rot * 2) * 0.3 * m) * dt
      c.y += c.vy * dt
      c.rot += c.vr * dt
      c.life -= dt
      x0 = Math.min(x0, c.x)
      y0 = Math.min(y0, c.y)
      x1 = Math.max(x1, c.x)
      y1 = Math.max(y1, c.y)
    }
    confetti = confetti.filter((c) => c.life > 0)
    coverActor(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20)
    for (const c of confetti) {
      ctx!.save()
      ctx!.globalAlpha = Math.min(1, c.life)
      ctx!.translate(c.x, c.y)
      ctx!.rotate(c.rot)
      ctx!.scale(1, Math.cos(c.rot * 1.7)) // переворачивается в воздухе
      ctx!.fillStyle = c.color
      ctx!.fillRect(-0.1 * m, -0.06 * m, 0.2 * m, 0.12 * m)
      ctx!.restore()
    }
    invalidation.invalidateActors()
  }
  // Котик-пчёлка: изредка пролетает через видимую часть карты, покачиваясь; поймали — радостно подпрыгивает,
  // над ним всплывают сердечки, и он, ускорив крылья, улетает вверх.
  // Когда запускать и что дать за поимку — решает игра (launchCat).
  // котик на Spine: крылья, лапы и хвост двигает скелет (клипы fly и caught), полёт по дуге — код
  type CatFlight = {
    t: number
    duration: number
    from: { x: number; y: number }
    to: { x: number; y: number }
    caught: number | null
    /** Где поймали: отсюда котик подпрыгивает и улетает. */
    hold: { x: number; y: number } | null
    x: number
    y: number
    onCatch: (screen: { x: number; y: number }) => void
  }
  let cat: CatFlight | null = null
  /**
   * Дикий рой: облачко пчёл медленно плывёт через экран по извилистой дуге (~16 с), в отличие от быстрого котика.
   * Поймали — пчёлы разлетаются в стороны и гаснут, а одна (по onCatch) поселяется в улье.
   */
  type SwarmFlight = {
    t: number
    duration: number
    from: { x: number; y: number }
    to: { x: number; y: number }
    caught: number | null
    x: number
    y: number
    onCatch: (screen: { x: number; y: number }) => void
  }
  let swarm: SwarmFlight | null = null
  /**
   * Золотая пчела из «Книги пасеки»: прилетает из-за края экрана к цветнику, кружит над ним GOLD_STAY секунд
   * и улетает. Щелчок — поймана: золотая вспышка, onCatch решает, что дальше (книга, улей).
   */
  type GoldFlight = {
    t: number
    from: { x: number; y: number }
    at: { x: number; y: number }
    to: { x: number; y: number }
    caught: number | null
    x: number
    y: number
    dir: 'E' | 'W'
    look: RareLook
    onCatch: (screen: { x: number; y: number }) => void
    onLeave: () => void
  }
  let gold: GoldFlight | null = null
  const GOLD_IN = 4,
    GOLD_STAY = 25,
    GOLD_OUT = 4
  /**
   * Вид редкой пчелы на карте: та же игровая пчела со своим окрасом (страница атласа с той же разметкой)
   * и своим сиянием (glow — r, g, b).
   */
  type RareLook = { page: string; glow: string }
  const rareLook = (page: string, glow: string): RareLook => ({ page: beeLookPage(page), glow })
  const RARE_LOOKS: Record<RareBeeKind, RareLook> = {
    golden: rareLook('golden', '255, 222, 110'),
    scout: rareLook('scout', '170, 235, 200'),
    lavender: rareLook('lavender', '210, 170, 255'),
    buckwheat: rareLook('buckwheat', '235, 160, 100'),
    wax: rareLook('wax', '255, 244, 210'),
  }
  const SWARM_BEES = 14,
    SWARM_SCATTER_SEC = 1
  const CAUGHT_SEC = 2.2,
    /** Радостный подскок после поимки, дальше — отлёт. */
    HOP_SEC = 0.7,
    /** Длина котика от носа до хвоста и высота, м. */
    CAT_LENGTH = 1.7,
    CAT_HEIGHT = 1.15
  // шлейф: золотая волна по пройденному пути и искры-цветочки, которые гаснут за спиной
  let trail: { x: number; y: number }[] = []
  type Spark = {
    x: number
    y: number
    vx?: number
    vy: number
    life: number
    kind: 'flower' | 'star' | 'heart'
    size: number
  }
  let sparks: Spark[] = []
  const catSize = () => {
    const m = frame.width / frame.ortho
    return { w: CAT_LENGTH * m, h: CAT_HEIGHT * m }
  }
  function drawSpark(x: number, y: number, r: number, kind: Spark['kind']) {
    const g = catCtx // на холсте котика: он очищается целиком каждый кадр
    if (kind === 'heart') {
      g.fillStyle = '#ff7a9a'
      g.strokeStyle = '#fff6f0'
      g.lineWidth = r * 0.22
      g.beginPath()
      g.moveTo(x, y + r * 0.9)
      g.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.35)
      g.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9)
      g.stroke()
      g.fill()
    } else if (kind === 'flower') {
      g.fillStyle = '#fffaf0'
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        g.beginPath()
        g.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.42, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = '#ffc531'
      g.beginPath()
      g.arc(x, y, r * 0.35, 0, Math.PI * 2)
      g.fill()
    } else {
      g.fillStyle = '#fff3b0'
      g.beginPath()
      g.moveTo(x, y - r)
      g.quadraticCurveTo(x, y, x + r, y)
      g.quadraticCurveTo(x, y, x, y + r)
      g.quadraticCurveTo(x, y, x - r, y)
      g.quadraticCurveTo(x, y, x, y - r)
      g.fill()
    }
  }
  function drawCat(dt: number) {
    const catData = skeleton('cat', catSpine.load),
      catPage = pic(catSpine.page)
    if (!catData || !catPage) return
    const m = frame.width / frame.ortho
    // искры доживают и после пролёта
    for (const p of sparks) {
      p.life -= dt
      p.y += p.vy * dt
      p.x += (p.vx ?? 0) * dt
    }
    sparks = sparks.filter((p) => p.life > 0)
    const g = catCtx
    const dpr = Math.min(devicePixelRatio || 1, ACTOR_DPR)
    g.setTransform(1, 0, 0, 1, 0, 0)
    if (catPainted) g.clearRect(0, 0, catCanvas.width, catCanvas.height)
    catPainted = false
    if (!cat && !swarm && !gold && !sparks.length) return
    catPainted = true
    g.setTransform(dpr * camera.scale, 0, 0, dpr * camera.scale, dpr * camera.x, dpr * camera.y)
    g.imageSmoothingEnabled = true
    g.imageSmoothingQuality = SMOOTHING
    if (cat) {
      cat.t += dt
      if (cat.caught !== null) cat.caught += dt
      if (cat.caught === null ? cat.t > cat.duration : cat.caught > CAUGHT_SEC) {
        cat = null
        trail = []
      }
    }
    if (cat) {
      const u = cat.t / cat.duration,
        { w, h } = catSize()
      const dir = Math.sign(cat.to.x - cat.from.x)
      if (cat.hold && cat.caught !== null) {
        // поймали: подскок на месте, потом плавный отлёт вверх по ходу полёта
        const away = Math.max(0, cat.caught - HOP_SEC)
        cat.x = cat.hold.x + dir * away * away * 2.2 * m
        cat.y =
          cat.hold.y -
          away * away * 2.6 * m -
          Math.abs(Math.sin(Math.min(cat.caught / HOP_SEC, 1) * Math.PI * 2)) * 0.35 * m
      } else {
        cat.x = cat.from.x + (cat.to.x - cat.from.x) * u
        cat.y =
          cat.from.y +
          (cat.to.y - cat.from.y) * u +
          Math.sin(u * Math.PI * 3) * 0.9 * m +
          Math.sin(cat.t * 3) * 0.12 * m
      }
      // хвост шлейфа — чуть позади кошачьей спины
      if (cat.caught === null) {
        trail.push({ x: cat.x - dir * w * 0.35, y: cat.y + h * 0.05 })
        if (trail.length > 48) trail.shift()
        if (Math.random() < dt * 14)
          sparks.push({
            x: cat.x - dir * w * (0.3 + Math.random() * 0.3),
            y: cat.y + (Math.random() - 0.5) * h * 0.6,
            vy: 0.3 * m,
            life: 1.2 + Math.random() * 0.6,
            kind: Math.random() < 0.55 ? 'flower' : 'star',
            size: (0.08 + Math.random() * 0.06) * m,
          })
      }
      const caught = cat.caught === null ? 0 : cat.caught / CAUGHT_SEC
      // тает только в самом конце отлёта
      const fade = Math.max(0, (caught - 0.75) / 0.25)
      // шлейф
      if (trail.length > 2) {
        g.save()
        g.lineCap = 'round'
        for (let i = 1; i < trail.length; i++) {
          const a = trail[i - 1]!,
            b = trail[i]!,
            k = i / trail.length
          g.strokeStyle = `rgba(255, 200, 60, ${0.9 * k * (1 - Math.min(1, caught * 3))})`
          g.lineWidth = (0.05 + 0.14 * k) * m
          g.beginPath()
          g.moveTo(a.x, a.y)
          g.lineTo(b.x, b.y)
          g.stroke()
        }
        g.restore()
      }
      // свечение
      const glow = g.createRadialGradient(cat.x, cat.y, 0, cat.x, cat.y, w * 0.75)
      const pulse = 0.5 + Math.sin(cat.t * 5) * 0.1
      glow.addColorStop(0, `rgba(255, 226, 120, ${pulse * (1 - fade)})`)
      glow.addColorStop(1, 'rgba(255, 226, 120, 0)')
      g.fillStyle = glow
      g.fillRect(cat.x - w, cat.y - w, w * 2, w * 2)
      g.save()
      g.globalAlpha = 1 - fade
      g.translate(cat.x, cat.y)
      // лёгкий наклон по ходу полёта; после поимки — нос вверх, улетает
      const tilt = cat.caught === null ? Math.sin(cat.t * 2) * 0.05 : cat.caught < HOP_SEC ? 0 : 0.18
      g.rotate(dir > 0 ? -tilt : tilt)
      const side = dir > 0 ? 'E' : 'W',
        hop = cat.caught !== null && cat.caught < HOP_SEC
      // поймали: подскок (caught), дальше крылья машут чаще — улетает
      drawSkeleton(
        g,
        catData,
        catPage,
        hop ? `caught-${side}` : `fly-${side}`,
        hop ? cat.caught! : looped(catData, `fly-${side}`, cat.t + (cat.caught ?? 0) * 0.6),
        { x: 0, y: 0, scale: m / 400 },
        noSlots,
        side,
      )
      g.restore()
    }
    if (swarm) drawSwarm(g, dt, m)
    if (gold) drawGold(g, dt, m)
    for (const p of sparks) {
      g.globalAlpha = Math.min(1, p.life)
      drawSpark(p.x, p.y, p.size, p.kind)
    }
    g.globalAlpha = 1
    invalidation.invalidateActors()
  }
  function drawGold(g: CanvasRenderingContext2D, dt: number, m: number) {
    const b = gold!
    b.t += dt
    if (b.caught !== null) b.caught += dt
    if (b.caught === null ? b.t > GOLD_IN + GOLD_STAY + GOLD_OUT : b.caught > CAUGHT_SEC) {
      if (b.caught === null) b.onLeave()
      gold = null
      return
    }
    const ease = (u: number) => u * u * (3 - 2 * u)
    if (b.caught !== null) {
      // поймана: взмывает вверх и тает в золотых искрах
      b.y -= dt * 2.4 * m
    } else if (b.t < GOLD_IN) {
      const u = ease(b.t / GOLD_IN)
      b.x = b.from.x + (b.at.x - b.from.x) * u
      b.y = b.from.y + (b.at.y - b.from.y) * u - Math.sin(u * Math.PI) * 1.2 * m
      b.dir = b.at.x >= b.from.x ? 'E' : 'W'
    } else if (b.t < GOLD_IN + GOLD_STAY) {
      // кружит над цветником восьмёркой
      const k = b.t - GOLD_IN
      const dx = Math.sin(k * 0.9) * 0.55 * m
      b.x = b.at.x + dx
      b.y = b.at.y + Math.sin(k * 1.8) * 0.18 * m + Math.sin(k * 3.1) * 0.05 * m
      b.dir = Math.cos(k * 0.9) >= 0 ? 'E' : 'W'
    } else {
      const u = ease((b.t - GOLD_IN - GOLD_STAY) / GOLD_OUT)
      b.x = b.at.x + (b.to.x - b.at.x) * u
      b.y = b.at.y + (b.to.y - b.at.y) * u - Math.sin(u * Math.PI) * 1.2 * m
      b.dir = b.to.x >= b.at.x ? 'E' : 'W'
    }
    const fade = b.caught === null ? 0 : Math.max(0, (b.caught / CAUGHT_SEC - 0.4) / 0.6)
    // золотые искры за пчелой — заметна издалека
    if (b.caught === null && Math.random() < dt * 9)
      sparks.push({
        x: b.x + (Math.random() - 0.5) * 0.5 * m,
        y: b.y + (Math.random() - 0.3) * 0.3 * m,
        vy: 0.3 * m,
        life: 0.9 + Math.random() * 0.5,
        kind: 'star',
        size: (0.06 + Math.random() * 0.05) * m,
      })
    const r = 1.05 * m
    const glow = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, r)
    const pulse = 0.85 + Math.sin(b.t * 5) * 0.12
    glow.addColorStop(0, `rgba(${b.look.glow}, ${pulse * (1 - fade)})`)
    glow.addColorStop(0.45, `rgba(${b.look.glow}, ${0.45 * (1 - fade)})`)
    glow.addColorStop(1, `rgba(${b.look.glow}, 0)`)
    g.fillStyle = glow
    g.fillRect(b.x - r, b.y - r, r * 2, r * 2)
    const bee = skeleton('bee', beeSpine.load),
      beeImage = pic(b.look.page)
    if (!bee || !beeImage) return
    g.save()
    g.globalAlpha = 1 - fade
    // та же пчела, что над ульями, в своём окрасе; заметна по сиянию и искрам
    const clip = `fly-${b.dir}`
    drawSkeleton(
      g,
      bee,
      beeImage,
      clip,
      looped(bee, clip, b.t * 1.3),
      { x: b.x, y: b.y, scale: (m / 400) * BEE_SCALE },
      noSlots,
      b.dir,
    )
    g.restore()
  }
  /** Поймал ли щелчок (в координатах карты) золотую пчелу. Цель крупнее самой пчелы: она мелкая и вертлявая. */
  function catchGold(x: number, y: number) {
    if (!gold || gold.caught !== null) return false
    const m = frame.width / frame.ortho
    if (Math.hypot(x - gold.x, y - gold.y) > 1.1 * m) return false
    gold.caught = 0
    for (let i = 0; i < 10; i++)
      sparks.push({
        x: gold.x,
        y: gold.y,
        vx: Math.cos((i / 10) * Math.PI * 2) * 1.4 * m,
        vy: Math.sin((i / 10) * Math.PI * 2) * 1.4 * m,
        life: 0.9 + Math.random() * 0.4,
        kind: i % 2 ? 'star' : 'flower',
        size: (0.1 + Math.random() * 0.05) * m,
      })
    gold.onCatch({ x: camera.x + gold.x * camera.scale, y: camera.y + gold.y * camera.scale })
    return true
  }
  const swarmRadius = () => (frame.width / frame.ortho) * 0.9
  function drawSwarm(g: CanvasRenderingContext2D, dt: number, m: number) {
    const sw = swarm!
    sw.t += dt
    if (sw.caught !== null) sw.caught += dt
    if (sw.caught === null ? sw.t > sw.duration : sw.caught > SWARM_SCATTER_SEC) {
      swarm = null
      return
    }
    if (sw.caught === null) {
      // извилистая дуга: большая волна по пути и мелкое покачивание
      const u = sw.t / sw.duration
      sw.x = sw.from.x + (sw.to.x - sw.from.x) * u
      sw.y =
        sw.from.y + (sw.to.y - sw.from.y) * u + Math.sin(u * Math.PI * 2.5) * 1.6 * m + Math.sin(sw.t * 1.7) * 0.35 * m
    }
    const r = swarmRadius(),
      scatter = sw.caught === null ? 0 : sw.caught / SWARM_SCATTER_SEC
    // мягкое золотистое облако — рой заметен издалека
    const glow = g.createRadialGradient(sw.x, sw.y, 0, sw.x, sw.y, r * 2)
    const pulse = 0.65 + Math.sin(sw.t * 4) * 0.1
    glow.addColorStop(0, `rgba(255, 226, 120, ${pulse * (1 - scatter)})`)
    glow.addColorStop(0.55, `rgba(255, 200, 80, ${0.3 * (1 - scatter)})`)
    glow.addColorStop(1, 'rgba(255, 214, 110, 0)')
    g.fillStyle = glow
    g.fillRect(sw.x - r * 2, sw.y - r * 2, r * 4, r * 4)
    // за роем — золотые искры, как у котика: видно издалека, что это гость, а не рабочие пчёлы
    if (sw.caught === null && Math.random() < dt * 10)
      sparks.push({
        x: sw.x + (Math.random() - 0.5) * r * 1.6,
        y: sw.y + (Math.random() - 0.5) * r,
        vy: 0.25 * m,
        life: 1 + Math.random() * 0.5,
        kind: 'star',
        size: (0.07 + Math.random() * 0.05) * m,
      })
    const bee = skeleton('bee', beeSpine.load),
      beeImage = pic(beeSpine.page)
    if (!bee || !beeImage) return
    // пчёлы роя чуть крупнее рабочих; летят боком по ходу роя: голова вправо (E) или влево (W)
    const dir = sw.to.x > sw.from.x ? 'E' : 'W'
    g.globalAlpha = 1 - scatter
    for (let i = 0; i < SWARM_BEES; i++) {
      const a = (i / SWARM_BEES) * Math.PI * 2 + sw.t * (1.4 + (i % 3) * 0.35) * (i % 2 ? 1 : -1),
        k = 0.35 + ((i * 37) % 10) / 15,
        spread = r * k * (1 + scatter * 3)
      const x = sw.x + Math.cos(a) * spread,
        y = sw.y + Math.sin(a) * spread * 0.6 - scatter * 0.6 * m
      drawSkeleton(
        g,
        bee,
        beeImage,
        `fly-${dir}`,
        looped(bee, `fly-${dir}`, sw.t + i * 0.07),
        { x, y, scale: (m / 400) * BEE_SCALE * 1.15 },
        noSlots,
        dir,
      )
    }
    g.globalAlpha = 1
  }
  /** Поймал ли щелчок (в координатах карты) рой. */
  function catchSwarm(x: number, y: number) {
    if (!swarm || swarm.caught !== null) return false
    const r = swarmRadius() * 1.3
    if (Math.hypot(x - swarm.x, (y - swarm.y) / 0.8) > r) return false
    swarm.caught = 0
    const m = frame.width / frame.ortho
    for (let i = 0; i < 8; i++)
      sparks.push({
        x: swarm.x + (Math.random() - 0.5) * r,
        y: swarm.y + (Math.random() - 0.5) * r * 0.6,
        vy: -(0.4 + Math.random() * 0.4) * m,
        life: 1 + Math.random() * 0.5,
        kind: i % 2 ? 'flower' : 'star',
        size: (0.1 + Math.random() * 0.06) * m,
      })
    swarm.onCatch({ x: camera.x + swarm.x * camera.scale, y: camera.y + swarm.y * camera.scale })
    return true
  }
  /** Поймал ли щелчок (в координатах карты) котика. */
  function catchCat(x: number, y: number) {
    if (!cat || cat.caught !== null) return false
    const { w, h } = catSize()
    if (Math.abs(x - cat.x) > w * 0.55 || Math.abs(y - cat.y) > h * 0.6) return false
    cat.caught = 0
    cat.hold = { x: cat.x, y: cat.y }
    trail = []
    // сердечки над головой — котик доволен, что его заметили
    const m = frame.width / frame.ortho
    for (let i = 0; i < 5; i++)
      sparks.push({
        x: cat.x + (Math.random() - 0.5) * w * 0.5,
        y: cat.y - h * 0.35,
        vx: (Math.random() - 0.5) * 0.6 * m,
        vy: -(0.7 + Math.random() * 0.5) * m,
        life: 1.1 + i * 0.12,
        kind: 'heart',
        size: (0.12 + Math.random() * 0.06) * m,
      })
    cat.onCatch({ x: camera.x + cat.x * camera.scale, y: camera.y + cat.y * camera.scale })
    return true
  }
  let interaction: FarmInteraction = { selection: null, building: false, siteChosen: false }
  // Стройка: место и полупрозрачная модель зависят от вида постройки и свободного места.
  const siteLayer = (): Layer | undefined => {
    const kind = interaction.buildKind
    if (!kind) return undefined
    if (kind === 'board') return boardLayer
    const slot = interaction.buildSite
    const id = slot ? slotLayer(slot) : undefined
    return id ? layerById.get(id) : undefined
  }
  const constructionSite = () => {
    const layer = siteLayer()
    return projectPoint(!layer || layer.kind === 'board' ? farm.board : anchorOf(layer.id!))
  }
  const constructionMask = () => {
    const layer = siteLayer()
    const image = layer && pic(layer.src.image)
    return layer && image ? maskOf(layer, image) : undefined
  }
  const canBuildHere = () =>
    interaction.building &&
    !!interaction.buildKind &&
    (interaction.buildKind === 'board'
      ? !interaction.boardOwned && !interaction.boardPending
      : interaction.buildKind === 'festival'
        ? (interaction.festival ?? 'none') === 'none'
        : !!interaction.buildSite)
  function drawGhost(context: CanvasRenderingContext2D, mask: ReturnType<typeof hitMask>) {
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
  const keyOf = (s: SceneSelection | null | undefined) => {
    if (!s || s.kind === 'site') return '-'
    return 'id' in s ? `${s.kind}${s.id}` : s.kind
  }
  const selectionKey = () => `${keyOf(interaction.selection)}/${keyOf(interaction.hover)}`
  /** Где лежит эллипс выделения и какого он размера (в метрах). */
  function selectedPoint(s = interaction.selection): { point: Point3; radius: number } | null {
    if (!s || s.kind === 'site' || !production) return null
    // Чуть назад и уже: впереди слева от доски на земле нарисована тележка, круг не должен на неё заходить.
    if (s.kind === 'board') return { point: { ...farm.board, y: farm.board.y + 0.25 }, radius: 0.8 }
    if (s.kind === 'well') return { point: anchorOf('well'), radius: 0.75 }
    // большая банка шире площадки фестиваля: кольцо меньше подставки пряталось под ней целиком
    if (s.kind === 'festival') return { point: anchorOf('festival'), radius: initial.jar ? 2 : 2.2 }
    if (s.kind === 'extractor' || s.kind === 'shop') return { point: anchorOf(s.kind), radius: 1.5 }
    if (s.kind === 'melter') return { point: anchorOf('melter'), radius: 1.3 }
    // пасечник ходит: его кольцо рисуется в слое актёров (drawKeeperSelection), а не в статичном
    if (s.kind === 'keeper') return null
    if (s.kind === 'house') return farm.places.has('cottage') ? { point: anchorOf('cottage'), radius: 2.6 } : null
    const obj =
      s.kind === 'hive' ? production.hives.find((h) => h.id === s.id) : production.flowers.find((f) => f.id === s.id)
    const id = obj && layerOf(obj)
    return id ? { point: anchorOf(id), radius: s.kind === 'flower' ? 1.2 : 1.05 } : null
  }
  /** Светящийся эллипс под выбранной постройкой: лежит на земле, сама постройка рисуется поверх. */
  function drawSelection(context: CanvasRenderingContext2D) {
    const selected = selectedPoint()
    if (selected) drawRing(context, selected.point, selected.radius)
    const hover = keyOf(interaction.hover) !== keyOf(interaction.selection) && selectedPoint(interaction.hover)
    if (hover) drawRing(context, hover.point, hover.radius)
  }
  /** Кольцо под пасечником: каждый кадр по его текущей позиции, под фигурами актёров. */
  function drawKeeperSelection() {
    if (interaction.selection?.kind !== 'keeper' || !keeper) return
    const point = { ...keeper.pose().point, z: 0 },
      radius = 0.55,
      p = projectPoint(point),
      rx = (frame.width / frame.ortho) * radius + 24,
      ry = rx * Math.sin(frame.elevation) + 24
    coverActor(p.x - rx, p.y - ry, rx * 2, ry * 2)
    drawRing(ctx!, point, radius)
  }
  function drawRing(context: CanvasRenderingContext2D, point: Point3, radius: number) {
    const p = projectPoint(point),
      rx = (frame.width / frame.ortho) * radius,
      ry = rx * Math.sin(frame.elevation)
    context.save()
    context.beginPath()
    context.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2)
    context.fillStyle = 'rgba(255,224,138,.24)'
    context.fill()
    context.shadowColor = 'rgba(255,224,138,.9)'
    context.shadowBlur = COARSE ? 6 : 16
    context.strokeStyle = '#ffe08a'
    context.lineWidth = 4
    context.stroke()
    context.restore()
  }
  // Полив рисованных клумб «Большой банки»: капли падают на цветник в момент полива, пока он действует — над
  // листьями мерцают блики. Клумбы на Spine поливаются своей анимацией (Water, Watered), здесь их нет.
  // Клумбы, которые были сухими: их полив показывается падающими каплями. Политые при загрузке — сразу блестят.
  const dryBeds = new Set<number>()
  const wateredAt = new Map<number, number>()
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
  /** Скелет Spine поверх неподвижного слоя постройки; данные грузятся при первом показе. */
  const skeletons = new Map<string, SkeletonData | 'loading'>()
  function skeleton(id: string, load: () => Promise<SkeletonData>) {
    const got = skeletons.get(id)
    if (got === undefined) {
      skeletons.set(id, 'loading')
      void load().then((data) => {
        skeletons.set(id, data)
        invalidation.invalidateActors()
      })
    }
    return got === 'loading' ? undefined : got
  }
  /**
   * Скелеты рисуются вместе с фигурами, по глубине: дальние раньше ближних. После скелета поверх него
   * заново кладутся постройки и фонари, которые стоят ближе (как у фигур), — иначе флажки, фонари и соседние
   * постройки оказывались бы под качающимися частями.
   */
  let spineJobs: { id: string; y: number; draw: () => void }[] = []
  function drawSpine(
    id: string,
    data: SkeletonData,
    image: Picture,
    name: string,
    time: number,
    at: { x: number; y: number; scale: number },
    skip: ReadonlySet<string>,
    skin?: string,
    pose?: Pose,
    over?: () => void,
  ) {
    // рамка скелета с запасом
    const b = data.bounds,
      r = Math.max(Math.abs(b.x), Math.abs(b.x + b.width)) * at.scale * 1.3,
      top = (b.y + b.height) * at.scale * 1.3,
      bottom = Math.abs(b.y) * at.scale * 1.3
    const place = farm.places.get(id)
    const depth = place ? projectPoint({ ...place.anchor, z: 0 }).y : at.y
    spineJobs.push({
      id,
      y: depth,
      draw: () => {
        coverActor(at.x - r, at.y - top, 2 * r, top + bottom)
        drawSkeleton(ctx!, data, image, name, time, at, skip, skin, pose)
        over?.()
        const x = Math.max(0, at.x - r),
          y = Math.max(0, at.y - top),
          w = Math.min(frame.width, at.x + r) - x,
          h = Math.min(mapHeight, at.y + bottom) - y
        if (w <= 0 || h <= 0) return
        // Постройка со своим скелетом нарисует себя сама в свою очередь: её статичный кадр поверх живого дал бы шов.
        for (const item of placed())
          if (
            item.layer.id !== id &&
            !spineJobs.some((j) => j.id === item.layer.id) &&
            projectPoint(anchorOf(item.layer.id!)).y > depth &&
            touches(item, x, y, w, h)
          )
            blitPart(ctx!, item.skin.image, x, y, w, h)
        for (const lantern of lanterns)
          if (lantern.chapter <= groundStage && lantern.base[1] > depth) blitPart(ctx!, lantern.image, x, y, w, h)
        const cover = coverOf(id)
        if (cover) blitPart(ctx!, cover, x, y, w, h)
      },
    })
  }
  /**
   * Большая банка: мёд — уровень наполнения, растёт сам. Струи (Pour) нет: банка закрыта крышкой, и мёд лился бы
   * из ниоткуда. Отметка наполнения — вспышка (Milestone); 100 % — бант с медалью (Full), затем FullIdle.
   * Полная при загрузке — сразу FullIdle.
   */
  let jarSeen: number | null = null,
    jarShown: number | null = null,
    jarShownAt: number | null = null,
    milestoneAt = -Infinity,
    fullAt = -Infinity
  function jarClip(fill: number): [string, number] {
    const d = honeyJarMeta.animations
    if (jarSeen !== null) {
      if (honeyJarMeta.milestones.some((m) => jarSeen! < m && fill >= m)) milestoneAt = seconds
      if (jarSeen < 1 && fill >= 1) fullAt = seconds
    }
    jarSeen = fill
    if (fill >= 1)
      return seconds - fullAt < d.Full.duration
        ? ['Full', seconds - fullAt]
        : ['FullIdle', seconds % d.FullIdle.duration]
    if (seconds - milestoneAt < d.Milestone.duration) return ['Milestone', seconds - milestoneAt]
    return ['Idle', seconds % d.Idle.duration]
  }
  /**
   * Восковая статуя: постамент поставили — Appear; готова деталь — новый скин и Part; все шесть и покрывало снято —
   * Unveil со скином Veiled-6, затем Revealed. Состояние из сохранения показывается без клипов.
   */
  let statueStage: number | null = null,
    pedestalSeen: boolean | null = null,
    statueClip: { name: string; at: number; skin: string } | null = null,
    revealedFrom: number | null = null
  // блик по воску (wax-light) открытой статуи проходит дважды и больше не бегает; пчёлы летают дальше
  const STATUE_SHINES = 2
  function statuePose(s: NonNullable<GameState['statue']>): [string, number, string] | null {
    if (!s.pedestal) {
      pedestalSeen = false
      revealedFrom = null
      return null
    }
    const stage = s.revealed ? 7 : Math.min(6, s.parts.length)
    if (pedestalSeen === false) statueClip = { name: 'Appear', at: seconds, skin: 'default' }
    else if (statueStage !== null && stage > statueStage)
      statueClip =
        stage === 7
          ? { name: 'Unveil', at: seconds, skin: 'Veiled-6' }
          : { name: 'Part', at: seconds, skin: statueSkin(stage) }
    pedestalSeen = true
    statueStage = stage
    const d = waxStatueMeta.animations
    if (statueClip && seconds - statueClip.at < d[statueClip.name as keyof typeof d].duration)
      return [statueClip.name, seconds - statueClip.at, statueClip.skin]
    if (stage !== 7) {
      revealedFrom = null
      return ['Idle', seconds % d.Idle.duration, statueSkin(stage)]
    }
    revealedFrom ??= seconds
    return ['RevealedIdle', (seconds - revealedFrom) % d.RevealedIdle.duration, 'Revealed']
  }
  const goalSkip = new Set(['shadow'])
  const statueShineSkip = new Set(['shadow', 'wax-light'])
  function statueSkip() {
    const shown = revealedFrom === null ? 0 : seconds - revealedFrom
    return shown >= STATUE_SHINES * waxStatueMeta.animations.RevealedIdle.duration ? statueShineSkip : goalSkip
  }
  // блик стекла банки (glass-sheen) всё время бегает белой полосой — не рисуется
  const jarSkip = new Set(['shadow', 'glass-sheen'])
  // стекло банки полупрозрачное: за ним немного видно траву и подставку
  const JAR_GLASS = { 'jar-back': 0.55, glass: 0.6 }
  // заднее стекло непрозрачное целиком: сквозь полупрозрачное проступала подставка, а обрез по её верху давал полосу над мёдом
  const JAR_GLASS_BACK = { attachment: 'vessel', alpha: 1 }
  function drawGoal() {
    if (!goalSpine || !goalAnchor || !production || jarFill === null) return
    const at = { x: goalAnchor[0], y: goalAnchor[1], scale: goalScale }
    if (initial.jar) {
      const fill = Math.max(0, Math.min(1, jarFill))
      const [name, time] = jarClip(fill)
      // мёд приходит порциями — уровень догоняет их плавно, за секунду-две
      const dt = jarShownAt === null ? 0 : Math.max(0, seconds - jarShownAt)
      jarShown = jarShown === null || fill < jarShown ? fill : jarShown + (fill - jarShown) * Math.min(1, dt * 1.5)
      jarShownAt = seconds
      const honey = honeyPose(jarShown)
      drawSpine('festival', goalSpine.data, goalSpine.page, name, time, at, jarSkip, undefined, {
        ...honey,
        blend: { ...honey.blend, 'jar-back': JAR_GLASS_BACK },
        alpha: JAR_GLASS,
      })
      return
    }
    const s = production.statue
    const pose = s && statuePose(s)
    if (!s || !pose) return
    const props = statueProps.slice(0, Math.min(statueProps.length, s.parts.length))
    drawSpine(
      'festival',
      goalSpine.data,
      goalSpine.page,
      pose[0],
      pose[1],
      at,
      statueSkip(),
      pose[2],
      undefined,
      () => {
        for (const p of props) {
          const place = placement.get(p.image)!
          ctx!.drawImage(p.image, place.x, place.y)
        }
      },
    )
  }
  /**
   * Медогонка: скин — уровень. Новый уровень — звёзды (Upgrade); пока ульи перерабатывают нектар — полный цикл
   * (загрузка, отжим, слив), иначе над ней летает пчела.
   */
  // пчела у медогонки (wingFar, beeBody, wingNear) не рисуется
  const extractorSkip = new Set([...(pack?.lookSpine.extractor?.skip ?? []), 'wingFar', 'beeBody', 'wingNear'])
  let extractorCycle: number | null = null
  let extractorLevel: number | null = null,
    extractorUpgraded = -Infinity
  function drawExtractor() {
    const spine = pack?.lookSpine.extractor,
      extractor = production?.extractor,
      layer = layerById.get('extractor'),
      at = anchorPixel.get('extractor')
    if (!spine || !extractor || layer?.look !== 'extractor' || !at) return
    if (extractorLevel !== null && extractor.level > extractorLevel) extractorUpgraded = seconds
    extractorLevel = extractor.level
    const data = skeleton('extractor', loadHoneyExtractor),
      image = pic(honeyExtractorPage)
    if (!data || !image) return
    const upgrade = data.animations.Upgrade
    const working = production!.hives.some((h) => h.processingProgress !== null)
    // отжим крутится в своём темпе, не по скорости медогонки: начатый оборот доигрываем, новый — пока есть работа
    const cycle = data.animations.Cycle
    if (extractorCycle !== null && (!cycle || seconds - extractorCycle >= cycle.duration)) extractorCycle = null
    if (extractorCycle === null && working && cycle) extractorCycle = seconds
    const [name, time] =
      upgrade && seconds - extractorUpgraded < upgrade.duration
        ? ['Upgrade', seconds - extractorUpgraded]
        : extractorCycle !== null
          ? ['Cycle', seconds - extractorCycle]
          : ['Idle', seconds % (data.animations.Idle?.duration ?? 4)]
    drawSpine(
      'extractor',
      data,
      image,
      name,
      time,
      { x: at[0], y: at[1], scale: spine.scale },
      extractorSkip,
      `Extractor-${extractorKey(extractor)}`,
    )
  }
  /** Точка основания постройки в кадре карты: с ней совпадает начало скелета. */
  const anchorPixel = new Map(pack.manifest.objects.map((o) => [o.id, o.anchor.pixel]))
  const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1)
  /** Улей: у 4–5 уровней качается фонарь, у каждого улья своя фаза. Пчелу скелета не рисуем — летают пчёлы игры. */
  function drawHives() {
    const spine = pack?.lookSpine.hive
    if (!spine || !production) return
    const data = skeleton('beehives', beehives.load),
      image = pic(beehives.page)
    if (!data || !image) return
    const duration = data.animations.Idle?.duration ?? 6
    for (const hive of production.hives) {
      const id = layerOf(hive),
        layer = id ? layerById.get(id) : undefined,
        at = id ? anchorPixel.get(id) : undefined
      if (!layer || layer.look !== 'hive' || !at || hiveModel(hive.level) < 4) continue
      const time = (seconds + hive.id * 1.37) % duration
      drawSpine(
        id!,
        data,
        image,
        'Idle',
        time,
        { x: at[0], y: at[1], scale: spine.scale },
        hiveSkip,
        `L${hiveModel(hive.level)}`,
      )
    }
  }
  const hiveSkip = new Set(['bee'])
  /** Клумба: качается; полили — струя (Water), потом капли (Watered); высохла — Dry, потом снова Idle. */
  const bedSkip = new Set(pack.lookSpine.bed?.skip ?? [])
  const bedWet = new Map<number, { wet: boolean; since: number }>()
  function drawBeds() {
    const spine = pack?.lookSpine.bed
    if (!spine || !production) return
    const data = skeleton('flowerbeds', flowerbeds.load),
      image = pic(flowerbeds.page)
    if (!data || !image) return
    for (const bed of production.flowers) {
      const id = layerOf(bed),
        layer = id ? layerById.get(id) : undefined,
        at = id ? anchorPixel.get(id) : undefined
      if (!layer || layer.look !== 'bed' || !at) continue
      const wet = bed.water > 0
      let state = bedWet.get(bed.id)
      // при загрузке — сразу нужное состояние, без перехода
      if (!state) bedWet.set(bed.id, (state = { wet, since: -Infinity }))
      if (state.wet !== wet) Object.assign(state, { wet, since: seconds })
      const after = seconds - state.since,
        phase = bed.id * 0.73
      const [name, time] = wet
        ? after < 2.2
          ? ['Water', after]
          : ['Watered', (seconds + phase) % 4]
        : after < 1
          ? ['Dry', after]
          : ['Idle', (seconds + phase) % 4]
      drawSpine(
        id!,
        data,
        image,
        name,
        time,
        { x: at[0], y: at[1], scale: spine.scale },
        bedSkip,
        `${capital(bed.variety)}-${Math.min(3, bed.level)}`,
      )
    }
  }
  /** Лавка: колышется навес; продажа — банка уходит, всплывает монета (Sale); улучшение — Upgrade. */
  const shopSkip = new Set(pack.lookSpine.shop?.skip ?? [])
  let shopLevel: number | null = null,
    shopUpgraded = -Infinity,
    shopSold = -Infinity
  function drawShop() {
    const spine = pack?.lookSpine.shop,
      shop = production?.shop,
      layer = layerById.get('shop'),
      at = anchorPixel.get('shop')
    if (!spine || !shop || layer?.look !== 'shop' || !at) return
    if (shopLevel !== null && shop.level > shopLevel) shopUpgraded = seconds
    shopLevel = shop.level
    const data = skeleton('honey-shop', honeyShop.load),
      image = pic(honeyShop.page)
    if (!data || !image) return
    const [name, time] =
      seconds - shopUpgraded < 2
        ? ['Upgrade', seconds - shopUpgraded]
        : seconds - shopSold < 2
          ? ['Sale', seconds - shopSold]
          : ['Idle', seconds % 5]
    drawSpine(
      'shop',
      data,
      image,
      name,
      time,
      { x: at[0], y: at[1], scale: spine.scale },
      shopSkip,
      `Shop-${shopKey(shop).padStart(2, '0')}`,
    )
  }
  /**
   * Воскоплавка во дворе: неподвижный слой — тело постройки, поверх — скелет Spine.
   * Отливает — клип изделия по ходу отливки (6 и 10 с, как в игре); плавит соты — плавка; иначе ожидание.
   */
  let meltSeen = -Infinity
  const melterSkip = new Set(pack?.melterSpine?.skip ?? [])
  let castCycle: { name: string; start: number } | null = null
  function drawMelter() {
    const spine = pack?.melterSpine,
      st = production?.statue
    // в «Восковом шедевре» воскоплавка своя: соты и отливка брусков
    const m: { comb: number; progress: number | null; mode: 'bar' | 'candle' } | null = production?.melter
      ? production.melter
      : st?.workshop
        ? { comb: st.raw, progress: st.cast ?? null, mode: 'bar' }
        : null
    if (!spine || !m) return
    const waxMelter = skeleton('melter', loadWaxMelter),
      image = pic(waxMelterPage)
    if (!waxMelter || !image) return
    // соты приходят понемногу и тут же плавятся: плавку держим ещё 3 с после последней
    if (m.comb > 0.01) meltSeen = seconds
    // отливка идёт в своём темпе, не по скорости производства: начатый цикл доигрываем, новый — пока отливают
    const castAnim = castCycle ? waxMelter.animations[castCycle.name] : undefined
    if (castCycle && (!castAnim || seconds - castCycle.start >= castAnim.duration)) castCycle = null
    if (!castCycle && m.progress !== null)
      castCycle = { name: m.mode === 'bar' ? 'CastBar' : 'CastCandle', start: seconds }
    const name = castCycle ? castCycle.name : seconds - meltSeen < 3 ? 'Melt' : 'Idle'
    const anim = waxMelter.animations[name]
    if (!anim) return
    const time = castCycle ? Math.min(anim.duration, seconds - castCycle.start) : seconds % anim.duration
    const [ox, oy] = spine.origin
    drawSpine('melter', waxMelter, image, name, time, { x: ox, y: oy, scale: spine.scale }, melterSkip)
  }
  /** Площадка фестиваля: Idle по уровню; новый уровень — Decorate (1 с), потом снова Idle. Тень — слоем карты. */
  const festivalSkip = new Set(['shadow'])
  let festivalShown: number | null = null,
    decorateAt = -Infinity
  function drawFestival() {
    if (initial.jar || initial.statue || !interaction.festival || interaction.festival === 'none') return
    const data = skeleton('festival', loadFestival),
      image = pic(festivalPage)
    if (!data || !image) return
    const level = festivalLevel()
    if (festivalShown !== null && level > festivalShown) decorateAt = seconds
    festivalShown = level
    const since = seconds - decorateAt
    const [name, time] =
      since < FESTIVAL_SPINE.decorate
        ? ['Decorate', since]
        : ['Idle', (since < Infinity ? since - FESTIVAL_SPINE.decorate : seconds) % FESTIVAL_SPINE.idle]
    const [ox, oy] = FESTIVAL_SPINE.origin
    drawSpine(
      'festival',
      data,
      image,
      name,
      time,
      { x: ox, y: oy, scale: FESTIVAL_SPINE.scale },
      festivalSkip,
      `Stage-${level}`,
    )
  }
  /** Колодец: высохшие клумбы поливаются из него — ведро опускается и поднимается (DrawWater), воду забирают (Collect). */
  const wellSkip = new Set(pack?.wellSpine?.skip ?? [])
  let wellDrawn = -Infinity
  const wellDry = new Set<number>()
  function drawWell() {
    const spine = pack?.wellSpine,
      at = anchorPixel.get('well')
    if (!spine || !at || !production?.wellLevel) return
    for (const bed of production.flowers)
      if (bed.water <= 0) wellDry.add(bed.id)
      else if (wellDry.delete(bed.id) && seconds - wellDrawn > 6.4) wellDrawn = seconds
    const data = skeleton('well', well.load),
      image = pic(well.page)
    if (!data || !image) return
    const after = seconds - wellDrawn
    const [name, time] =
      after < 4.8 ? ['DrawWater', after] : after < 6.4 ? ['Collect', after - 4.8] : ['Idle', seconds % 4]
    drawSpine('well', data, image, name, time, { x: at[0], y: at[1], scale: spine.scale }, wellSkip)
  }
  function drawWatering() {
    if (!production) return
    const unit = frame.width / frame.ortho
    ctx!.save()
    for (const item of placed()) {
      const bed =
        item.layer.kind === 'flower' && item.layer.look !== 'bed'
          ? production.flowers.find((f) => f.id === item.gameId)
          : undefined
      if (!bed) continue
      if (bed.water <= 0) {
        dryBeds.add(bed.id)
        wateredAt.delete(bed.id)
        continue
      }
      if (!wateredAt.has(bed.id)) wateredAt.set(bed.id, dryBeds.delete(bed.id) ? seconds : -10)
      const center = anchorOf(item.layer.id!)
      const fall = seconds - wateredAt.get(bed.id)!
      if (fall < 1.4)
        for (let i = 0; i < 18; i++) {
          const t = fall * 1.6 - i * 0.045
          if (t < 0 || t > 1) continue
          const spot = wetSpots[i % wetSpots.length]!,
            p = projectPoint({
              x: center.x + spot[0] + ((i % 3) - 1) * 0.08,
              y: center.y + spot[1],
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
        const glow = Math.max(0, Math.sin(seconds * 2.2 + i * 1.9 + bed.id)) ** 3
        if (glow < 0.05) return
        const p = projectPoint({ x: center.x + spot[0], y: center.y + spot[1], z: spot[2] }),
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
    }
    ctx!.restore()
  }
  function drawConstructionSite() {
    const p = constructionSite(),
      radius = (frame.width / frame.ortho) * 0.66
    coverActor(p.x - radius, p.y - radius * 0.4, radius * 2, radius * 0.8)
    ctx!.save()
    ctx!.fillStyle = 'rgba(244,197,102,.12)'
    ctx!.beginPath()
    ctx!.ellipse(p.x, p.y, radius, radius * 0.34, 0, 0, Math.PI * 2)
    ctx!.fill()
    ctx!.restore()
  }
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
  // Край карты можно подтянуть к краю открытой панели: постройку у края видно над шторкой, а не под ней.
  function clampCamera() {
    const right = width - insetRight(),
      bottom = height - insetBottom()
    target.x =
      mapWidth * target.scale <= width
        ? (width - mapWidth * target.scale) / 2
        : Math.min(0, Math.max(right - mapWidth * target.scale, target.x))
    target.y =
      mapHeight * target.scale <= height
        ? (height - mapHeight * target.scale) / 2
        : Math.min(0, Math.max(bottom - mapHeight * target.scale, target.y))
  }
  /** Середина хозяйства (всех мест построек) на карте: на неё «Вся пасека» ставит камеру. */
  function overview() {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    for (const place of farm.places.values()) {
      const p = projectPoint({ ...place.anchor, z: 0.6 })
      x0 = Math.min(x0, p.x)
      y0 = Math.min(y0, p.y)
      x1 = Math.max(x1, p.x)
      y1 = Math.max(y1, p.y)
    }
    return Number.isFinite(x0) ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : null
  }
  /**
   * Мельче всего — карта на весь экран (fit): мельче вокруг неё появились бы пустые полосы, на телефоне —
   * сверху и снизу, и по ним ходили бы покупатели за краем карты.
   */
  const minScale = () => fit
  function resetCamera() {
    startView = false
    zoom = 1
    const view = overview()
    target = view
      ? { scale: fit, x: centerX() - view.x * fit, y: centerY() - view.y * fit }
      : { scale: fit, x: (width - mapWidth * fit) / 2, y: (height - mapHeight * fit) / 2 }
    clampCamera()
  }
  function startCamera() {
    startView = true
    target = farmStartView(farm.startRect, width, height, frame)
    zoom = target.scale / fit
    clampCamera()
  }
  let coveredPaintAt = -Infinity
  let covered = false,
    /** Один кадр под закрытым окном: после смены размера холст пустой, иначе за книгой было бы чёрное. */
    coverPaint = false
  function resize() {
    coverPaint = true
    width = host.clientWidth
    height = host.clientHeight
    for (const surface of [backgroundCanvas, canvas, catCanvas]) {
      const dpr = Math.min(devicePixelRatio || 1, surface === backgroundCanvas ? MAX_DPR : ACTOR_DPR)
      surface.width = Math.round(width * dpr)
      surface.height = Math.round(height * dpr)
      surface.style.width = `${width}px`
      surface.style.height = `${height}px`
    }
    paintedBounds = null
    invalidation.invalidateView()
    // «Вся пасека» заполняет экран целиком: без пустых полос по краям на широких и высоких окнах.
    fit = Math.max(width / mapWidth, height / mapHeight)
    if (startView) startCamera()
    else resetCamera()
    camera = { ...target }
  }
  const insetRight = () => Math.max(0, Math.min(width / 2, initial.viewInset?.() ?? 0))
  const insetBottom = () => Math.max(0, Math.min(height * 0.7, initial.viewInsetBottom?.() ?? 0))
  /** Середина видимой части холста по горизонтали. */
  function centerX() {
    return (width - insetRight()) / 2
  }
  /** Середина видимой части холста по вертикали: над шторкой панели. */
  function centerY() {
    return (height - insetBottom()) / 2
  }
  /** Камера к выбранному объекту без смены масштаба: он встаёт в середину свободной от панели части экрана. */
  function centerSelection() {
    const s = interaction.selection
    const point = s?.kind === 'keeper' && keeper ? { ...keeper.pose().point, z: 0 } : (selectedPoint()?.point ?? null)
    if (!point) return
    const p = projectPoint({ ...point, z: point.z + 0.8 })
    target.x = centerX() - p.x * target.scale
    target.y = centerY() - p.y * target.scale
    clampCamera()
  }
  function focusPlace(id: string, closeness = 2) {
    const place = farm.places.get(id)
    if (!place) return
    const p = projectPoint({ ...place.anchor, z: 0.8 })
    zoom = closeness
    target.scale = fit * zoom
    target.x = centerX() - p.x * target.scale
    target.y = centerY() - p.y * target.scale
    clampCamera()
  }
  function focusValley() {
    if (!valleyShown) return
    // пробная сцена лавандовой долины: её перенесённые постройки
    const hive = anchorOf('hive_3'),
      bed = anchorOf('bed_lavender_5')
    const point = projectPoint({ x: (hive.x + bed.x) / 2, y: (hive.y + bed.y) / 2, z: 0.45 })
    zoom = 2.1
    target.scale = fit * zoom
    target.x = centerX() - point.x * target.scale
    target.y = centerY() - point.y * target.scale
    clampCamera()
  }
  function changeZoom(value: number, x = width / 2, y = height / 2) {
    const world = { x: (x - target.x) / target.scale, y: (y - target.y) / target.scale }
    zoom = Math.max(minScale() / fit, Math.min(3, value))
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
  // Щипок двумя пальцами: масштаб от расстояния между пальцами, сдвиг — за их серединой.
  const fingers = new Map<number, { x: number; y: number }>()
  let pinch: { dist: number; zoom: number; x: number; y: number } | null = null
  const pinchFrame = () => {
    const [a, b] = [...fingers.values()]
    const rect = canvas.getBoundingClientRect()
    return {
      dist: Math.hypot(a!.x - b!.x, a!.y - b!.y),
      x: (a!.x + b!.x) / 2 - rect.left,
      y: (a!.y + b!.y) / 2 - rect.top,
    }
  }
  const lift = (event: PointerEvent) => {
    fingers.delete(event.pointerId)
    if (fingers.size < 2 && pinch) {
      pinch = null
      pointer = null // оставшийся палец не должен ни тапать, ни дёргать карту
    }
  }
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return
    if (event.pointerType === 'touch') fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (fingers.size === 2) {
      pinch = { ...pinchFrame(), zoom }
      if (pointer) pointer.moved = true
      canvas.setPointerCapture(event.pointerId)
      return
    }
    pointer = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false }
    canvas.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent) => {
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch && fingers.size >= 2) {
      const now = pinchFrame()
      target.x += now.x - pinch.x
      target.y += now.y - pinch.y
      changeZoom(pinch.zoom * (now.dist / Math.max(1, pinch.dist)), now.x, now.y)
      pinch.x = now.x
      pinch.y = now.y
      return
    }
    if (!pointer) return
    target.x += event.clientX - pointer.x
    target.y += event.clientY - pointer.y
    pointer.moved ||= Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 5
    pointer.x = event.clientX
    pointer.y = event.clientY
    clampCamera()
  }
  const cancel = (event: PointerEvent) => {
    lift(event)
    pointer = null
  }
  const up = (event: PointerEvent) => {
    if (pinch || fingers.size > 1) return lift(event)
    lift(event)
    if (pointer && !pointer.moved && onSelect) {
      const rect = canvas.getBoundingClientRect()
      const x = (event.clientX - rect.left - camera.x) / camera.scale,
        y = (event.clientY - rect.top - camera.y) / camera.scale
      if (catchCat(x, y) || catchSwarm(x, y) || catchGold(x, y)) {
        pointer = null
        return
      }
      if (hitKeeper(x, y)) {
        onSelect({ kind: 'keeper' })
        pointer = null
        return
      }
      const buyer = hitBuyer(x, y)
      if (buyer && initial.onBuyerTap) {
        tappedBuyer = buyer
        initial.onBuyerTap(buyerHead(buyer), buyer.poke())
        invalidation.invalidateActors()
        pointer = null
        return
      }
      if (canBuildHere()) {
        const site = constructionSite()
        const dx = (x - site.x) / ((frame.width / frame.ortho) * 0.8),
          dy = (y - site.y) / ((frame.width / frame.ortho) * 0.5)
        if (dx * dx + dy * dy <= 1) {
          onSelect({ kind: 'site', slotId: interaction.buildSite! })
          pointer = null
          return
        }
      }
      // Стол упаковки у доски открывает доску, как и сама доска: овал по столу с ящиком
      if (boardVisible()) {
        const table = projectPoint({ ...packing.table, z: 0.45 }),
          m = frame.width / frame.ortho,
          dx = (x - table.x) / (m * 1.0),
          dy = (y - table.y) / (m * 0.7)
        if (dx * dx + dy * dy <= 1) {
          onSelect({ kind: 'board' })
          pointer = null
          return
        }
      }
      // Сверху вниз: доска перед всеми, затем постройки от ближних к дальним.
      const candidates: { mask: ReturnType<typeof hitMask>; selection: SceneSelection }[] = []
      for (const item of placed()) {
        if (item.ghost) continue
        const kind = item.layer.kind
        if (kind === 'well' || kind === 'festival' || kind === 'extractor' || kind === 'shop' || kind === 'melter')
          candidates.push({ mask: maskOf(item.layer, item.hit ?? item.skin.image), selection: { kind } })
        else if ((kind === 'hive' || kind === 'flower') && item.gameId !== undefined)
          candidates.push({ mask: maskOf(item.layer, item.skin.image), selection: { kind, id: item.gameId } })
      }
      if (boardVisible()) candidates.push({ mask: boardMask, selection: { kind: 'board' } })
      for (const { mask, selection } of candidates.reverse()) {
        const px = Math.floor(((x - mask.x) / mask.renderWidth) * mask.width),
          py = Math.floor(((y - mask.y) / mask.renderHeight) * mask.height)
        if (px >= 0 && py >= 0 && px < mask.width && py < mask.height && mask.alpha[py * mask.width + px]! > 30) {
          onSelect(selection)
          pointer = null
          return
        }
      }
      onSelect(hitCottage(x, y) ? { kind: 'house' } : null)
    }
    pointer = null
  }
  /** Последний покупатель, на которого нажали: его реплика следует за ним. */
  let tappedBuyer: Visitor | null = null
  /** Точка над головой покупателя на экране (с учётом камеры). */
  function buyerHead(v: Visitor) {
    const p = projectPoint({ ...v.pose().point, z: 2.1 })
    return { x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale }
  }
  /** Покупатель под пальцем — такая же рамка, как у пасечника; ближний к камере — первый. */
  function hitBuyer(x: number, y: number) {
    const m = frame.width / frame.ortho
    let best: Visitor | null = null,
      bestY = -Infinity
    for (const { v, role } of visitors) {
      if (role !== 'buyer' || v.done) continue
      const p = projectPoint({ ...v.pose().point, z: 0 })
      if (Math.abs(x - p.x) < 0.45 * m && y > p.y - 1.95 * m && y < p.y + 0.2 * m && p.y > bestY) {
        best = v
        bestY = p.y
      }
    }
    return best
  }
  /** Фигура пасечника — прямоугольник от ног до макушки (≈1,8 м), чуть шире плеч. */
  function hitKeeper(x: number, y: number) {
    if (!keeper) return false
    const p = projectPoint({ ...keeper.pose().point, z: 0 }),
      m = frame.width / frame.ortho
    return Math.abs(x - p.x) < 0.45 * m && y > p.y - 1.95 * m && y < p.y + 0.2 * m
  }
  /** Дом нарисован в фоне: попадание — внутри экранной рамки его основания и стен (до ~3,2 м). */
  function hitCottage(x: number, y: number) {
    const place = farm.places.get('cottage')
    if (!place) return false
    // Половины основания из манифеста (1,45 × 1,8 м) с небольшим запасом под крыльцо и крышу.
    const { anchor } = place,
      hx = 1.6,
      hy = 1.95
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    for (const dx of [-hx, hx])
      for (const dy of [-hy, hy])
        for (const z of [0, 3.2]) {
          const q = projectPoint({ x: anchor.x + dx, y: anchor.y + dy, z })
          minX = Math.min(minX, q.x)
          maxX = Math.max(maxX, q.x)
          minY = Math.min(minY, q.y)
          maxY = Math.max(maxY, q.y)
        }
    return x >= minX && x <= maxX && y >= minY && y <= maxY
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
    // после фона Safari мог очистить холсты — статичный слой собирается заново
    invalidation.invalidateStatic()
  }
  document.addEventListener('visibilitychange', visibility)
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
  let jarComposed = ''
  /** Статичный слой карты: земля, вода, выделение, тени и постройки. rect — пересобрать только этот кусок. */
  function composeStatic(scene: Placed[], rect?: { x: number; y: number; width: number; height: number }) {
    const g = staticCtx
    g.save()
    if (rect) {
      g.beginPath()
      g.rect(rect.x, rect.y, rect.width, rect.height)
      g.clip()
      g.clearRect(rect.x, rect.y, rect.width, rect.height)
    } else g.clearRect(0, 0, mapWidth, mapHeight)
    const put = (image: Picture) =>
      rect ? blitPart(g, image, rect.x, rect.y, rect.width, rect.height) : blitLayer(g, image)
    put(layers.ground)
    for (const image of water) put(image)
    // полоса леса — поверх воды: её деревья в перекрытии не должны закрываться слоем воды; свой ручей в ней запечён
    g.drawImage(mapRight, frame.width - RIGHT_OVERLAP, 0)
    if (valleyGround && valleyShown) g.drawImage(valleyGround, 0, valleyTop)
    drawSelection(g)
    // Дом запечён в землю: у выбранного кольцо легло бы поверх стен — сверху кладётся отдельный слой дома.
    const cottage = interaction.selection?.kind === 'house' && farm.places.get('cottage'),
      cottageArt = cottage && pic(cottageUrl)
    if (cottage && cottageArt) {
      const at = projectPoint({ ...cottage.anchor, z: 0 })
      g.drawImage(cottageArt, Math.round(at.x + COTTAGE_LAYER.x), Math.round(at.y + COTTAGE_LAYER.y))
    }
    for (const item of scene) put(item.skin.shadow)
    if (boardVisible())
      g.drawImage(
        art.get(boardLayer.src.shadow)!,
        boardLayer.offset.x,
        boardLayer.offset.y,
        boardLayer.size?.width ?? frame.width,
        boardLayer.size?.height ?? frame.height,
      )
    for (const item of scene) {
      put(item.skin.image)
      const cover = item.layer.id ? coverOf(item.layer.id) : undefined
      if (cover) put(cover)
    }
    g.restore()
  }
  // Время, накопленное между отрисовками актёров: при ограничении частоты кадров пропущенные кадры
  // не должны теряться, иначе пасечник и гости идут медленнее.
  let actorSeconds = 0
  let actorsPaintedAt = -Infinity
  function paint(now: number) {
    if (disposed) return
    raf = requestAnimationFrame(paint)
    // Карту закрыло полноэкранное окно (книга): рисуем редко — 4 кадра в секунду, а не 60. Совсем не рисовать
    // нельзя: Safari на iPhone тогда не перерисовывал страницу и картинки книги появлялись только после нажатия.
    if (covered && !coverPaint && now - coveredPaintAt < 250) {
      previous = null
      return
    }
    if (covered) coveredPaintAt = now
    if (document.hidden) {
      previous = null
      return
    }
    coverPaint = false
    const cpuStarted = performance.now()
    const dt = previous === null ? 0 : Math.max(0, (now - previous) / 1000)
    previous = now
    if (options.playing && !document.hidden) {
      seconds += dt
      actorSeconds += dt
    }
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
    const scene = placed()
    const staticKey = [
      placedMemo!.key,
      boardVisible(),
      selectionKey(),
      art.has(cottageUrl),
      groundStage,
      mapHeight,
    ].join(',')
    // Мёд в банке меняется без смены построек: перерисовывается только место банки в статичном слое.
    const jarKey = goalArt ? goalArt.paint() : ''
    const jarChanged = jarKey !== jarComposed
    if (jarChanged) invalidation.invalidateView()
    const plan = invalidation.plan(staticKey, cameraMoving, options.playing, now - actorsPaintedAt < ACTOR_FRAME_MS)
    if (!plan.actors) {
      metrics(now)
      return
    }
    actorsPaintedAt = now
    const actorDt = actorSeconds
    actorSeconds = 0
    const dpr = Math.min(devicePixelRatio || 1, ACTOR_DPR)
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    // Only clear pixels painted by the preceding actors frame, including antialiased edges.
    if (paintedBounds) ctx!.clearRect(paintedBounds.x, paintedBounds.y, paintedBounds.width, paintedBounds.height)
    paintedBounds = null
    ctx!.translate(camera.x, camera.y)
    ctx!.scale(camera.scale, camera.scale)
    ctx!.imageSmoothingEnabled = true
    ctx!.imageSmoothingQuality = SMOOTHING
    if (plan.rebuildStatic) {
      composeStatic(scene)
      staticBuilds++
    } else if (jarChanged && goalArt) composeStatic(scene, goalArt.rect)
    jarComposed = jarKey
    if (plan.background) {
      const bgDpr = Math.min(devicePixelRatio || 1, MAX_DPR)
      backgroundCtx.setTransform(bgDpr, 0, 0, bgDpr, 0, 0)
      backgroundCtx.clearRect(0, 0, width, height)
      backgroundCtx.translate(camera.x, camera.y)
      backgroundCtx.scale(camera.scale, camera.scale)
      backgroundCtx.imageSmoothingEnabled = true
      backgroundCtx.imageSmoothingQuality = SMOOTHING
      backgroundCtx.drawImage(staticCanvas, 0, 0)
      backgroundPaints++
    }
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
    drawWatering()
    spineJobs = []
    drawExtractor()
    drawGoal()
    drawMelter()
    drawFestival()
    drawWell()
    drawHives()
    drawBeds()
    drawShop()
    const keeperAnim = keeper?.pose().anim
    syncKeeper(options.playing && !document.hidden ? actorDt : 0)
    if (keeper && keeperAnim !== 'sit' && keeper.pose().anim === 'sit') initial.onSound?.('bench')
    syncVisitors(options.playing && !document.hidden ? actorDt : 0)
    drawKeeperSelection()
    // дальние фигуры первыми: ближняя закрывает дальнюю
    const actors = [
      ...figures().map((f) => ({
        y: projectPoint({ ...(f.depth ?? f.point), z: 0 }).y,
        draw: () => drawFigure(f),
        again: () => drawFigure(f, false),
      })),
      ...spineJobs.map((j) => ({ ...j, again: j.draw })),
    ].sort((a, b) => a.y - b.y)
    for (const a of actors) a.draw()
    drawConfetti(options.playing ? actorDt : dt)
    if (production) syncBeeVisualRoutes(production, beeRoutes)
    const poses = production
      ? production.bees.flatMap((bee) => {
          const hive = production!.hives.find((h) => h.id === bee.hiveId)
          if (!hive) return []
          const route = beeRoutes.get(bee.id)
          const visualFlowerId = bee.targetFlowerId ?? route?.flowerId
          const flower =
            production!.flowers.find((f) => f.id === visualFlowerId) ??
            (bee.state === 'Returning' && bee.legFrom
              ? production!.flowers.find((f) => {
                  const center = centerOf(f)
                  return center.x === bee.legFrom!.x && center.y === bee.legFrom!.y
                })
              : undefined)
          const home = farm.places.get(layerOf(hive) ?? '')
          const field = flower ? farm.places.get(layerOf(flower) ?? '') : undefined
          if (!home?.entrance) return []
          return [
            {
              pose: productionBeePose(
                bee,
                hive,
                flower,
                interpolation,
                route,
                home.entrance,
                home.departure,
                field?.picking ?? farm.pickingPoints,
                field?.target ?? farm.target,
              ),
              i: bee.id,
            },
          ]
        })
      : []
    // All airborne actors remain in front of the hive and above the lavender's tips.
    const bee = skeleton('bee', beeSpine.load),
      beeImage = pic(beeSpine.page)
    for (const { pose, i } of poses.sort(
      (a, b) => a.pose.position.x - a.pose.position.y - (b.pose.position.x - b.pose.position.y),
    )) {
      if (pose.opacity === 0 || !bee || !beeImage) continue
      const p = projectPoint(pose.position)
      // пчела на Spine: скин — направление головы на экране, у цветка — hover, в полёте — fly
      const m = frame.width / frame.ortho,
        dir = SCREEN_DIRS[pose.direction] ?? 'S'
      // область перерисовки: пчела с крыльями, а у редкой — ещё сияние (0,32 м); меньше — за ней остаются
      // полосы старых кадров
      const settled = !!production?.rareBees?.some((b) => b.beeId === i),
        half = (settled ? 0.34 : 0.28) * m
      coverActor(p.x - half, p.y - half, half * 2, half * 2)
      ctx!.save()
      ctx!.globalAlpha = pose.opacity
      // редкая пчела, поселившаяся в улье: тот же полёт, но в своём цвете и с мягким сиянием
      const rare = production?.rareBees?.find((b) => b.beeId === i)
      if (rare) {
        const look = RARE_LOOKS[rare.kind]
        const glow = ctx!.createRadialGradient(p.x, p.y, 0, p.x, p.y, 0.32 * m)
        glow.addColorStop(0, `rgba(${look.glow}, 0.55)`)
        glow.addColorStop(1, `rgba(${look.glow}, 0)`)
        ctx!.fillStyle = glow
        ctx!.fillRect(p.x - 0.32 * m, p.y - 0.32 * m, 0.64 * m, 0.64 * m)
      }
      const clip = `${pose.phase === 'collecting' ? 'hover' : 'fly'}-${dir}`
      const page = rare ? pic(RARE_LOOKS[rare.kind].page) : beeImage
      if (!page) {
        ctx!.restore()
        continue
      }
      drawSkeleton(
        ctx!,
        bee,
        page,
        clip,
        looped(bee, clip, seconds + i * 0.137),
        { x: p.x, y: p.y, scale: (m / 400) * BEE_SCALE },
        noSlots,
        dir,
      )
      ctx!.restore()
    }
    // The pilot board stands in front of the demonstrated flight corridor, so its alpha
    // occludes passing bees. This is a fixed layout, not a general depth/navigation system.
    const foreground = boardMask
    if (boardVisible() && foreground.crop.width > 0) {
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
    // Фигуры перед доской: доска их не закрывает.
    if (boardVisible()) {
      const board = projectPoint(farm.board).y
      for (const a of actors) if (a.y > board) a.again()
    }
    drawCat(options.playing && !document.hidden ? actorDt : 0)
    metricCpu += performance.now() - cpuStarted
    metricFrames++
    paintedFrames++
    if (dt > 0.032) metricSlow++
    metrics(now)
  }
  raf = requestAnimationFrame(paint)
  return {
    /** Полноэкранное окно поверх карты (книга): пока оно открыто, карта не перерисовывается. */
    setCovered(on: boolean) {
      if (covered === on) return
      covered = on
      // Safari мог выбросить содержимое холстов, пока карта была под книгой: статичный слой (постройки)
      // перерисовывается заново, иначе после закрытия книги карта иногда оставалась пустой
      previous = null
      invalidation.invalidateStatic()
    },
    setOptions(next: SceneOptions) {
      options = { ...next }
      previous = null
      invalidation.invalidateActors()
    },
    /** Глава игры: окружение карты (дорожки, мощение, украшения) растёт вместе с хозяйством. */
    /** Наполнение большой банки 0…1; null — банки на карте нет. */
    setJar(fill: number | null) {
      jarFill = fill
    },
    setStage(next: number) {
      useStage(next)
    },
    setProduction(state: GameState | null, fraction = 0, revision = 0) {
      if (state !== production || fraction !== interpolation || revision !== productionRevision)
        invalidation.invalidateActors()
      production = state
      interpolation = fraction
      productionRevision = revision
    },
    setInteraction(next: FarmInteraction) {
      interaction = next
      invalidation.invalidateActors()
    },
    siteScreenPoint() {
      const site = constructionSite()
      return { x: camera.x + site.x * camera.scale, y: camera.y + site.y * camera.scale }
    },
    /** Середина стеклянного корпуса большой банки на экране (точка площадки фестиваля в планировке сценария). */
    jarScreenPoint() {
      const p = projectPoint({ ...anchorOf('festival'), z: 1.7 })
      return { x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale }
    },
    /** Точка на экране над постройкой по id слоя (медогонка…); z — высота над землёй. */
    placeScreenPoint(id: string, z: number) {
      const place = farm.places.get(id)
      if (!place) return { x: -999, y: -999 }
      const p = projectPoint({ ...place.anchor, z })
      return { x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale }
    },
    boardScreenPoint() {
      const p = projectPoint({ ...farm.board, z: 1.75 })
      return { x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale }
    },
    /** Лавка продала мёд: банка уходит с прилавка, всплывает монета. Не чаще раза в 20 с — продажи идут часто. */
    shopSale() {
      if (seconds - shopSold >= 20) shopSold = seconds
    },
    /** Положение камеры одной строкой: значки над постройками пересчитываются, только когда она меняется. */
    viewKey: () => `${camera.x}|${camera.y}|${camera.scale}`,
    /** Экранные точки для значков над постройками: верх каждого улья и цветник. */
    markerPoints() {
      const screen = (p: Point3) => {
        const q = projectPoint(p)
        return { x: camera.x + q.x * camera.scale, y: camera.y + q.y * camera.scale }
      }
      const top = (level?: number) => [1.3, 1.6, 1.9, 1.9, 1.9][hiveModel(level) - 1]!
      const hives: Record<number, { x: number; y: number }> = {},
        flowers: Record<number, { x: number; y: number }> = {}
      for (const hive of production?.hives ?? []) {
        const id = layerOf(hive)
        if (id) hives[hive.id] = screen({ ...anchorOf(id), z: top(hive.level) })
      }
      for (const bed of production?.flowers ?? []) {
        const id = layerOf(bed)
        if (id) flowers[bed.id] = screen({ ...anchorOf(id), z: 0.8 })
      }
      return { hives, flowers }
    },
    focusSite() {
      const site = constructionSite()
      zoom = Math.max(zoom, 2.4)
      target.scale = fit * zoom
      target.x = centerX() - site.x * target.scale
      target.y = height / 2 - (site.y - ((2.75 * frame.width) / frame.ortho) * 0.25) * target.scale
      clampCamera()
    },
    /** Камера к постройке по id слоя (площадка фестиваля, медогонка…). */
    /** Праздник у постройки: три залпа конфетти, пасечник машет. */
    /**
     * Котик-пчёлка пролетает через видимую часть карты за ~9 с слева направо или наоборот.
     * onCatch — щелчок по нему, с точкой на экране. false — котик уже в полёте или сцена не видна.
     */
    launchCat(onCatch: (screen: { x: number; y: number }) => void) {
      if (cat || !width) return false
      // скелет грузится заранее: котик должен быть виден с первого кадра полёта
      skeleton('cat', catSpine.load)
      pic(catSpine.page)
      const left = -camera.x / camera.scale,
        right = (width - camera.x) / camera.scale,
        top = -camera.y / camera.scale,
        bottom = (height - camera.y) / camera.scale
      const pad = catSize().w,
        y = top + (bottom - top) * (0.3 + Math.random() * 0.35),
        lift = (bottom - top) * (Math.random() - 0.5) * 0.2
      const fromLeft = Math.random() < 0.5
      cat = {
        t: 0,
        duration: 9,
        from: { x: fromLeft ? left - pad : right + pad, y },
        to: { x: fromLeft ? right + pad : left - pad, y: y + lift },
        caught: null,
        hold: null,
        x: 0,
        y: 0,
        onCatch,
      }
      invalidation.invalidateActors()
      return true
    },
    /** Дикий рой медленно плывёт через видимую часть карты (~16 с). false — рой уже летит или сцена не видна. */
    launchSwarm(onCatch: (screen: { x: number; y: number }) => void) {
      if (swarm || !width) return false
      const left = -camera.x / camera.scale,
        right = (width - camera.x) / camera.scale,
        top = -camera.y / camera.scale,
        bottom = (height - camera.y) / camera.scale
      const pad = swarmRadius() * 2,
        y = top + (bottom - top) * (0.35 + Math.random() * 0.3)
      const fromLeft = Math.random() < 0.5
      swarm = {
        t: 0,
        duration: 16,
        from: { x: fromLeft ? left - pad : right + pad, y },
        to: { x: fromLeft ? right + pad : left - pad, y: y + (bottom - top) * (Math.random() - 0.5) * 0.15 },
        caught: null,
        x: fromLeft ? left - pad : right + pad,
        y,
        onCatch,
      }
      invalidation.invalidateActors()
      return true
    },
    /**
     * Редкая пчела прилетает к случайному цветнику и кружит у него. onLeave — улетела непойманной.
     * false — она уже здесь, цветников нет или сцена не видна.
     */
    launchRareBee(kind: RareBeeKind, onCatch: (screen: { x: number; y: number }) => void, onLeave: () => void) {
      const beds = production?.flowers ?? []
      if (gold || !width || !beds.length) return false
      const bed = beds[Math.floor(Math.random() * beds.length)]!
      const place = farm.places.get(layerOf(bed) ?? '')
      if (!place) return false
      skeleton('bee', beeSpine.load)
      pic(beeSpine.page)
      // кружит у цветника сбоку: над серединой висят значки полива и сбора, они перехватили бы нажатие
      const m = frame.width / frame.ortho,
        center = projectPoint({ ...place.anchor, z: 1 }),
        at = { x: center.x + 1.5 * m, y: center.y - 0.2 * m }
      const left = -camera.x / camera.scale,
        right = (width - camera.x) / camera.scale,
        top = -camera.y / camera.scale
      const pad = (frame.width / frame.ortho) * 1.5
      const fromLeft = at.x > (left + right) / 2
      const start = { x: fromLeft ? left - pad : right + pad, y: top + (at.y - top) * 0.4 }
      gold = {
        t: 0,
        from: start,
        at,
        to: { x: fromLeft ? right + pad : left - pad, y: top - pad },
        caught: null,
        x: start.x,
        y: start.y,
        dir: fromLeft ? 'E' : 'W',
        look: RARE_LOOKS[kind],
        onCatch,
        onLeave,
      }
      invalidation.invalidateActors()
      return true
    },
    /** Где сейчас золотая пчела (экран): для подсказки и камеры; null — её нет. */
    rareBeePoint() {
      return gold && gold.caught === null
        ? { x: camera.x + gold.x * camera.scale, y: camera.y + gold.y * camera.scale }
        : null
    },
    /** Где сейчас голова покупателя, на которого нажали последним; null — ушёл с карты. */
    tappedBuyerPoint() {
      if (!tappedBuyer || tappedBuyer.done) return null
      return buyerHead(tappedBuyer)
    },
    /** Пасхалка «Медовый танец»: пасечник кружится и машет. */
    keeperDance(seconds = 3) {
      const ok = keeper?.dance(seconds) ?? false
      if (ok) invalidation.invalidateActors()
      return ok
    },
    /** Чит: покупатель приходит за уже оплаченной посылкой. false — атласов покупателей нет. */
    cheatBuyer() {
      if (!buyerPack) return false
      const m = meeting(),
        skin = skinFor(Math.floor(Math.random() * buyerPack.meta.buyers.length))
      const v = createVisitor({
        graph: walkGraph,
        skin,
        rows: buyerPack.meta.rows,
        exit: () => yardGate(),
        spot: { at: m.buyer, face: m.keeper },
        kind: 'buyer',
        scale: KEEPER_SCALE,
        obstacles: () => keeperObstacles,
      })
      v.pay()
      visitors.push({ v, skin, role: 'buyer', keeperTo: m.keeper })
      wantSheets(skin)
      return true
    },
    /** crowd — финал истории: у площадки собираются и танцуют гости. */
    celebrate(id: string, crowd = false) {
      const place = farm.places.get(id)
      if (!place) return
      if (crowd) partyCrowd(id)
      const at = projectPoint({ ...place.anchor, z: 1.2 })
      for (const [i, count] of [140, 110, 110].entries()) setTimeout(() => !disposed && burst(at, count), i * 800)
      keeper?.cheer()
      invalidation.invalidateActors()
    },
    /** Пробная сцена: показать долину; focus — подвести к ней камеру. */
    async openValley(focus = true) {
      if (valleyShown) return
      if (!valleyGround || valleyShown || disposed) return
      valleyShown = true
      mapHeight = valleyTop + valleyGround.height
      staticCanvas.height = mapHeight
      fit = Math.max(width / mapWidth, height / mapHeight)
      invalidation.invalidateView()
      if (focus) focusValley()
      else clampCamera()
    },
    focusValley,
    focusPlace,
    centerSelection,
    focusBoard() {
      const p = projectPoint({ ...farm.board, z: 0.8 })
      zoom = 2
      target.scale = fit * zoom
      target.x = centerX() - p.x * target.scale
      target.y = centerY() - p.y * target.scale
      clampCamera()
    },
    resetCamera,
    zoomIn() {
      const p = projectPoint({ x: (farm.first.x + farm.flower.x) / 2, y: (farm.first.y + farm.flower.y) / 2, z: 0.7 })
      zoom = 2
      target.scale = fit * zoom
      target.x = centerX() - p.x * target.scale
      target.y = centerY() - p.y * target.scale
      clampCamera()
    },
    destroy() {
      disposed = true
      offLocale()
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
      catCanvas.remove()
      staticCanvas.width = staticCanvas.height = 1
    },
  }
}
