import atlas from '../../assets/spine/glade/glade.atlas?raw'
import page from '../../assets/spine/glade/glade.webp'
import visitors from '../../assets/spine/glade/visitors.json?url'
import bloom from '../../assets/spine/glade/bloom.json?url'
import { parseAtlas, parseSkeleton, type SkeletonData } from './skeleton'
const regions = parseAtlas(atlas)
export const gladePage = page
function loader(url: string) {
  let loaded: Promise<SkeletonData> | undefined
  return () =>
    (loaded ??= fetch(url)
      .then((r) => r.json())
      .then((j) => parseSkeleton(j, regions))
      .catch((e) => {
        loaded = undefined
        throw e
      }))
}
export const loadVisitors = loader(visitors)
export const loadBloom = loader(bloom)
