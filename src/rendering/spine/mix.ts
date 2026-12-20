import type { SkeletonData } from './skeleton'

/** Часть смеси: кости и слоты клипа anim в момент time; без списков — все его дорожки. */
export interface MixPart {
  anim: string
  time: number
  bones?: readonly string[]
  slots?: readonly string[]
}

/**
 * Несколько клипов скелета разом, каждый в своём времени (ручка медогонки крутится, мёд льётся, ведро наполняется):
 * собирает дорожки в клип name, сдвинутый так, что его кадр 0 — нужные моменты частей. Рисовать — drawSkeleton(…, name, 0).
 */
export function mixClips(data: SkeletonData, name: string, parts: readonly MixPart[]) {
  const boneName = (i: number) => data.bones[i]!.name
  const slotName = (i: number) => data.slots[i]!.name
  const shift = <K extends { time: number }>(keys: K[], t: number) => keys.map((k) => ({ ...k, time: k.time - t }))
  const out = {
    duration: 0,
    bones: [],
    slots: [],
    swaps: [],
    events: [],
  } as unknown as (typeof data.animations)[string]
  for (const p of parts) {
    const a = data.animations[p.anim]
    if (!a) continue
    for (const t of a.bones)
      if (!p.bones || p.bones.includes(boneName(t.bone))) out.bones.push({ ...t, keys: shift(t.keys, p.time) })
    for (const t of a.slots)
      if (!p.slots || p.slots.includes(slotName(t.slot))) out.slots.push({ ...t, keys: shift(t.keys, p.time) })
    for (const t of a.swaps)
      if (!p.slots || p.slots.includes(slotName(t.slot))) out.swaps.push({ ...t, keys: shift(t.keys, p.time) })
  }
  data.animations[name] = out
}
