/** Сенсорный экран (телефон, планшет): облегчённый рендер и уменьшенные атласы. */
export const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** Масштаб страниц Spine-атласов: на телефонах грузятся вдвое меньшие. */
export const ATLAS_SCALE = COARSE ? 0.5 : 1
