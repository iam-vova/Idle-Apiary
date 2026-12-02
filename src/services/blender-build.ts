import * as commands from '../game/commands/commands'
import { bedPriceOf, CONFIG, hiveBees, waterDurationOf, wellPrice } from '../game/model/config'
import { SLICE_RULES, boardPending } from '../game/slice/homestead'
import { buildSlot, type BuildKind } from '../rendering/blender/farm-layout'
import { LAVENDER_SEEDS, type BlenderProduction } from './blender-production'

/** Строка меню стройки. price: null — уже построено, строить нечего; locked — почему пока нельзя. */
export interface BuildOption {
  kind: BuildKind | 'seeds'
  title: string
  text: string
  price: number | null
  locked?: string
  icon: 'hive' | 'flower' | 'lavender' | 'board' | 'well' | 'seeds'
}

/** Семена лаванды куплены: в ядре это открытая вторая поляна. */
export const lavenderOpen = (session: BlenderProduction) => session.game.plots.some((p) => p.id === 'g1' && p.unlocked)

/**
 * Меню стройки. До сада — улей, цветник и доска; с главы 4 (garden) — вторая клумба клевера,
 * семена и постройки лаванды, колодец.
 */
export function buildOptions(session: BlenderProduction, garden: boolean): BuildOption[] {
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
  return options
}
