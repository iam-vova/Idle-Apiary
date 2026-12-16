/** Точки пробного участка на дальнем берегу, в метрах сцены Blender. */
export const LAVENDER_VALLEY_ANCHORS = {
  hive_3: [12.95, -9.34],
  bed_lavender_5: [15.21, -5.73],
  bed_lavender_6: [16.49, -5.67],
} as const

export type LavenderValleyBuilding = keyof typeof LAVENDER_VALLEY_ANCHORS

export const LAVENDER_VALLEY_ROAD = [
  [13.57645019878171, -6.929646455628165],
  [13.86, -8.12],
] as const
