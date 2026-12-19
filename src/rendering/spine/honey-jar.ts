import atlasText from '../../assets/spine/honey-jar/honey-jar.atlas?raw'
import jsonUrl from '../../assets/spine/honey-jar/honey-jar.json?url'
import pageUrl from '../../assets/spine/honey-jar/honey-jar.png'
import meta from '../../assets/spine/honey-jar/meta.json'
import { parseAtlas, parseSkeleton, type Pose, type SkeletonData } from './skeleton'

/** Большая банка: скелет грузится вместе со сценарием, мёд — вложение слота honey по уровню (шаг 5 %). */
let loading: Promise<SkeletonData> | null = null
export const honeyJarPage = pageUrl
export const honeyJarMeta = meta
export function loadHoneyJar() {
  loading ??= fetch(jsonUrl)
    .then((r) => r.json())
    .then((json) => parseSkeleton(json, parseAtlas(atlasText)))
  return loading
}
/** Мёд до доли fill (0…1): вложение уровня, поверхность, место падения струи и её длина. */
export function honeyPose(fill: number): Pose {
  const row = meta.levels[Math.round(Math.min(1, Math.max(0, fill)) * 20)]!
  return {
    slots: { honey: row.attachment },
    bones: {
      surface: { y: row.honeyTop },
      impact: { x: row.impactX, y: row.impactY - row.honeyTop },
      feed: { scaleY: row.feedScaleY },
    },
  }
}
