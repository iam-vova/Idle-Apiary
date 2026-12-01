/** Visual pilot only: Blender metres, not the production game's grid or economy. */
export interface Point3 {
  x: number
  y: number
  z: number
}
export interface CameraFrame {
  width: number
  height: number
  ortho: number
  elevation: number
  center: Point3
  right?: Point3
  up?: Point3
}
export type FlightPhase = 'hive' | 'outbound' | 'collecting' | 'returning'
export const PHASE_LABELS: Record<FlightPhase, string> = {
  hive: 'В улье',
  outbound: 'Летит к цветнику',
  collecting: 'Собирает нектар',
  returning: 'Возвращается в улей',
}
export const FLIGHT_SECONDS = 12
export const CAMERA = {
  width: 1200,
  height: 900,
  ortho: 5.6,
  elevation: (35 * Math.PI) / 180,
  center: { x: 1.05, y: -0.55, z: 0.43 },
}
export const ENTRANCE: Point3 = { x: 0, y: -0.49, z: 0.41 }
export const FLOWER: Point3 = { x: 1.74, y: -0.47, z: 0.81 }
const CONTROL_A: Point3 = { x: -0.15, y: -1.35, z: 0.82 }
const CONTROL_B: Point3 = { x: 1.25, y: -1.25, z: 0.96 }
const TAU = Math.PI * 2
const modulo = (n: number, d: number) => {
  const remainder = n % d
  return remainder === 0 ? 0 : remainder < 0 ? remainder + d : remainder
}
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const ease = (t: number) => t * t * t * (10 + t * (-15 + t * 6))

/** Same orthographic basis as Rig_Camera_Scene; ortho_scale is the image width. */
export function project(p: Point3, camera: CameraFrame = CAMERA) {
  const x = p.x - camera.center.x,
    y = p.y - camera.center.y,
    z = p.z - camera.center.z
  const ppm = camera.width / camera.ortho
  if (camera.right && camera.up) {
    const dot = (v: Point3) => x * v.x + y * v.y + z * v.z
    return { x: camera.width / 2 + dot(camera.right) * ppm, y: camera.height / 2 - dot(camera.up) * ppm }
  }
  return {
    x: camera.width / 2 + (x + y) * Math.SQRT1_2 * ppm,
    y: camera.height / 2 + ((x - y) * Math.SQRT1_2 * Math.sin(camera.elevation) - z * Math.cos(camera.elevation)) * ppm,
  }
}

/** Atlas rows are rotations in world XY, not eight equal screen-space angles. */
export function directionRow(heading: number) {
  return modulo(Math.round((Math.PI / 4 - heading) / (Math.PI / 4)), 8)
}

function controls(target: Point3, lane: number, entrance: Point3, departure?: Point3) {
  return [
    departure
      ? { x: departure.x + lane * 0.15, y: departure.y - Math.abs(lane) * 0.04, z: departure.z + Math.abs(lane) * 0.06 }
      : {
          ...CONTROL_A,
          x: CONTROL_A.x + entrance.x - ENTRANCE.x + lane * 0.65,
          y: CONTROL_A.y + entrance.y - ENTRANCE.y - Math.abs(lane) * 0.12,
          z: CONTROL_A.z + entrance.z - ENTRANCE.z + Math.abs(lane) * 0.1,
        },
    {
      x: CONTROL_B.x + target.x - FLOWER.x + lane * 0.3,
      y: CONTROL_B.y + target.y - FLOWER.y,
      z: CONTROL_B.z + target.z - FLOWER.z + Math.abs(lane) * 0.08,
    },
  ] as const
}
function curve(t: number, target = FLOWER, lane = 0, entrance = ENTRANCE, departure?: Point3): Point3 {
  const u = 1 - t
  const [a, b] = controls(target, lane, entrance, departure)
  const v = (k: keyof Point3) => u ** 3 * entrance[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * target[k]
  return { x: v('x'), y: v('y'), z: v('z') }
}
function tangent(t: number, target = FLOWER, lane = 0, entrance = ENTRANCE, departure?: Point3) {
  const u = 1 - t
  const [a, b] = controls(target, lane, entrance, departure)
  const v = (k: 'x' | 'y') =>
    3 * u * u * (a[k] - entrance[k]) + 6 * u * t * (b[k] - a[k]) + 3 * t * t * (target[k] - b[k])
  return Math.atan2(v('y'), v('x'))
}

/** Personal visual lanes share an exact entrance and preserve the same timing. */
export function flightLegPose(
  progress: number,
  returning = false,
  target = FLOWER,
  lane = 0,
  entrance = ENTRANCE,
  departure?: Point3,
) {
  const t = returning ? 1 - ease(clamp(progress)) : ease(clamp(progress))
  return {
    position: curve(t, target, lane, entrance, departure),
    heading: tangent(t, target, lane, entrance, departure) + (returning ? Math.PI : 0),
  }
}

/** SUN direction copied from the source rig. Shadow stays on z=0 as altitude changes. */
export function groundShadow(p: Point3, sun?: Point3): Point3 {
  if (sun) return { x: p.x - (p.z * sun.x) / sun.z, y: p.y - (p.z * sun.y) / sun.z, z: 0 }
  return { x: p.x + (p.z * 2.2) / 4.72, y: p.y + (p.z * 4.2) / 4.72, z: 0 }
}

export function flightPose(seconds: number, entrance = ENTRANCE, target = FLOWER, departure?: Point3) {
  const time = modulo(seconds, FLIGHT_SECONDS)
  let position = { ...entrance },
    heading = tangent(0, target, 0, entrance, departure),
    opacity = 0
  let phase: FlightPhase = 'hive'
  if (time >= 0.8 && time < 4.3) {
    phase = 'outbound'
    const t = (time - 0.8) / 3.5,
      path = ease(t)
    position = curve(path, target, 0, entrance, departure)
    heading = tangent(path, target, 0, entrance, departure)
    opacity = clamp(t / 0.07)
  } else if (time >= 4.3 && time < 7.3) {
    phase = 'collecting'
    const t = (time - 4.3) / 3,
      envelope = Math.sin(Math.PI * t) ** 2
    position = {
      x: target.x + 0.045 * Math.sin(TAU * t) * envelope,
      y: target.y + 0.03 * (Math.cos(TAU * t) - 1) * envelope,
      z: target.z + 0.025 * Math.sin(4 * TAU * t) * envelope,
    }
    // Turn while hovering before the return, rather than snapping 180° at departure.
    heading = tangent(1, target, 0, entrance, departure) + Math.PI * ease(clamp((t - 0.78) / 0.22))
    opacity = 1
  } else if (time >= 7.3 && time < 10.8) {
    phase = 'returning'
    const t = (time - 7.3) / 3.5,
      path = 1 - ease(t)
    position = curve(path, target, 0, entrance, departure)
    heading = tangent(path, target, 0, entrance, departure) + Math.PI
    opacity = clamp((1 - t) / 0.07)
  }
  return { position, heading, direction: directionRow(heading), opacity, phase, time }
}

export function wingFrame(seconds: number, fps: number, offset = 0) {
  return modulo(Math.floor(seconds * fps + offset), 8)
}
