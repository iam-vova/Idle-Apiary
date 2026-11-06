import { onBeforeUnmount, ref } from 'vue'

/** Короткое сообщение сверху карты: ошибка (красное) или успех (медовое), гаснет через 2,5 с. */
export function useToast(duration = 2500) {
  const toast = ref<{ text: string; error: boolean } | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  function say(text: string, error = true) {
    toast.value = { text, error }
    clearTimeout(timer)
    timer = setTimeout(() => (toast.value = null), duration)
  }

  onBeforeUnmount(() => clearTimeout(timer))
  return { toast, say }
}
