import { translateFromCatalog } from '../../shared/i18n'

interface LocaleFile {
  name: string
  translations: Record<string, string>
}

const localeModules = import.meta.glob<LocaleFile>('./locales/*.json', {
  eager: true,
  import: 'default'
})

const locales = Object.fromEntries(
  Object.entries(localeModules).map(([path, locale]) => [
    path.slice(path.lastIndexOf('/') + 1, -5),
    locale
  ])
) as Record<string, LocaleFile>
const translationCatalogs = Object.fromEntries(
  Object.entries(locales).map(([id, locale]) => [id, locale.translations])
)

const english = locales.en
if (!english) throw new Error('The English locale file is required')

export const AVAILABLE_LANGUAGES = Object.entries(locales)
  .map(([id, locale]) => ({ id, name: locale.name }))
  .sort((a, b) => a.id.localeCompare(b.id))

export function getLocaleTranslationKeys(language: string): string[] {
  return Object.keys(locales[language]?.translations ?? {})
}

export function translate(
  language: string,
  key: string,
  values: Record<string, string | number> = {}
): string {
  return translateFromCatalog(
    translationCatalogs,
    english.translations,
    language,
    key,
    values
  )
}
