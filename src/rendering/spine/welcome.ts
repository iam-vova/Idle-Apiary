import atlasText from '../../assets/spine/welcome/welcome.atlas?raw'
import page from '../../assets/spine/welcome/welcome.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/**
 * Окно «С возвращением!» на Spine: улей (hive), часы (clock), монета (coin) и лесная пчела (forest), атлас общий.
 * Клипы welcome (2,4 с, появление), idle (4 с, цикл), happy (2 с, по нажатию).
 * Иконки — 540 единиц на холст, пчела — 546 и опущена на 34 единицы.
 */
export type WelcomeRig = 'hive' | 'clock' | 'coin' | 'forest'
const RIGS = import.meta.glob<string>('../../assets/spine/welcome/rigs/*.json', { query: '?url', import: 'default' })
export const welcomePage = page
let regions: ReturnType<typeof parseAtlas> | null = null
const loaded = new Map<WelcomeRig, Promise<SkeletonData>>()
export function loadWelcome(name: WelcomeRig): Promise<SkeletonData> {
  let p = loaded.get(name)
  if (!p) {
    p = RIGS[`../../assets/spine/welcome/rigs/${name}.json`]!()
      .then((url) => fetch(url))
      .then((r) => r.json())
      .then((json) => parseSkeleton(json, (regions ??= parseAtlas(atlasText))))
    loaded.set(name, p)
  }
  return p
}
