import {
  LAVENDER_VALLEY_ANCHORS,
  LAVENDER_VALLEY_ROAD,
  type LavenderValleyBuilding,
} from '../../game/world/lavender-valley'
import { project, type CameraFrame, type Point3 } from './flight'

type Vector = [number, number, number]
type Landmark = { world: Vector; pixel: [number, number] }
export type LayerKind = 'hive' | 'flower' | 'board' | 'well' | 'extractor' | 'shop' | 'festival' | 'melter'
export interface FarmObject {
  id: string
  kind: string
  variety: string | null
  chapter_hint: number
  exported: boolean
  anchor: Landmark
  access: Landmark
  footprint_half_m: [number, number]
  image?: string
  shadow?: string
  entrance?: Landmark
  landing?: Landmark
  /** Слои улучшенного улья по номеру модели: 2 — третий корпус, 3 — с медовой надставкой. */
  levels?: Record<string, { image: string; shadow: string }>
  /** Вид из manifest.looks: улей и клумба — по сорту и уровню, лавка — по уровню. image/shadow — вид по умолчанию. */
  look?: LookKind
  /** Заслон по главам: окружение (ограда, куст, столб) перед постройкой — кладётся поверх неё. pack_covers.py. */
  covers?: Record<string, string>
  /** Слой политого цветника: тёмная влажная земля и капли. Тень общая. */
  wet?: string
  /** Покадровая анимация поверх слоя (рукоятка медогонки): кадры в ряд, x/y — место в кадре карты. */
  animation?: { image: string; x: number; y: number; width: number; height: number; frames: number; fps: number }
  /**
   * Скелет Spine поверх слоя (медогонка, колодец): начало скелета — в anchor, scale — пикселей карты на единицу Spine,
   * skip — слоты, которые уже есть в неподвижном слое и тени.
   */
  spine?: { scale: number; skip: string[] }
}
export interface ValleyLayout {
  ground: string
  top: number
  slots: Record<string, { anchor: Landmark; access: Landmark; entrance?: Landmark; landing?: Landmark }>
  paths: [number, number][][]
  fences: [[number, number], [number, number]][]
  gate: [number, number]
}
/** В долине сорт выбирает игрок: одна модель на все места — улей hive_1, клумбы по сортам. */
export const VALLEY_SOURCE = {
  hive: 'hive_1',
  clover: 'bed_clover_1',
  lavender: 'bed_lavender_5',
  buckwheat: 'bed_buckwheat_7',
}
/** Слой постройки на месте долины: v_g3_h1, у клумбы — с сортом (v_g3_f1_lavender). */
export const valleyLayerId = (slot: string, variety?: string | null) =>
  `v_${slot.replace(':', '_')}${slot.includes(':f') ? `_${variety ?? 'clover'}` : ''}`
