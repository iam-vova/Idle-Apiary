<script setup lang="ts">
import { useAttrs } from 'vue'

// Значок из набора game-icon: <GameIcon name="coin" />. С aria-label значок читается диктором, без него скрыт.
defineProps<{ name?: string }>()
const attrs = useAttrs()
</script>

<template>
  <span
    class="game-icon"
    :class="name && `game-icon--${name}`"
    :role="attrs['aria-label'] ? 'img' : undefined"
    :aria-hidden="attrs['aria-label'] ? undefined : 'true'"
  ></span>
</template>

<style lang="scss" src="./styles/component.scss"></style>
