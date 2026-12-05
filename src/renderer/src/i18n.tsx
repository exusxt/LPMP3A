import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { AVAILABLE_LANGUAGES, translate } from './locale-catalog'

export { AVAILABLE_LANGUAGES, getLocaleTranslationKeys, translate } from './locale-catalog'

interface I18nContextValue {
  language: string
  languages: typeof AVAILABLE_LANGUAGES
  t: (key: string, values?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({
  language,
  children
}: {
  language: string
  children: ReactNode
}): React.JSX.Element {
  const activeLanguage = AVAILABLE_LANGUAGES.some((locale) => locale.id === language) ? language : 'en'
  useEffect(() => {
    document.documentElement.lang = activeLanguage
  }, [activeLanguage])
  const value = useMemo<I18nContextValue>(
    () => ({
      language: activeLanguage,
      languages: AVAILABLE_LANGUAGES,
      t: (key, values) => translate(activeLanguage, key, values)
    }),
    [activeLanguage]
  )
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside I18nProvider')
  return value
}
