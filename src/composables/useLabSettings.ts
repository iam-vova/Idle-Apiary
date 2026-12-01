import { ref } from 'vue'

/** Настройки лаборатории: тестовый рейс пчелы и видимость слоёв сцены. */
export function useLabSettings() {
  return {
    fps: ref<24 | 48>(48),
    count: ref<1 | 3>(1),
    route: ref(false),
    showHive: ref(true),
    showFlower: ref(true),
    showBoard: ref(true),
    showWater: ref(true),
  }
}