/** Глава дорожек и оград долины: видны, когда долина открыта (окружение двора — до главы 5). */
export const VALLEY_CHAPTER = 6
export interface JarHoney {
  center: Vector
  a: number
  b: number
  bottom: number
  top: number
}
export type LookKind = 'hive' | 'bed' | 'shop'
/** Вид постройки: картинки и сдвиг их левых верхних углов от точки основания, в пикселях карты. */
export interface Look {
  image: string
  shadow: string
  at: [number, number]
  shadowAt: [number, number]
}
/** Виды построек одного типа (общие для всех мест) и скелет Spine поверх неподвижного вида. */
export interface LookSet {
  skins: Record<string, Look>
  spine?: { scale: number; skip: string[] }
}
export interface FarmManifest {
  version: 3
  chapter: number
  source: string
  width: number
  height: number
  camera: {
    type: 'orthographic'
    ortho_scale: number
    pixels_per_meter: number
    elevation: number
    azimuth: number
    center: Vector
    right: Vector
    up: Vector
  }
  light: { sun_energy: number; sun_color: Vector; sun_direction: Vector }
  ground: string
  /** Окружение по главам (дорожки, ограды, мощение, фонари): номер главы → файл. Нет главы — берётся ближняя ниже. */
  grounds?: Record<string, string>
  water: { water: string; fall: string; foam: string }
  points: Record<string, Landmark>
  /** Дорожки по главам: ломаные на земле. */
  /** until — последняя глава, где дорожка ещё видна (хвост дороги за мостом пропадает, когда открыта долина). */
  paths?: { chapter: number; until?: number; world: [number, number][] }[]
  /** Сегменты оград из плана окружения, в координатах земли. */
  fences?: { chapter: number; world: [[number, number], [number, number]] }[]
  /** Мелочи окружения (лавка, инструменты…): точка на земле. */
  decor?: { id: string; chapter: number; world: [number, number] }[]
  bee: {
    image: string
    frame: [number, number]
    pivot: [number, number]
    pixels_per_meter: number
    scale_to_scene: number
    rows: string[]
  }
  views: { start: { rect_px: [number, number, number, number] }; full: { rect_px: [number, number, number, number] } }
  /**
   * Фонари окружения отдельными слоями (место в кадре — в offsets): дорисовываются поверх пасечника,
   * когда он проходит за фонарём. base — точка основания столба в кадре, по ней сравнивается глубина.
   */
  lanterns?: { image: string; chapter: number; base: [number, number] }[]
  /**
   * Большая банка (сценарий «Большая банка»; точка — jar в jar_map): банка со стеклом (image — передний слой,
   * back — то, что за полостью) и её тень; место в кадре — в offsets. Мёд игра рисует сама: honey — эллипсоид
   * полости в мировых координатах (центр, радиусы a по горизонтали и b по вертикали) и высоты дна и горлышка.
   */
  jar?: { image: string; back: string; shadow: string; honey: JarHoney }
  /**
   * «Восковой шедевр» (на месте банки): подставка, статуя под покрывалом и открытая, предметы работы над ней
   * (появляются по одному с каждой готовой деталью) и восковая мастерская (на месте медогонки); у каждого — тень.
   */
  statue?: StatueLayers
  /**
   * Своя планировка сценария «Большая банка»: та же долина, другая расстановка. Окружение (без фестиваля и доски),
   * точки построек (банка — id jar, на месте колодца; колодец — на опушке), дорожки и слои перенесённых построек.
   */
  jar_map?: {
    ground: string
    objects: { id: string; anchor: Landmark; access: Landmark; footprint_half_m: [number, number]; variety?: string }[]
    paths: { chapter: number; world: [number, number][] }[]
    layers: Record<string, { image: string; shadow: string; wet?: string }>
  }
  /**
   * Акт 2 — долина за рекой: полоса карты под кадром (ground с строки top: верх полосы плавно переходит в кадр),
   * места участков g3/g4 (точки как у построек), дорожки, ограды и выход покупателей за нижний край.
   */
  valley?: ValleyLayout
  /**
   * Твёрдое окружение со сцены Blender (кусты, стволы, камни, ограды, фонари, мелочи): прямоугольник на земле
   * [x0, y0, x1, y1] и глава, с которой он нарисован (6 — долина). Пасечник и покупатели обходят.
   */
  solids?: [number, number, number, number, number][]
  /**
   * Воскоплавка (акт 2 «Маленькой пасеки»): слой и тень, место в долине; statue — где те же картинки стоят
   * восковой мастерской «Воскового шедевра» (левые верхние углы обрезанных слоёв).
   */
  /** Виды ульев, клумб и лавки по ключу: 'clover-3' (сорт-уровень), у лавки — '7'. */
  looks?: Partial<Record<LookKind, LookSet>>
  melter?: {
    image: string
    shadow: string
    anchor: Landmark
    access: Landmark
    footprint_half_m: [number, number]
    statue: { image: [number, number]; shadow: [number, number] }
    /**
     * Анимация в долине — скелет Spine (src/assets/spine/wax-melter): слой image — тело постройки из того же атласа,
     * поверх игра рисует скелет. origin — начало скелета в кадре карты, scale — пикселей карты на единицу Spine,
     * skip — слоты, которые уже есть в неподвижном слое.
     */
    spine?: MelterSpine
  }
  /** Слои построек обрезаны до непрозрачного: где вырез стоит в кадре карты. Нет записи — слой во весь кадр. */
  offsets?: Record<string, [number, number]>
  objects: FarmObject[]
}
export interface MelterSpine {
  origin: [number, number]
  scale: number
  skip: string[]
}
const manifests = import.meta.glob<unknown>('../../assets/blender/farm-layers/manifest.json', {
  eager: true,
  import: 'default',
})
const images = import.meta.glob<string>('../../assets/blender/farm-layers/*.{png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
})
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const vector = (v: unknown, size: number): v is number[] =>
  Array.isArray(v) && v.length === size && v.every((n) => typeof n === 'number' && Number.isFinite(n))
const file = (v: unknown): v is string => typeof v === 'string' && /^[\w-]+\.(png|webp)$/.test(v)
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const landmark = (v: unknown) => record(v) && vector(v.world, 3) && vector(v.pixel, 2)
export const point3 = ([x, y, z]: readonly number[]): Point3 => ({ x: x!, y: y!, z: z! })

