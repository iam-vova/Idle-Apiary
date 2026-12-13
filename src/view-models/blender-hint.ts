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
  picked: 'hive' | 'flower' | 'board' | 'well' | 'festival' | 'extractor' | 'shop' | 'site' | null
  buildMenu: boolean
  building: boolean
  buildKind: string
  /** На доске есть непросмотренные заказы — над ней висит значок. */
  boardUnread: boolean
  /** Доска уже заказана или стоит: строить её больше не нужно. */
  boardOrdered: boolean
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
    default:
      return ''
  }
}

/** Короткая подсказка пасечника рядом с подсвеченным элементом. */
export const HINT_TEXT: Record<Exclude<TutorialHint, ''>, string> = {
  build: 'Нажми «Постройки» — тут улей и цветники',
  'row-hive': 'Выбери улей',
  'row-flower': 'Выбери цветник',
  'row-board': 'Выбери доску заказов',
  site: 'Нажми, чтобы построить здесь',
  bee: 'Добавь пчелу — больше пчёл, больше нектара',
  upgrade: 'Улучши улей',
  'bed-care': 'Улучши цветник — нектара станет больше',
  accept: 'Прими заказ',
  alert: 'На доске новые заказы — загляни',
  water: 'Полей цветник — нектар пойдёт быстрее',
  harvest: 'Мёд готов! Собери его',
  'map-hive': 'Нажми на улей',
  'map-flower': 'Нажми на цветник',
  'map-board': 'Нажми на доску заказов',
}

/** Цель есть, но пока недоступна (не хватает монет, мёд не готов): подсказка, чего ждать. */
export const hintWaitText = (hint: Exclude<TutorialHint, ''>) =>
  hint === 'harvest'
    ? 'Мёд ещё не готов — пчёлы несут нектар'
    : 'Пока не хватает монет — продай мёд, когда он будет готов'
