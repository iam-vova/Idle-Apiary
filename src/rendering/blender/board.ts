import { CAMERA, project, type CameraFrame, type Point3 } from './flight'
import { availableLayerPack } from './layers'

/** Only the original garden board is movable: that export hid ALL surrounding meshes. */
export function availableStandaloneBoard() {
  const pack = availableLayerPack(), board = pack?.objects.find(o => o.kind === 'board')
  if (!pack || !board) return null
  const source = pack.manifest.objects.find(o => o.kind === 'board')!
  return { image: board.image, shadow: board.shadow, anchor: source.position ?? [2.1, -1.9, 0] }
}
export function boardPlacement(anchor: readonly number[], target: Point3, frame: CameraFrame, modelScale = 1.3) {
  const scale = (frame.width / frame.ortho) / (CAMERA.width / CAMERA.ortho) * modelScale
  const source = project({ x: anchor[0]!, y: anchor[1]!, z: anchor[2]! }), destination = project(target, frame)
  return { offset: { x: destination.x - source.x * scale, y: destination.y - source.y * scale }, size: { width: CAMERA.width * scale, height: CAMERA.height * scale } }
}