export function farmCamera(manifest: Pick<FarmManifest, 'camera' | 'width' | 'height'>): CameraFrame {
  const c = manifest.camera
  return {
    width: manifest.width,
    height: manifest.height,
    ortho: c.ortho_scale,
    elevation: (c.elevation * Math.PI) / 180,
    center: point3(c.center),
    right: point3(c.right),
    up: point3(c.up),
  }
}

/** Validate coordinates and exported layers; future chapter metadata does not create buildings. */
const STATUE_FILES = [
  'stand',
  'standShadow',
  'image',
  'shadow',
  'veil',
  'veilShadow',
  'workshop',
  'workshopShadow',
] as const
export type StatueLayers = Record<(typeof STATUE_FILES)[number], string> & {
  props: { image: string; shadow: string }[]
}

export function parseFarmManifest(value: unknown): FarmManifest {
  const fail = (message: string): never => {
    throw new Error(`Комплект хозяйства: ${message}`)
  }
  if (
    !record(value) ||
    value.version !== 3 ||
    value.chapter !== 1 ||
    value.width !== 2560 ||
    value.height !== 1440 ||
    !file(value.ground)
  )
    return fail('неверный формат первой главы.')
  const c = value.camera
  if (
    !record(c) ||
    c.type !== 'orthographic' ||
    !positive(c.ortho_scale) ||
    !positive(c.pixels_per_meter) ||
    Math.abs(c.pixels_per_meter - value.width / c.ortho_scale) > 1e-4 ||
    c.elevation !== 35 ||
    c.azimuth !== 45 ||
    !vector(c.center, 3) ||
    !vector(c.right, 3) ||
    !vector(c.up, 3)
  )
    return fail('неверная камера.')
  const elevation = (35 * Math.PI) / 180,
    right = [Math.SQRT1_2, Math.SQRT1_2, 0],
    up = [-Math.SQRT1_2 * Math.sin(elevation), Math.SQRT1_2 * Math.sin(elevation), Math.cos(elevation)]
  if (c.right.some((n, i) => Math.abs(n - right[i]!) > 1e-4) || c.up.some((n, i) => Math.abs(n - up[i]!) > 1e-4))
    return fail('камера несовместима с направлениями пчелы.')
  if (
    !record(value.water) ||
    !['water', 'fall', 'foam'].every((k) => file((value.water as Record<string, unknown>)[k]))
  )
    return fail('неполные слои воды.')
  if (!record(value.views)) return fail('нет видов камеры.')
  for (const key of ['start', 'full']) {
    const view = value.views[key]
    if (!record(view) || !vector(view.rect_px, 4)) return fail('неверный вид камеры.')
    const [x, y, w, h] = view.rect_px as [number, number, number, number]
    if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > value.width || y + h > value.height)
      return fail('вид выходит за кадр.')
  }
  if (
    !Array.isArray(value.objects) ||
    !value.objects.every(
      (o) =>
        record(o) &&
        typeof o.id === 'string' &&
        typeof o.kind === 'string' &&
        Number.isInteger(o.chapter_hint) &&
        typeof o.exported === 'boolean' &&
        landmark(o.anchor) &&
        landmark(o.access) &&
        vector(o.footprint_half_m, 2) &&
        o.footprint_half_m.every(positive) &&
        (!o.exported ||
          (['hive', 'flower', 'board', 'well', 'extractor', 'shop', 'festival'].includes(o.kind) &&
            file(o.image) &&
            file(o.shadow))) &&
        (o.wet === undefined || file(o.wet)) &&
        (o.levels === undefined ||
          (record(o.levels) && Object.values(o.levels).every((v) => record(v) && file(v.image) && file(v.shadow)))),
    )
  )
    return fail('неверные постройки или ссылки на слои.')
  if (new Set(value.objects.map((o) => o.id)).size !== value.objects.length) return fail('повторяющиеся постройки.')
  if (
    value.looks !== undefined &&
    !(
      record(value.looks) &&
      Object.values(value.looks).every(
        (set) =>
          record(set) &&
          record(set.skins) &&
          Object.values(set.skins).every(
            (v) => record(v) && file(v.image) && file(v.shadow) && vector(v.at, 2) && vector(v.shadowAt, 2),
          ),
      )
    )
  )
    return fail('неверные виды построек.')
  for (const [id, kind] of [
    ['hive_1', 'hive'],
    ['hive_2', 'hive'],
    ['bed_clover_1', 'flower'],
  ]) {
    const obj = value.objects.find((o) => o.id === id)
    if (
      !obj?.exported ||
      obj.kind !== kind ||
      (kind === 'hive' && (!landmark(obj.entrance) || !landmark(obj.landing))) ||
      (kind === 'flower' && obj.variety !== 'clover')
    )
      return fail('нет стартового улья, цветника или второго улья.')
  }
  if (!record(value.points) || !Object.values(value.points).every(landmark)) return fail('неверные игровые точки.')
  if (
    value.fences !== undefined &&
    (!Array.isArray(value.fences) ||
      !value.fences.every(
        (f) =>
          record(f) &&
          Number.isInteger(f.chapter) &&
          Array.isArray(f.world) &&
          f.world.length === 2 &&
          f.world.every((point) => vector(point, 2)),
      ))
  )
    return fail('неверные координаты оград.')
  if (
    value.lanterns !== undefined &&
    !(
      Array.isArray(value.lanterns) &&
      value.lanterns.every((l) => record(l) && file(l.image) && Number.isInteger(l.chapter) && vector(l.base, 2))
    )
  )
    return fail('неверные слои фонарей.')
  if (
    value.jar !== undefined &&
    !(
      record(value.jar) &&
      file(value.jar.image) &&
      file(value.jar.back) &&
      file(value.jar.shadow) &&
      record(value.jar.honey) &&
      vector(value.jar.honey.center, 3) &&
      [value.jar.honey.a, value.jar.honey.b].every(positive) &&
      typeof value.jar.honey.bottom === 'number' &&
      typeof value.jar.honey.top === 'number' &&
      value.jar.honey.top > value.jar.honey.bottom
    )
  )
    return fail('неверные слои большой банки.')
  if (
    value.statue !== undefined &&
    !(
      record(value.statue) &&
      STATUE_FILES.every((k) => file((value.statue as Record<string, unknown>)[k])) &&
      Array.isArray(value.statue.props) &&
      value.statue.props.every((p) => record(p) && file(p.image) && file(p.shadow))
    )
  )
    return fail('неверные слои восковой статуи.')
  const map = value.jar_map
  if (
    map !== undefined &&
    !(
      record(map) &&
      file(map.ground) &&
      Array.isArray(map.objects) &&
      map.objects.every((o) => record(o) && typeof o.id === 'string' && landmark(o.anchor) && landmark(o.access)) &&
      map.objects.some((o) => record(o) && o.id === 'jar') &&
      Array.isArray(map.paths) &&
      record(map.layers) &&
      Object.values(map.layers).every(
        (v) => record(v) && file(v.image) && file(v.shadow) && (v.wet === undefined || file(v.wet)),
      )
    )
  )
    return fail('неверная планировка большой банки.')
  const valley = value.valley
  if (
    valley !== undefined &&
    !(
      record(valley) &&
      file(valley.ground) &&
      typeof valley.top === 'number' &&
      record(valley.slots) &&
      Object.values(valley.slots).every((s) => record(s) && landmark(s.anchor) && landmark(s.access)) &&
      Array.isArray(valley.paths) &&
      Array.isArray(valley.fences) &&
      vector(valley.gate, 2)
    )
  )
    return fail('неверная долина.')
  const bee = value.bee
  if (
    !record(bee) ||
    !file(bee.image) ||
    !vector(bee.frame, 2) ||
    bee.frame.some((n) => n !== 96) ||
    !vector(bee.pivot, 2) ||
    bee.pivot.some((n) => n !== 48) ||
    !positive(bee.pixels_per_meter) ||
    !positive(bee.scale_to_scene) ||
    Math.abs(bee.scale_to_scene - c.pixels_per_meter / bee.pixels_per_meter) > 1e-4 ||
    !Array.isArray(bee.rows) ||
    bee.rows.join(',') !== 'E,SE,S,SW,W,NW,N,NE'
  )
    return fail('несовместимый атлас пчелы.')
  const manifest = value as unknown as FarmManifest,
    camera = farmCamera(manifest)
  for (const p of [
    ...Object.values(manifest.points),
    ...(manifest.jar_map?.objects ?? []).flatMap((o) => [o.anchor, o.access]),
    ...Object.values(manifest.valley?.slots ?? {}).flatMap((o) => [o.anchor, o.access]),
    ...manifest.objects.flatMap((o) => [
      o.anchor,
      o.access,
      ...(o.entrance ? [o.entrance] : []),
      ...(o.landing ? [o.landing] : []),
    ]),
  ]) {
    const projected = project(point3(p.world), camera)
    if (Math.hypot(projected.x - p.pixel[0], projected.y - p.pixel[1]) > 0.2)
      return fail('проекция точки не совпадает с камерой.')
  }
  return manifest
}

