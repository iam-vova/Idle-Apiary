import image from '../../assets/blender/buildings/board-pilot.webp'
import shadow from '../../assets/blender/buildings/board-shadow-pilot.webp'
import { CAMERA, project, type CameraFrame, type Point3 } from './flight'

/** Свободный спрайт доски и его тень: кадр board-pilot (камера CAMERA), остальные меши в нём скрыты. */
export const standaloneBoard = { image, shadow, anchor: [2.1, -1.9, 0] as const }
export function boardPlacement(anchor: readonly number[], target: Point3, frame: CameraFrame, modelScale = 1.3) {
  const scale = (frame.width / frame.ortho / (CAMERA.width / CAMERA.ortho)) * modelScale
  const source = project({ x: anchor[0]!, y: anchor[1]!, z: anchor[2]! }),
    destination = project(target, frame)
  return {
    offset: { x: destination.x - source.x * scale, y: destination.y - source.y * scale },
    size: { width: CAMERA.width * scale, height: CAMERA.height * scale },
  }
}
