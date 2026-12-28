import type { Guest } from '../game/model/glade'
const images = import.meta.glob<string>('../assets/glade/*.webp', { eager: true, import: 'default' })
export const portrait = (kind: Guest) => images['../assets/glade/' + kind + '.webp']!
