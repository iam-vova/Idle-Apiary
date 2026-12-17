import * as commands from '../game/commands/commands'
import { bedPriceOf, CONFIG, hiveBees, waterDurationOf, wellPrice, type Variety } from '../game/model/config'
import { findSlot } from '../game/world/slots'
import { FESTIVAL, SLICE_RULES, boardPending } from '../game/slice/homestead'
import { ACT2_ENABLED } from '../view-models/blender-quests'
import { melterPrice } from '../game/slice/melter'
import { buildSlot, type BuildKind } from '../game/world/build-sites'
import {
  BUCKWHEAT_SEEDS,
  LAVENDER_SEEDS,
  valleyOpen,
  valleyPrice,
  type BlenderProduction,
  type ValleyGlade,
} from './blender-production'

/** Строка меню стройки. price: null — уже построено, строить нечего; locked — почему пока нельзя. */
export interface BuildOption {
  kind: BuildKind | 'seeds' | 'buckwheatSeeds' | ValleyGlade | 'melter'
  title: string
  text: string
  price: number | null
  locked?: string
  /** «Большая банка»: откроется при этом наполнении банки (0…1) — магазин группирует такие постройки по отметкам. */
  lockedAt?: number
  icon:
    | 'hive'
    | 'flower'
    | 'lavender'
    | 'board'
    | 'well'
    | 'seeds'
    | 'buckwheatSeeds'
    | 'buckwheat'
    | 'extractor'
    | 'shop'
    | 'festival'
    | 'workshop'
    | 'melter'
}

/** Семена лаванды куплены: в ядре это открытая вторая поляна. */
export const lavenderOpen = (session: BlenderProduction) => session.game.plots.some((p) => p.id === 'g1' && p.unlocked)

export const buckwheatOpen = (session: BlenderProduction) => session.game.plots.some((p) => p.id === 'g2' && p.unlocked)

/**
 * Меню стройки по главе (индекс с нуля). Главы 1–2 — улей, цветник и доска; с главы 3 — медогонка;
 * с главы 4 (сад) — лавка, вторая клумба клевера, лаванда и колодец; с главы 5 — гречиха и площадка фестиваля.
 * festivalGoalsDone — все цели главы 5 выполнены (тогда открывается площадка).
 */
