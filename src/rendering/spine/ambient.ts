import birdAtlas from '../../assets/spine/ambient/bird.atlas?raw'
import birdJson from '../../assets/spine/ambient/bird.json?url'
import birdPage from '../../assets/spine/ambient/bird.webp'
import butterflyAtlas from '../../assets/spine/ambient/butterfly.atlas?raw'
import butterflyJson from '../../assets/spine/ambient/butterfly.json?url'
import butterflyPage from '../../assets/spine/ambient/butterfly.webp'
import smokeAtlas from '../../assets/spine/ambient/chimneysmoke.atlas?raw'
import smokeJson from '../../assets/spine/ambient/chimneysmoke.json?url'
import smokePage from '../../assets/spine/ambient/chimneysmoke.webp'
import dragonflyAtlas from '../../assets/spine/ambient/dragonfly.atlas?raw'
import dragonflyJson from '../../assets/spine/ambient/dragonfly.json?url'
import dragonflyPage from '../../assets/spine/ambient/dragonfly.webp'
import fishAtlas from '../../assets/spine/ambient/fish.atlas?raw'
import fishJson from '../../assets/spine/ambient/fish.json?url'
import fishPage from '../../assets/spine/ambient/fish.webp'
import leafAtlas from '../../assets/spine/ambient/leaf.atlas?raw'
import leafJson from '../../assets/spine/ambient/leaf.json?url'
import leafPage from '../../assets/spine/ambient/leaf.webp'
import glintsAtlas from '../../assets/spine/ambient/waterglints.atlas?raw'
import glintsJson from '../../assets/spine/ambient/waterglints.json?url'
import glintsPage from '../../assets/spine/ambient/waterglints.webp'
import splashAtlas from '../../assets/spine/ambient/waterfallsplash.atlas?raw'
import splashJson from '../../assets/spine/ambient/waterfallsplash.json?url'
import splashPage from '../../assets/spine/ambient/waterfallsplash.webp'
import cloud1 from '../../assets/ambient/cloud-1.webp'
import cloud2 from '../../assets/ambient/cloud-2.webp'
import cloud3 from '../../assets/ambient/cloud-3.webp'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'

/**
 * Окружение карты (art-src/ambient): птицы, бабочки, дым, рыбки, блики, стрекозы, брызги водопада, листья;
 * атласы уменьшены вдвое. Каждый скелет грузится, когда впервые нужен.
 */
export type AmbientRigName = 'bird' | 'butterfly' | 'smoke' | 'dragonfly' | 'fish' | 'leaf' | 'glints' | 'splash'
const RIGS: Record<AmbientRigName, { atlas: string; json: string; page: string }> = {
  bird: { atlas: birdAtlas, json: birdJson, page: birdPage },
  butterfly: { atlas: butterflyAtlas, json: butterflyJson, page: butterflyPage },
  smoke: { atlas: smokeAtlas, json: smokeJson, page: smokePage },
  dragonfly: { atlas: dragonflyAtlas, json: dragonflyJson, page: dragonflyPage },
  fish: { atlas: fishAtlas, json: fishJson, page: fishPage },
  leaf: { atlas: leafAtlas, json: leafJson, page: leafPage },
  glints: { atlas: glintsAtlas, json: glintsJson, page: glintsPage },
  splash: { atlas: splashAtlas, json: splashJson, page: splashPage },
}
export interface AmbientRig {
  data: SkeletonData
  image: HTMLImageElement
}
const rigs = new Map<AmbientRigName, AmbientRig | 'loading'>()
/** Скелет окружения; undefined — ещё грузится (onReady — когда догрузится). */
export function ambientRig(name: AmbientRigName, onReady: () => void): AmbientRig | undefined {
  const got = rigs.get(name)
  if (got === 'loading') return undefined
  if (got) return got
  rigs.set(name, 'loading')
  const src = RIGS[name],
    image = new Image()
  image.src = src.page
  void Promise.all([fetch(src.json).then((r) => r.json()), image.decode()]).then(([json]) => {
    rigs.set(name, { data: parseSkeleton(json, parseAtlas(src.atlas)), image })
    onReady()
  })
  return undefined
}
/** Тени облаков: чёрные PNG с мягкой альфой, рисуются по центру. */
export const CLOUD_SHADOWS = [cloud1, cloud2, cloud3]
