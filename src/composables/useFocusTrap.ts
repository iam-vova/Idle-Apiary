import { onBeforeUnmount, onMounted, type Ref } from 'vue'

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Модальное окно держит фокус клавиатуры: при открытии фокус на первом элементе окна (обычно крестик), Tab и
 * Shift+Tab ходят по кругу внутри окна, карта за ним недоступна. При закрытии фокус возвращается туда, откуда окно
 * открыли (шестерёнка).
 */
/** Открытые окна по порядку: клавиатурой управляет только верхнее. */
const stack: object[] = []

export function useFocusTrap(root: Ref<HTMLElement | null | undefined>) {
  let opener: HTMLElement | null = null
  const self = {}
  const items = () =>
    [...(root.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.offsetParent !== null)
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Tab' || !root.value || stack[stack.length - 1] !== self) return
    const list = items()
    if (!list.length) return
    const first = list[0]!,
      last = list[list.length - 1]!
    const inside = root.value.contains(document.activeElement)
    if (e.shiftKey && (!inside || document.activeElement === first)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
      e.preventDefault()
      first.focus()
    }
  }
  onMounted(() => {
    stack.push(self)
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    items()[0]?.focus({ preventScroll: true })
    document.addEventListener('keydown', onKey, true)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKey, true)
    stack.splice(stack.indexOf(self), 1)
    if (opener?.isConnected) opener.focus({ preventScroll: true })
  })
}
