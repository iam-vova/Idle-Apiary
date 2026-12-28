<script setup lang="ts">
import { useId } from 'vue'
import spread from '../../assets/herbarium/paper.webp'
import portrait from '../../assets/herbarium/portrait.webp'

// Контуры из BeeBook в координатах исходных текстур. Размер задаёт окно.
defineProps<{ single: boolean }>()
const id = useId()
</script>

<template>
  <div class="glade-paper" aria-hidden="true">
    <svg v-if="!single" viewBox="50 18 1320 995" preserveAspectRatio="none">
      <defs>
        <clipPath :id="id + '-spread'">
          <path
            d="M 79 144 Q 79 53 149 46 C 250 43 451 46 550 45 C 637 45 677 58 712 78 C 755 55 823 43 928 46 L 1239 42 Q 1264 41 1292 45 C 1323 2 1393 42 1360 91 Q 1352 104 1333 107 Q 1337 120 1337 149 L 1337 835 Q 1343 937 1269 942 L 827 943 Q 777 944 740 958 L 740 996 Q 739 1006 731 999 L 709 979 L 688 999 Q 676 1006 679 994 L 679 957 Q 640 942 562 942 L 151 945 Q 77 943 79 860Z"
          />
        </clipPath>
      </defs>
      <image :href="spread" width="1536" height="1024" :clip-path="'url(#' + id + '-spread)'" />
    </svg>
    <svg v-else viewBox="2 36 882 1392" preserveAspectRatio="none">
      <defs>
        <clipPath :id="id + '-single'">
          <path
            d="M 22 163 Q 26 68 110 69 L 799 69 C 839 28 915 84 879 130 Q 873 140 858 146 Q 864 166 864 220 L 864 1283 Q 877 1408 799 1409 L 102 1409 Q 22 1409 22 1302Z"
          />
        </clipPath>
      </defs>
      <image :href="portrait" width="1024" height="1536" :clip-path="'url(#' + id + '-single)'" />
    </svg>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