/** Места сбора на клумбе относительно её центра. */
const SPOTS = [
  [-0.42, -0.25],
  [0, -0.25],
  [0.42, -0.25],
  [-0.3, 0.25],
  [0.3, 0.25],
] as const

/**
 * Где пчела зависает над клумбой. Клумбы на Spine (look 'bed'): цветы до 0,6 м. Пчела висит так, чтобы на экране
 * она вся была над цветами в своём столбце: над задней половиной — 0,9 м, над передней — 1,35 м (там за ней
 * поднимаются цветы задних рядов). Проверено по всем 9 видам клумб с низом пчелы (запас 3–37 px). Рисованные клумбы «Большой банки» ниже: стебли клевера 0,34 м, у лаванды колоски на 0,2 м выше.
 */
function picking(o: FarmObject): Point3[] {
  const [x0, y0, ground = 0] = o.anchor.world
  const spine = o.look === 'bed'
  return SPOTS.map(([x, y], i) => ({
    x: x0! + x!,
    y: y0! + y!,
    z: ground + (spine ? (y! < 0 ? 1.35 : 0.9) : 0.43 + (o.variety === 'lavender' ? 0.2 : 0)) + i * 0.02,
  }))
}

export function farmGeometry(manifest: FarmManifest) {
  const get = (id: string) => manifest.objects.find((o) => o.id === id)!
  const first = get('hive_1'),
    second = get('hive_2'),
    bed = get('bed_clover_1'),
    flower = point3(bed.anchor.world)
  const pickingPoints = picking(bed)
  // The rear hive's arc passes in front of the entire hive group, outside the first footprint.
  // Улей второго ряда летит к лаванде за домом: сначала вбок, мимо первого улья.
  const departure = (hive: FarmObject) => {
    const p = point3(hive.entrance!.world)
    if (hive.id === 'hive_3') return { x: p.x + 1.4, y: p.y - 0.9, z: p.z + 0.9 }
    return { x: p.x + 0.25, y: p.y - (hive.id === 'hive_2' ? 7 : 1.5), z: p.z + 0.65 }
  }
  // Каждая постройка: точка на земле; у ульев — леток и точка вылета, у клумб — цель и места сбора.
  const places = new Map(
    manifest.objects.map((o) => {
      const anchor = point3(o.anchor.world)
      return [
        o.id,
        {
          anchor,
          access: point3(o.access.world),
          entrance: o.entrance ? point3(o.entrance.world) : undefined,
          departure: o.entrance ? departure(o) : undefined,
          target: { ...anchor, z: picking(o)[0]!.z + 0.04 },
          picking: picking(o),
        },
      ] as const
    }),
  )
  return {
    board: point3(get('board').anchor.world),
    first: point3(first.anchor.world),
    second: point3(second.anchor.world),
    flower,
    entrances: [point3(first.entrance!.world), point3(second.entrance!.world)],
    departures: [departure(first), departure(second)],
    pickingPoints,
    target: { ...flower, z: flower.z + 0.74 },
    startRect: manifest.views.start.rect_px,
    places,
  }
}