export function buildOptions(session: BlenderProduction, chapter: number, festivalGoalsDone = false): BuildOption[] {
  const game = session.game
  const free = (kind: BuildKind) => buildSlot(game, kind) !== null
  const clover = game.flowers.filter((f) => f.variety === 'clover').length
  const board = session.homestead.board ? 'owned' : boardPending(session.homestead) ? 'pending' : 'none'
  const seeds = lavenderOpen(session)
  const lavender = game.flowers.filter((f) => f.variety === 'lavender').length
  const options: BuildOption[] = [
    {
      kind: 'hive',
      icon: 'hive',
      title: game.hives.some((h) => h.variety === 'clover') ? 'Второй улей' : 'Улей',
      text: free('hive') ? `Дом для пчёл, до ${hiveBees(CONFIG, { level: 1 })} пчёл` : 'Оба улья построены',
      price: free('hive') ? commands.hivePrice(game) : null,
    },
    {
      kind: 'flower',
      icon: 'flower',
      title: clover && chapter >= 3 ? 'Вторая клумба клевера' : 'Цветник',
      text: !free('flower') || (clover && chapter < 3) ? 'Уже разбит' : 'Клевер: нектар для пчёл',
      price: free('flower') && (!clover || chapter >= 3) ? bedPriceOf(CONFIG, 'clover') : null,
    },
    {
      kind: 'board',
      icon: 'board',
      title: 'Доска объявлений',
      text: { none: 'Заказы жителей долины', pending: 'Устанавливается', owned: 'Уже построена' }[board],
      price: board === 'owned' ? null : SLICE_RULES.boardPrice,
    },
  ]
  if (chapter < 2) return options
  options.push({
    kind: 'extractor',
    icon: 'extractor',
    title: 'Медогонка',
    text: free('extractor')
      ? `Переработка нектара ×${String(CONFIG.extractorLevels[0]!.speed).replace('.', ',')} быстрее`
      : 'Уже построена',
    price: free('extractor') ? CONFIG.prices.extractor : null,
  })
  if (chapter < 3) return options
  options.push({
    kind: 'shop',
    icon: 'shop',
    title: 'Лавка',
    text: free('shop') ? 'Сама забирает мёд: в заказ, остальное продаёт' : 'Уже открыта',
    price: free('shop') ? CONFIG.prices.shop : null,
  })
  if (!seeds)
    options.push({
      kind: 'seeds',
      icon: 'seeds',
      title: 'Семена лаванды',
      text: 'Откроют лавандовую грядку и улей',
      price: LAVENDER_SEEDS,
    })
  options.push(
    {
      kind: 'lavenderBed',
      icon: 'lavender',
      title: lavender ? 'Вторая лавандовая грядка' : 'Лавандовая грядка',
      text: free('lavenderBed') ? 'Нектар для лавандового мёда — он дороже' : 'Обе посажены',
      price: free('lavenderBed') ? bedPriceOf(CONFIG, 'lavender') : null,
      locked: seeds ? undefined : 'Нужны семена лаванды',
    },
    {
      kind: 'lavenderHive',
      icon: 'hive',
      title: 'Улей для лаванды',
      text: free('lavenderHive') ? 'Его пчёлы летают только к лаванде' : 'Уже построен',
      price: free('lavenderHive') ? commands.hivePrice(game) : null,
      locked: seeds ? undefined : 'Нужны семена лаванды',
    },
    {
      kind: 'well',
      icon: 'well',
      title: 'Колодец',
      text: free('well')
        ? `Полив держится ${waterDurationOf(CONFIG, 1) / 60} мин. вместо минуты`
        : 'Построен — улучшается в его панели',
      price: free('well') ? wellPrice(CONFIG, 0) : null,
    },
  )
  if (chapter < 4) return options
  const buckwheat = buckwheatOpen(session),
    beds = game.flowers.filter((f) => f.variety === 'buckwheat').length,
    stage = session.homestead.festival
  const needSeeds = buckwheat ? undefined : 'Нужны семена гречихи'
  if (!buckwheat)
    options.push({
      kind: 'buckwheatSeeds',
      icon: 'buckwheatSeeds',
      title: 'Семена гречихи',
      text: 'Откроют гречишные грядки и улей',
      price: BUCKWHEAT_SEEDS,
      locked: seeds ? undefined : 'Сначала семена лаванды',
    })
  options.push(
    {
      kind: 'buckwheatBed',
      icon: 'buckwheat',
      title: beds ? 'Вторая грядка гречихи' : 'Гречишная грядка',
      text: free('buckwheatBed') ? 'Много нектара, мёд тёмный и пряный' : 'Обе посажены',
      price: free('buckwheatBed') ? bedPriceOf(CONFIG, 'buckwheat') : null,
      locked: needSeeds,
    },
    {
      kind: 'buckwheatHive',
      icon: 'hive',
      title: 'Улей для гречихи',
      text: free('buckwheatHive') ? 'Его пчёлы летают только к гречихе' : 'Уже построен',
      price: free('buckwheatHive') ? commands.hivePrice(game) : null,
      locked: needSeeds,
    },
    {
      kind: 'festival',
      icon: 'festival',
      title: 'Площадка фестиваля',
      text: stage === 'none' ? 'Сцена, столы и флажки для праздника' : 'Уже построена',
      price: stage === 'none' ? FESTIVAL.price : null,
      locked: stage === 'none' && !festivalGoalsDone ? 'Сначала выполните цели главы' : undefined,
    },
  )
  if (stage !== 'done' || !ACT2_ENABLED) return options
  // Акт 2: участки за рекой. Постройки сортов после двора встают в долину — на участок с лучшей почвой.
  for (const glade of ['g3', 'g4'] as const)
    if (!valleyOpen(session, glade))
      options.push({
        kind: glade,
        icon: glade === 'g3' ? 'lavender' : 'flower',
        title: VALLEY_TEXT[glade].title,
        text: VALLEY_TEXT[glade].text,
        price: valleyPrice(glade),
        locked: glade === 'g4' && !valleyOpen(session, 'g3') ? 'Сначала Солнечный склон' : undefined,
      })
  // Воскоплавка: соты с мёда → бруски и свечи, которые просят заказы
  options.push({
    kind: 'melter',
    icon: 'melter',
    title: 'Воскоплавка',
    text: game.melter ? 'Уже построена — улучшается в её панели' : 'Соты с мёда — в бруски и свечи для заказов',
    price: game.melter ? null : melterPrice(null),
    locked: valleyOpen(session, 'g3') ? undefined : 'Сначала Солнечный склон',
  })
  return options.map((option) => {
    const sorted = ['hive', 'flower', 'lavenderHive', 'lavenderBed', 'buckwheatHive', 'buckwheatBed'].includes(
      option.kind,
    )
    const slot = sorted && option.price !== null && !option.locked ? buildSlot(game, option.kind as BuildKind) : null
    const glade = slot && findSlot(slot)?.plot
    if (glade !== 'g3' && glade !== 'g4') return option
    const variety = BED_VARIETY[option.kind as BuildKind]
    const soil = variety ? CONFIG.glades.find((g) => g.id === glade)?.soil?.[variety] : undefined
    const name = VALLEY_TEXT[glade].title
    const at = findSlot(slot!)
    return {
      ...option,
      // в долине всё дороже: цена с места постройки
      price:
        option.kind.endsWith('Hive') || option.kind === 'hive'
          ? commands.hivePrice(game, CONFIG, at)
          : commands.buildingPrice(game, 'flower', CONFIG, variety ?? 'clover', at),
      title: VALLEY_TITLE[option.kind as keyof typeof VALLEY_TITLE] ?? option.title,
      text: soil ? `${name}: нектара ×${String(soil).replace('.', ',')}` : name,
    }
  })
}

const VALLEY_TEXT = {
  g3: { title: 'Солнечный склон', text: 'За рекой: лаванде здесь лучше всего' },
  g4: { title: 'Заливной луг', text: 'За рекой: раздолье клеверу и гречихе' },
} as const
/** В долине «вторых» уже нет: строка называет сорт. */
const VALLEY_TITLE = {
  hive: 'Улей для клевера',
  flower: 'Клумба клевера',
  lavenderHive: 'Улей для лаванды',
  lavenderBed: 'Лавандовая грядка',
  buckwheatHive: 'Улей для гречихи',
  buckwheatBed: 'Гречишная грядка',
} as const
const BED_VARIETY: Partial<Record<BuildKind, Variety>> = {
  flower: 'clover',
  lavenderBed: 'lavender',
  buckwheatBed: 'buckwheat',
}
