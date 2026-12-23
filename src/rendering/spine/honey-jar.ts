import atlasText from '../../assets/spine/honey-jar/honey-jar.atlas?raw'
import jsonUrl from '../../assets/spine/honey-jar/honey-jar.json?url'
import fullPage from '../../assets/spine/honey-jar/honey-jar.webp'
import halfPage from '../../assets/spine/honey-jar/honey-jar-half.webp'
import meta from '../../assets/spine/honey-jar/meta.json'
import { parseAtlas, parseSkeleton, type Pose, type SkeletonData } from './skeleton'
import { ATLAS_SCALE } from '../device'

/** На телефонах — вдвое уменьшенная страница атласа. */
const pageUrl = ATLAS_SCALE < 1 ? halfPage : fullPage

/** Большая банка: скелет грузится вместе со сценарием, мёд — вложение слота honey по уровню (шаг 5 %). */
let loading: Promise<SkeletonData> | null = null
export const honeyJarPage = pageUrl
export const honeyJarMeta = meta
export function loadHoneyJar() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText, ATLAS_SCALE)))
  return loading
}
/**
 * Мёд до доли fill (0…1). Кадры мёда — через 5 %: между соседними рисуется верхний, опущенный до текущего уровня
 * и обрезанный по своему силуэту, поэтому мёд растёт плавно и без полупрозрачных слоёв.
 */
export function honeyPose(fill: number): Pose {
  const pos = Math.min(1, Math.max(0, fill)) * (meta.levels.length - 1),
    i = Math.min(meta.levels.length - 2, Math.floor(pos)),
    t = pos - i
  const lo = meta.levels[i]!,
    hi = meta.levels[i + 1]!,
    mix = (a: number, b: number) => a + (b - a) * t
  // пустая банка — только первый кадр: со вторым поверх снизу проступала полоска мёда
  if (fill <= 0)
    return {
      slots: { honey: lo.attachment },
      bones: {
        surface: { y: lo.honeyTop },
        impact: { x: lo.impactX, y: lo.impactY - lo.honeyTop },
        feed: { scaleY: lo.feedScaleY },
      },
    }
  // первый кадр — пустая банка: проявлять 5 % из пустоты — мёд выглядит прозрачным. Первая капля — сразу 5 %.
  if (i === 0 && fill > 0)
    return {
      slots: { honey: hi.attachment },
      bones: {
        surface: { y: hi.honeyTop },
        impact: { x: hi.impactX, y: hi.impactY - hi.honeyTop },
        feed: { scaleY: hi.feedScaleY },
      },
    }
  // верхний кадр, опущенный до текущего уровня и обрезанный по своему силуэту: поверхность — честный эллипс,
  // а не плоский срез поверх нижнего кадра (по краям торчали углы)
  const top = mix(lo.honeyTop, hi.honeyTop)
  return {
    slots: { honey: hi.attachment },
    shift: { honey: hi.honeyTop - top },
    bones: {
      surface: { y: top },
      impact: { x: mix(lo.impactX, hi.impactX), y: mix(lo.impactY - lo.honeyTop, hi.impactY - hi.honeyTop) },
      feed: { scaleY: mix(lo.feedScaleY, hi.feedScaleY) },
    },
  }
}