/**
 * Манифест в планировке сценария «Большая банка»: точки и слои перенесённых построек подменяются, банка встаёт
 * на место площадки фестиваля (её слой карта не рисует — только точку), окружение одно на все главы,
 * фонари — те, что стоят в окружении сценария (до главы 4).
 */
export function jarLayout(manifest: FarmManifest): FarmManifest {
  const map = manifest.jar_map
  if (!map) return manifest
  const spot = new Map(map.objects.map((o) => [o.id === 'jar' ? 'festival' : o.id, o]))
  return {
    ...manifest,
    ground: map.ground,
    grounds: {},
    paths: map.paths.map((path) => ({ ...path, chapter: 1 })),
    fences: manifest.fences?.map((fence) => ({ ...fence, chapter: 1 })),
    lanterns: (manifest.lanterns ?? []).filter((l) => l.chapter <= 4).map((l) => ({ ...l, chapter: 1 })),
    objects: manifest.objects.map((o) => {
      const at = spot.get(o.id),
        art = map.layers[o.id]
      if (!at) return o
      return {
        ...o,
        anchor: at.anchor,
        access: at.access,
        footprint_half_m: at.footprint_half_m,
        variety: at.variety ?? o.variety,
        ...(art
          ? { image: art.image, shadow: art.shadow, wet: art.wet, levels: undefined, look: undefined, exported: true }
          : {}),
      }
    }),
  }
}

