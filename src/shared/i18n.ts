export function translateFromCatalog(
  catalogs: Record<string, Record<string, string>>,
  defaultCatalog: Record<string, string>,
  language: string,
  key: string,
  values: Record<string, string | number> = {}
): string {
  const template = catalogs[language]?.[key] ?? defaultCatalog[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : match
  )
}
