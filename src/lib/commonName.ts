/**
 * Common names from GBIF come as each source wrote them, and some sources
 * write them all in lower case ("black rat"). A name that has no capital
 * letter at all is given one, in the style the cards already use:
 *
 * - English: each word capitalised, as iNaturalist writes names ("Black Rat").
 *   Letters after a hyphen stay as they are ("Common Field-speedwell").
 * - Other languages: only the first letter ("Kara sıçan", "Rat noir").
 *
 * Names that already contain a capital letter are left alone, so deliberate
 * forms such as "Eurasian Red Squirrel" or "rat d'Europe" from a mixed-case
 * source keep their spelling.
 */
export function tidyCommonName(name: string, language?: string): string
export function tidyCommonName(name: string | undefined, language?: string): string | undefined
export function tidyCommonName(name: string | undefined, language?: string): string | undefined {
  if (!name) return name
  const trimmed = name.trim()
  // Leave anything with a capital letter, or with no letters, untouched.
  if (trimmed !== trimmed.toLocaleLowerCase() || !/\p{L}/u.test(trimmed)) return trimmed

  const locale = (language ?? '').toLowerCase().split(/[-_]/)[0] || 'en'
  const upperFirst = (word: string) =>
    word.charAt(0).toLocaleUpperCase(locale) + word.slice(1)

  if (locale === 'en') return trimmed.split(' ').map(upperFirst).join(' ')
  return upperFirst(trimmed)
}
