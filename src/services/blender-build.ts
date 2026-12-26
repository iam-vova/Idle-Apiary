import { needText } from '../view-models/errors'
import * as commands from '../game/commands/commands'
import { CONFIG, hiveBees, waterDurationOf, wellPrice } from '../game/model/config'
import { FESTIVAL, SLICE_RULES, boardPending, festivalHoney } from '../game/slice/homestead'
import { melterPrice } from '../game/slice/melter'
import { buildSlot, type BuildKind } from '../game/world/build-sites'
import { formatNumber, t } from '../i18n'
import { BUCKWHEAT_SEEDS, LAVENDER_SEEDS, type BlenderProduction } from './blender-production'

/** Строка меню стройки. price: null — уже построено, строить нечего; locked — почему пока нельзя. */
export interface BuildOption {
  kind: BuildKind | 'seeds' | 'buckwheatSeeds' | 'melter'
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

/** Название следующей клумбы клевера по числу уже посаженных. */
const cloverTitle = (count: number) =>
  [
    t('buildings.build.flower.title'),
    t('buildings.build.flower.clover2'),
    t('buildings.build.flower.clover3'),
    t('buildings.build.flower.clover4'),
  ][count] ?? t('buildings.build.flower.clover')

/**
 * Меню стройки по главе (индекс с нуля). Главы 1–2 — улей, цветник и доска; с главы 3 — медогонка;
 * с главы 4 (сад) — лавка, вторая–четвёртая клумбы клевера, лаванда и колодец; с главы 5 — воскоплавка; с главы 6 — гречиха
 * и площадка фестиваля. festivalGoalsDone — все цели главы 6 выполнены (тогда открывается площадка).
 */
function chapterOptions(session: BlenderProduction, chapter: number, festivalGoalsDone: boolean): BuildOption[] {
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
      title: game.hives.some((h) => h.variety === 'clover')
        ? t('buildings.build.hive.titleSecond')
        : t('buildings.build.hive.title'),
      text: free('hive')
        ? t('buildings.build.hive.text', { count: hiveBees(CONFIG, { level: 1 }) })
        : t('buildings.build.hive.done'),
      price: free('hive') ? commands.hivePrice(game) : null,
    },
    {
      kind: 'flower',
      icon: 'flower',
      title: clover && chapter >= 3 ? cloverTitle(clover) : t('buildings.build.flower.title'),
      text:
        !free('flower') || (clover && chapter < 3)
          ? t('buildings.build.flower.done')
          : clover >= 2
            ? t('buildings.build.flower.nearWell')
            : t('buildings.build.flower.text'),
      price:
        free('flower') && (!clover || chapter >= 3) ? commands.buildingPrice(game, 'flower', CONFIG, 'clover') : null,
    },
    {
      kind: 'board',
      icon: 'board',
      title: t('buildings.build.board.title'),
      text: t(`buildings.build.board.${board}`),
      price: board === 'owned' ? null : SLICE_RULES.boardPrice,
    },
  ]
  if (chapter < 2) return options
  options.push({
    kind: 'extractor',
    icon: 'extractor',
    title: t('buildings.build.extractor.title'),
    text: free('extractor')
      ? t('buildings.build.extractor.text', { speed: formatNumber(CONFIG.extractorLevels[0]!.speed) })
      : t('buildings.build.extractor.done'),
    price: free('extractor') ? CONFIG.prices.extractor : null,
  })
  if (chapter < 3) return options
  options.push({
    kind: 'shop',
    icon: 'shop',
    title: t('buildings.build.shop.title'),
    text: free('shop') ? t('buildings.build.shop.text') : t('buildings.build.shop.done'),
    price: free('shop') ? CONFIG.prices.shop : null,
  })
  if (!seeds)
    options.push({
      kind: 'seeds',
      icon: 'seeds',
      title: t('buildings.build.lavenderSeeds.title'),
      text: t('buildings.build.lavenderSeeds.text'),
      price: LAVENDER_SEEDS,
    })
  options.push(
    {
      kind: 'lavenderBed',
      icon: 'lavender',
      title: lavender ? t('buildings.build.lavenderBed.titleSecond') : t('buildings.build.lavenderBed.title'),
      text: free('lavenderBed') ? t('buildings.build.lavenderBed.text') : t('buildings.build.lavenderBed.done'),
      price: free('lavenderBed') ? commands.buildingPrice(game, 'flower', CONFIG, 'lavender') : null,
      locked: seeds ? undefined : t('buildings.build.lavenderBed.locked'),
    },
    {
      kind: 'lavenderHive',
      icon: 'hive',
      title: t('buildings.build.lavenderHive.title'),
      text: free('lavenderHive') ? t('buildings.build.lavenderHive.text') : t('buildings.build.lavenderHive.done'),
      price: free('lavenderHive') ? commands.hivePrice(game) : null,
      locked: seeds ? undefined : t('buildings.build.lavenderBed.locked'),
    },
    {
      kind: 'well',
      icon: 'well',
      title: t('buildings.build.well.title'),
      text: free('well')
        ? t('buildings.build.well.text', { minutes: waterDurationOf(CONFIG, 1) / 60 })
        : t('buildings.build.well.done'),
      price: free('well') ? wellPrice(CONFIG, 0) : null,
    },
  )
  if (chapter < 4) return options
  // Глава 5 «Восковая мастерская»: соты с мёда → бруски и свечи, которые просят заказы
  options.push({
    kind: 'melter',
    icon: 'melter',
    title: t('buildings.build.melter.title'),
    text: game.melter ? t('buildings.build.melter.done') : t('buildings.build.melter.text'),
    price: game.melter ? null : melterPrice(null),
  })
  if (chapter < 5) return options
  const buckwheat = buckwheatOpen(session),
    beds = game.flowers.filter((f) => f.variety === 'buckwheat').length,
    stage = session.homestead.festival
  const needSeeds = buckwheat ? undefined : t('buildings.build.buckwheatBed.locked')
  if (!buckwheat)
    options.push({
      kind: 'buckwheatSeeds',
      icon: 'buckwheatSeeds',
      title: t('buildings.build.buckwheatSeeds.title'),
      text: t('buildings.build.buckwheatSeeds.text'),
      price: BUCKWHEAT_SEEDS,
      locked: seeds ? undefined : t('buildings.build.buckwheatSeeds.locked'),
    })
  options.push(
    {
      kind: 'buckwheatBed',
      icon: 'buckwheat',
      title: beds ? t('buildings.build.buckwheatBed.titleSecond') : t('buildings.build.buckwheatBed.title'),
      text: free('buckwheatBed') ? t('buildings.build.buckwheatBed.text') : t('buildings.build.buckwheatBed.done'),
      price: free('buckwheatBed') ? commands.buildingPrice(game, 'flower', CONFIG, 'buckwheat') : null,
      locked: needSeeds,
    },
    {
      kind: 'buckwheatHive',
      icon: 'hive',
      title: t('buildings.build.buckwheatHive.title'),
      text: free('buckwheatHive') ? t('buildings.build.buckwheatHive.text') : t('buildings.build.buckwheatHive.done'),
      price: free('buckwheatHive') ? commands.hivePrice(game) : null,
      locked: needSeeds,
    },
    {
      kind: 'festival',
      icon: 'festival',
      title: t('buildings.build.festival.title'),
      text: stage === 'none' ? t('buildings.build.festival.text') : t('buildings.build.festival.done'),
      price: stage === 'none' ? FESTIVAL.price : null,
      locked:
        stage !== 'none'
          ? undefined
          : !festivalGoalsDone
            ? t('buildings.build.festival.locked')
            : festivalHoney(session.homestead) < FESTIVAL.honey
              ? t('buildings.build.festival.lockedHoney', {
                  count: formatNumber(FESTIVAL.honey - festivalHoney(session.homestead)),
                })
              : undefined,
    },
  )
  return options
}

/**
 * Постройки главы. В начале игры покупка, после которой не хватит на улей, пчелу или цветник, — тупик: такая
 * постройка закрыта и подписана (раньше проверка стояла после ранних выходов по главам и в главах 1–5 не работала).
 */
export function buildOptions(session: BlenderProduction, chapter: number, festivalGoalsDone = false): BuildOption[] {
  const game = session.game
  const options = chapterOptions(session, chapter, festivalGoalsDone)
  for (const o of options) {
    if (o.price === null || o.locked || o.price > game.coins) continue
    const buying = o.kind === 'hive' || o.kind === 'flower' ? o.kind : undefined
    const link = commands.starterBlock(game, o.price, CONFIG, buying)
    if (link) o.locked = needText(link)
  }
  return options
}
