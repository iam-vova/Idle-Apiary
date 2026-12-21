import { FESTIVAL } from '../game/slice/homestead'
import { t } from '../i18n'

/** Этапы FESTIVAL.steps по порядку — ключи их текстов в словаре; в ядре остаются исходные русские. */
const STEP_KEYS = ['tasting', 'candles', 'set'] as const
/** Название этапа подготовки праздника на языке игрока. */
export const festivalStepTitle = (i: number) => {
  const key = STEP_KEYS[i]
  return key ? t(`misc.festival.steps.${key}.title`) : (FESTIVAL.steps[i]?.title ?? '')
}
/** Описание этапа на языке игрока. */
export const festivalStepText = (i: number) => {
  const key = STEP_KEYS[i]
  return key ? t(`misc.festival.steps.${key}.text`) : (FESTIVAL.steps[i]?.text ?? '')
}
