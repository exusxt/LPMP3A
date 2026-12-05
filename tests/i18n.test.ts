import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { translateFromCatalog } from '../src/shared/i18n'

const localeDirectory = join(process.cwd(), 'src', 'renderer', 'src', 'locales')
const locales = Object.fromEntries(
  readdirSync(localeDirectory)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      const locale = JSON.parse(readFileSync(join(localeDirectory, file), 'utf8')) as {
        name: string
        translations: Record<string, string>
      }
      return [file.slice(0, -5), locale]
    })
) as Record<string, { name: string; translations: Record<string, string> }>
const catalogs = Object.fromEntries(
  Object.entries(locales).map(([id, locale]) => [id, locale.translations])
) as Record<string, Record<string, string>>
const englishTranslations = catalogs.en

describe('locales', () => {
  it('provides complete locale files with matching placeholders', () => {
    const englishKeys = Object.keys(englishTranslations).sort()
    expect(englishKeys.length).toBeGreaterThan(0)
    expect(Object.keys(catalogs)).toContain('en')
    for (const [language, translations] of Object.entries(catalogs)) {
      expect(locales[language].name.trim().length, `${language} language name`).toBeGreaterThan(0)
      expect(Object.keys(translations).sort(), language).toEqual(englishKeys)
      for (const key of englishKeys) {
        const placeholders = (value: string): string[] => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
        expect(placeholders(translations[key]), `${language}: ${key}`).toEqual(placeholders(englishTranslations[key]))
      }
    }
  })

  it('translates placeholders and falls back to English for unknown languages', () => {
    expect(translateFromCatalog(catalogs, englishTranslations, 'de', 'Prepare USB · {count}', { count: 3 }))
      .toBe('USB vorbereiten · 3')
    expect(translateFromCatalog(catalogs, englishTranslations, 'fr', 'Home')).toBe('Home')
  })
})