/** Переносим вырезанные слои и все точки объекта на одну проекционную дельту. */
function lavenderValleyLayout(manifest: FarmManifest): FarmManifest {
  const frame = farmCamera(manifest)
  const offsets = { ...manifest.offsets }
  const objects = manifest.objects.map((object) => {
    const target = LAVENDER_VALLEY_ANCHORS[object.id as LavenderValleyBuilding]
    if (!target) return object
    const [x, y] = object.anchor.world
    const dx = target[0] - x,
      dy = target[1] - y
    const move = (from: Landmark): Landmark => {
      const world: Vector = [from.world[0] + dx, from.world[1] + dy, from.world[2]]
      const pixel = project(point3(world), frame)
      return { world, pixel: [pixel.x, pixel.y] }
    }
    const anchor = move(object.anchor)
    const [px, py] = object.anchor.pixel
    const files = [
      object.image,
      object.shadow,
      object.wet,
      ...Object.values(object.levels ?? {}).flatMap((level) => [level.image, level.shadow]),
    ]
    for (const file of files) {
      const offset = file && offsets[file]
      if (offset) offsets[file] = [offset[0] + anchor.pixel[0] - px, offset[1] + anchor.pixel[1] - py]
    }
    return {
      ...object,
      anchor,
      access: move(object.access),
      entrance: object.entrance && move(object.entrance),
      landing: object.landing && move(object.landing),
    }
  })
  return {
    ...manifest,
    objects,
    offsets,
    paths: [...(manifest.paths ?? []), { chapter: 4, world: LAVENDER_VALLEY_ROAD.map(([x, y]) => [x, y]) }],
  }
}

export function availableFarmPack(scenario?: 'jar' | 'statue' | 'lavender-valley') {
  const raw = Object.values(manifests)[0]
  if (raw === undefined) return null
  const parsed = parseFarmManifest(raw)
  const base = scenario === 'lavender-valley' ? lavenderValleyLayout(parsed) : scenario ? jarLayout(parsed) : parsed
  const url = (name: string) => {
    const value = images[`../../assets/blender/farm-layers/${name}`]
    if (!value) throw new Error(`Не найден слой хозяйства: ${name}`)
    return value
  }
  const { manifest, layers: valleyLayers } = scenario ? { manifest: base, layers: [] } : withValley(base, url)
  const lookOffsets: Offsets = []
  // виды построек дополняют lookOffsets — до того, как из них соберутся положения картинок
  const objects = manifest.objects
    .filter((o) => o.exported)
    .map((o) => ({
      id: o.id,
      kind: o.kind as LayerKind,
      image: url(o.image!),
      shadow: url(o.shadow!),
      wet: o.wet ? url(o.wet) : null,
      animation: o.animation ? { ...o.animation, image: url(o.animation.image) } : null,
      offset: { x: 0, y: 0 },
      looks: Object.entries(o.levels ?? {}).map(([level, v]) => ({
        key: level,
        image: url(v.image),
        shadow: url(v.shadow),
      })),
      look: null as LookKind | null,
      // вид по сорту и уровню: свои адреса с меткой места
      ...(lookLayers(manifest, url, o, o.id, o.anchor.pixel, lookOffsets) ?? {}),
      // «Восковой шедевр»: на месте медогонки — восковая мастерская
      ...(scenario === 'statue' && o.id === 'extractor' && manifest.statue
        ? {
            image: url(manifest.statue.workshop),
            shadow: url(manifest.statue.workshopShadow),
            animation: null,
            looks: [],
            look: null,
          }
        : {}),
    }))
    .concat(valleyLayers.map((l) => l.layer))
  return {
    manifest,
    valley: manifest.valley
      ? { ground: url(manifest.valley.ground), top: manifest.valley.top, gate: manifest.valley.gate }
      : null,
    /** Скелеты Spine поверх неподвижных видов клумб и лавки. */
    lookSpine: {
      hive: manifest.looks?.hive?.spine ?? null,
      bed: manifest.looks?.bed?.spine ?? null,
      shop: manifest.looks?.shop?.spine ?? null,
    },
    /** Скелет медогонки (кроме «Воскового шедевра», где на её месте мастерская). */
    extractorSpine: (scenario !== 'statue' && manifest.objects.find((o) => o.id === 'extractor')?.spine) || null,
    /** Скелет воскоплавки в долине: где и в каком масштабе рисовать. */
    melterSpine: (!scenario && manifest.melter?.spine) || null,
    /** Скелет колодца. */
    wellSpine: manifest.objects.find((o) => o.id === 'well')?.spine ?? null,
    /** Заслоны построек по главам (id объекта → глава → URL); только на обычной карте, у сценариев своя земля. */
    covers: new Map(
      scenario
        ? []
        : manifest.objects.flatMap((o) =>
            o.covers ? [[o.id, new Map(Object.entries(o.covers).map(([k, v]) => [Number(k), url(v)]))] as const] : [],
          ),
    ),
    /** Где в кадре карты стоит обрезанный слой, по URL картинки. */
    offsets: new Map([
      ...Object.entries(manifest.offsets ?? {}).map(([name, at]) => [url(name), at] as const),
      ...valleyLayers.flatMap((l) => l.offsets),
      ...lookOffsets,
      // «Восковой шедевр»: тень воскоплавки — у восковой мастерской на месте медогонки (картинка своя, место — в offsets)
      ...(scenario === 'statue' && manifest.melter
        ? ([[url(manifest.melter.shadow), manifest.melter.statue.shadow]] as const)
        : []),
    ]),
    ground: url(manifest.ground),
    grounds: Object.fromEntries(Object.entries(manifest.grounds ?? {}).map(([k, v]) => [Number(k), url(v)])) as Record<
      number,
      string
    >,
    water: [manifest.water.water, manifest.water.fall, manifest.water.foam].map(url),
    lanterns: (manifest.lanterns ?? []).map((l) => ({ image: url(l.image), chapter: l.chapter, base: l.base })),
    jar: manifest.jar
      ? {
          image: url(manifest.jar.image),
          back: url(manifest.jar.back),
          shadow: url(manifest.jar.shadow),
          honey: manifest.jar.honey,
        }
      : null,
    statue: manifest.statue
      ? ({
          ...(Object.fromEntries(STATUE_FILES.map((k) => [k, url(manifest.statue![k])])) as Record<
            (typeof STATUE_FILES)[number],
            string
          >),
          props: manifest.statue.props.map((p) => ({ image: url(p.image), shadow: url(p.shadow) })),
        } satisfies StatueLayers)
      : null,
    atlas: url(manifest.bee.image),
    objects,
  }
}

