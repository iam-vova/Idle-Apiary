/**
 * Значки видов построек: постройка на значке выглядит так же, как на карте сейчас (по сорту и уровню).
 * Снимает art-src/spine/pack_looks.py в building-icons/looks/<вид>-<ключ>.webp; ключи — game/model/look-keys.
 */
import type { LookKind } from '../game/model/look-keys'

const files = import.meta.glob('../assets/building-icons/looks/*.webp', { eager: true, import: 'default' }) as Record<
  string,
  string
>

/** Значок вида; undefined — такого вида нет (тогда показывают общий значок постройки). */
export const lookIcon = (kind: LookKind, key: string): string | undefined =>
  files[`../assets/building-icons/looks/${kind}-${key}.webp`]
