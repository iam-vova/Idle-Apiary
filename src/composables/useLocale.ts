import { ref } from 'vue'
import { getLocale, LOCALE_NAMES, LOCALES, onLocaleChange, setReadTracker, t } from '../i18n'
import { chooseLocale } from '../services/locale'

const localeRef = ref(getLocale())
setReadTracker(() => localeRef.value)
onLocaleChange((locale) => {
  localeRef.value = locale
})

export function useLocale() {
  return { locale: localeRef, t, choose: chooseLocale, locales: LOCALES, names: LOCALE_NAMES }
}