const near = (line: [number, number][], x: number, y: number) =>
  line.some(([a, b]) => Math.abs(a - x) < 0.05 && Math.abs(b - y) < 0.05)
/**
 * Постройки долины: те же слои, что во дворе (ортографическая камера — модель одинакова в любом месте),
 * сдвинутые на разницу проекций. У одной картинки в каждом месте своё положение в кадре, поэтому адрес
 * получает метку места (#v_g3_h1): браузер грузит тот же файл, а сцена хранит отдельное положение.
 */
type Offsets = (readonly [string, [number, number]])[]
/**
 * Виды постройки на её месте: у одной картинки в каждом месте своё положение, поэтому адрес получает метку
 * места (#id). Положение — точка основания плюс сдвиг вида.
 */
function lookLayers(
  manifest: FarmManifest,
  url: (name: string) => string,
  o: FarmObject,
  id: string,
  [ax, ay]: [number, number],
  offsets: Offsets,
) {
  const set = o.look ? manifest.looks?.[o.look] : undefined
  if (!set) return null
  const place = (name: string, [dx, dy]: [number, number]) => {
    const tagged = `${url(name)}#${id}`
    offsets.push([tagged, [Math.round(ax + dx), Math.round(ay + dy)]] as const)
    return tagged
  }
  const looks = Object.entries(set.skins).map(([key, v]) => ({
    key,
    image: place(v.image, v.at),
    shadow: place(v.shadow, v.shadowAt),
  }))
  const first = looks.find((l) => l.key === (o.look === 'shop' ? '1' : 'clover-1')) ?? looks[0]!
  return { looks, image: first.image, shadow: first.shadow, look: o.look! }
}
/** Слой-копия на месте долины: адреса с меткой места, положения сдвинуты на (dx, dy). */
function valleyLayer(
  manifest: FarmManifest,
  url: (name: string) => string,
  src: FarmObject,
  id: string,
  [dx, dy]: [number, number],
  offsets: Offsets,
) {
  const at = (name?: string) => {
    if (!name) return null
    const tagged = `${url(name)}#${id}`
    const [x, y] = manifest.offsets?.[name] ?? [0, 0]
    offsets.push([tagged, [Math.round(x + dx), Math.round(y + dy)]] as const)
    return tagged
  }
  const p: [number, number] = [src.anchor.pixel[0] + dx, src.anchor.pixel[1] + dy]
  const own = lookLayers(manifest, url, src, id, p, offsets)
  return {
    id,
    kind: src.kind as LayerKind,
    image: own ? own.image : at(src.image)!,
    shadow: own ? own.shadow : at(src.shadow)!,
    wet: at(src.wet),
    animation: null,
    offset: { x: 0, y: 0 },
    look: own?.look ?? null,
    looks:
      own?.looks ??
      Object.entries(src.levels ?? {}).map(([level, v]) => ({
        key: level,
        image: at(v.image)!,
        shadow: at(v.shadow)!,
      })),
  }
}
type ValleyPiece = { layer: ReturnType<typeof valleyLayer>; offsets: Offsets }
function withValley(
  manifest: FarmManifest,
  url: (name: string) => string,
): { manifest: FarmManifest; layers: ValleyPiece[] } {
  const valley = manifest.valley
  if (!valley) return { manifest, layers: [] }
  const frame = farmCamera(manifest)
  const source = (id: string) => manifest.objects.find((o) => o.id === id)!
  const objects: FarmObject[] = [],
    layers: ValleyPiece[] = []
  for (const [slot, place] of Object.entries(valley.slots)) {
    const hive = slot.includes(':h')
    const kinds = hive
      ? [['hive', VALLEY_SOURCE.hive]]
      : (['clover', 'lavender', 'buckwheat'] as const).map((v) => [v, VALLEY_SOURCE[v]])
    for (const [variety, from] of kinds) {
      const src = source(from!)
      const id = valleyLayerId(slot, hive ? null : variety)
      const p = project(point3(place.anchor.world), frame)
      // сдвиг — по точке на земле: модель стоит на своём основании, высота земли входит в проекцию
      const dx = p.x - src.anchor.pixel[0],
        dy = p.y - src.anchor.pixel[1]
      objects.push({
        ...src,
        id,
        exported: false,
        chapter_hint: VALLEY_CHAPTER,
        anchor: place.anchor,
        access: place.access,
        entrance: place.entrance,
        landing: place.landing,
      })
      const offsets: Offsets = []
      layers.push({ layer: valleyLayer(manifest, url, src, id, [dx, dy], offsets), offsets })
    }
  }
  // воскоплавка — своё место в долине, своя картинка (положение слоя — в manifest.offsets)
  const melter = manifest.melter
  if (melter) {
    objects.push({
      id: 'melter',
      kind: 'melter',
      variety: null,
      chapter_hint: VALLEY_CHAPTER,
      exported: false,
      anchor: melter.anchor,
      access: melter.access,
      footprint_half_m: melter.footprint_half_m,
    } as FarmObject)
    layers.push({
      layer: {
        id: 'melter',
        kind: 'melter',
        image: url(melter.image),
        shadow: url(melter.shadow),
        wet: null,
        animation: null,
        offset: { x: 0, y: 0 },
        looks: [],
        look: null,
      },
      offsets: [],
    })
  }
  return {
    manifest: {
      ...manifest,
      objects: [...manifest.objects, ...objects],
      paths: [
        // дорога за мостом во дворе уходит за край кадра; в долине её сменяет своя — обрезаем на первой общей точке
        ...(manifest.paths ?? []).flatMap((path) => {
          const cut = path.world.findIndex(([x, y]) => valley.paths.some((line) => near(line, x, y)))
          const tail = cut >= 0 ? path.world.slice(cut + 1) : []
          if (cut < 0 || !tail.length || valley.paths.some((line) => tail.every(([x, y]) => near(line, x, y))))
            return [path]
          return [
            { ...path, world: path.world.slice(0, cut + 1) },
            { ...path, until: VALLEY_CHAPTER - 1, world: path.world.slice(cut) },
          ]
        }),
        ...valley.paths.map((world) => ({ chapter: VALLEY_CHAPTER, world })),
      ],
      fences: [...(manifest.fences ?? []), ...valley.fences.map((world) => ({ chapter: VALLEY_CHAPTER, world }))],
    },
    layers,
  }
}

/** Модель улья по игровому уровню: своя модель у каждого из пяти уровней. */
export const hiveModel = (level = 1) => Math.max(1, Math.min(5, level))

/** Frame the starting area without exposing blank margins on tall viewports. */
export function farmStartView(
  rect: readonly [number, number, number, number],
  width: number,
  height: number,
  frame: { width: number; height: number },
) {
  const [x, y, w, h] = rect
  const scale = Math.max(Math.min(width / w, height / h), width / frame.width, height / frame.height)
  return { scale, x: (width - w * scale) / 2 - x * scale, y: (height - h * scale) / 2 - y * scale }
}
