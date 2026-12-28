<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import { GUESTS, STARS, type Guest } from '../../game/model/glade'
import { portrait } from '../../services/glade-art'
import lock from '../../assets/herbarium/lock.webp'
import star from '../../assets/game-icons/star.webp'

defineProps<{ owned: Guest[]; won?: Guest }>()
const { t } = useLocale()
const groups = ([3, 4, 5] as const).map((tier) => ({ tier, ids: GUESTS.filter((id) => STARS[id] === tier) }))
</script>

<template>
  <section class="glade-album flower-glade__album">
    <h2>{{ t('glade.mine') }}</h2>
    <p>{{ owned.length }} / {{ GUESTS.length }}</p>
    <div class="glade-album__shelf" v-for="row in groups" :key="row.tier">
      <b>
        {{ row.tier }}
        <img :src="star" alt="★" />
      </b>
      <span
        v-for="id in row.ids"
        :key="id"
        class="flower-glade__stamp"
        :class="{ 'flower-glade__stamp--won': won === id, 'flower-glade__stamp--locked': !owned.includes(id) }"
      >
        <img class="flower-glade__thumb" :src="portrait(id)" :alt="owned.includes(id) ? t(`glade.${id}`) : ''" />
        <img class="flower-glade__check" v-if="!owned.includes(id)" :src="lock" alt="" />
      </span>
    </div>
    <slot />
  </section>
</template>

<style lang="scss" src="./styles/component.scss"></style>
