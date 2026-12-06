import * as commands from '../game/commands/commands'
import { bedPriceOf, CONFIG, hiveBees, waterDurationOf, wellPrice } from '../game/model/config'
import { FESTIVAL, SLICE_RULES, boardPending } from '../game/slice/homestead'
import { buildSlot, type BuildKind } from '../rendering/blender/farm-layout'
import { BUCKWHEAT_SEEDS, LAVENDER_SEEDS, type BlenderProduction } from './blender-production'

/** Строка меню стройки. price: null — уже построено, строить нечего; locked — почему пока нельзя. */
export interface BuildOption {
  kind: BuildKind | 'seeds' | 'buckwheatSeeds'
  title: string
  text: string
  price: number | null
  locked?: string
  icon: 'hive' | 'flower' | 'lavender' | 'board' | 'well' | 'seeds' | 'buckwheat' | 'extractor' | 'shop' | 'festival'
}

/** Семена лаванды куплены: в ядре это открытая вторая поляна. */
export const lavenderOpen = (session: BlenderProduction) => session.game.plots.some((p) => p.id === 'g1' && p.unlocked)

export const buckwheatOpen = (session: BlenderProduction) => session.game.plots.some((p) => p.id === 'g2' && p.unlocked)

/** Глава 5: festival — глава началась, goalsDone — все её цели выполнены (тогда открывается площадка). */
export interface FestivalBuild {
  festival: boolean
  goalsDone: boolean
}

/**
 * Меню стройки. До сада — улей, цветник и доска; с главы 4 (garden) — вторая клумба клевера,
 * семена и постройки лаванды, колодец; с главы 5 — гречиха, медогонка, лавка и площадка фестиваля.
 */
export function buildOptions(
  session: BlenderProduction,
  garden: boolean,
  chapter5: FestivalBuild = { festival: false, goalsDone: false },
): BuildOption[] {
  const game = session.game
  const free = (kind: BuildKind) => buildSlot(game, kind) !== null
  const clover = game.flowers.filter((f) => f.variety === 'clover').length
  const board = session.trade.board ? 'owned' : boardPending(session.trade) ? 'pending' : 'none'
  const seeds = lavenderOpen(session)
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
      title: clover && garden ? 'Вторая клумба клевера' : 'Цветник',
      text: !free('flower') || (clover && !garden) ? 'Уже разбит' : 'Клевер: нектар для пчёл',
      price: free('flower') && (!clover || garden) ? bedPriceOf(CONFIG, 'clover') : null,
    },
    {
      kind: 'board',
      icon: 'board',
      title: 'Доска объявлений',
      text: { none: 'Заказы жителей долины', pending: 'Устанавливается', owned: 'Уже построена' }[board],
      price: board === 'owned' ? null : SLICE_RULES.boardPrice,
    },
  ]
  if (!garden) return options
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
      title: 'Лавандовая грядка',
      text: free('lavenderBed') ? 'Нектар для лавандового мёда — он дороже' : 'Уже посажена',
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
        ? `Полив держится ${waterDurationOf(CONFIG, 1)} с вместо ${CONFIG.waterDuration}`
        : 'Построен — улучшается в его панели',
      price: free('well') ? wellPrice(CONFIG, 0) : null,
    },
  )
  if (!chapter5.festival) return options
  const buckwheat = buckwheatOpen(session),
    beds = game.flowers.filter((f) => f.variety === 'buckwheat').length,
    stage = session.trade.festival
  const needSeeds = buckwheat ? undefined : 'Нужны семена гречихи'
  if (!buckwheat)
    options.push({
      kind: 'buckwheatSeeds',
      icon: 'buckwheat',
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
      kind: 'extractor',
      icon: 'extractor',
      title: 'Медогонка',
      text: free('extractor')
        ? `Переработка нектара ×${String(CONFIG.extractorLevels[0]!.speed).replace('.', ',')} быстрее`
        : 'Уже построена',
      price: free('extractor') ? CONFIG.prices.extractor : null,
    },
    {
      kind: 'shop',
      icon: 'shop',
      title: 'Лавка',
      text: free('shop') ? 'Сама забирает мёд: в заказ, остальное продаёт' : 'Уже открыта',
      price: free('shop') ? CONFIG.prices.shop : null,
    },
    {
      kind: 'festival',
      icon: 'festival',
      title: 'Площадка фестиваля',
      text: stage === 'none' ? 'Сцена, столы и флажки для праздника' : 'Уже построена',
      price: stage === 'none' ? FESTIVAL.price : null,
      locked: stage === 'none' && !chapter5.goalsDone ? 'Сначала выполните цели главы' : undefined,
    },
  )
  return options
}
