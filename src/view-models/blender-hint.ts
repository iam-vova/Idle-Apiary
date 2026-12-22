import { t, type MessageKey } from '../i18n'

/** Что подсветить игроку: кнопку интерфейса, значок над постройкой или саму постройку на карте. */
export type TutorialHint =
  | ''
  | 'build'
  | 'row-hive'
  | 'row-flower'
  | 'row-board'
  | 'site'
  | 'bee'
  | 'upgrade'
  | 'bed-care'
  | 'accept'
  | 'alert'
  | 'water'
  | 'harvest'
  | 'map-hive'
  | 'map-flower'
  | 'map-board'

export interface HintContext {
  /** Задание обучения; пусто, если подсказка не нужна. */
  quest: string
  /** Что выбрано на карте. */
  picked: 'hive' | 'flower' | 'board' | 'well' | 'festival' | 'extractor' | 'shop' | 'melter' | 'site' | null
  buildMenu: boolean
  building: boolean
  buildKind: string
  /** На доске есть непросмотренные заказы — над ней висит значок. */
  boardUnread: boolean
  /** Доска уже заказана или стоит: строить её больше не нужно. */
  boardOrdered: boolean
  /** В ульях есть мёд, а лавки нет: собрать его можно только руками. */
  honeyByHand?: boolean
}

/** Задания-постройки: что строить. */
export const BUILD_QUESTS: Record<string, 'hive' | 'flower' | 'board'> = {
  'first-hive': 'hive',
  'second-home': 'hive',
  'first-bed': 'flower',
  board: 'board',
}

/** Подсказка обучения: какой элемент сейчас ведёт к цели задания. */
export function tutorialHint(ctx: HintContext): TutorialHint {
  if (!ctx.quest) return ''
  const kind = BUILD_QUESTS[ctx.quest]
  if (kind === 'board' && ctx.boardOrdered) return ''
  if (kind) {
    if (ctx.building && ctx.buildKind === kind) return 'site'
    return ctx.buildMenu || ctx.building ? `row-${kind}` : 'build'
  }
  if (ctx.building || ctx.buildMenu) return ''
  switch (ctx.quest) {
    case 'bee':
    case 'upgrade':
      return ctx.picked === 'hive' ? ctx.quest : 'map-hive'
    case 'bed-care':
      return ctx.picked === 'flower' ? 'bed-care' : 'map-flower'
    case 'accept':
      return ctx.picked === 'board' ? 'accept' : ctx.boardUnread ? 'alert' : 'map-board'
    case 'water':
    case 'harvest':
      return ctx.quest
    // заказ принят и ждёт мёда: без лавки мёд сам не придёт — показываем, где его собрать
    case 'order':
      return ctx.honeyByHand ? 'harvest' : ''
    default:
      return ''
  }
}

const HINT_KEYS: Record<Exclude<TutorialHint, ''>, MessageKey> = {
  build: 'hud.hints.build',
  'row-hive': 'hud.hints.rowHive',
  'row-flower': 'hud.hints.rowFlower',
  'row-board': 'hud.hints.rowBoard',
  site: 'hud.hints.site',
  bee: 'hud.hints.bee',
  upgrade: 'hud.hints.upgrade',
  'bed-care': 'hud.hints.bedCare',
  accept: 'hud.hints.accept',
  alert: 'hud.hints.alert',
  water: 'hud.hints.water',
  harvest: 'hud.hints.harvest',
  'map-hive': 'hud.hints.mapHive',
  'map-flower': 'hud.hints.mapFlower',
  'map-board': 'hud.hints.mapBoard',
}

/** Короткая подсказка пасечника рядом с подсвеченным элементом. */
export const hintText = (hint: Exclude<TutorialHint, ''>) => t(HINT_KEYS[hint])
