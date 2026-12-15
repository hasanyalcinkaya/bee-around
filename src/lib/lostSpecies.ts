/**
 * "Not recorded in a long time": species that were recorded in a place in
 * the past but have no GBIF record there for the last LOST_GAP_YEARS years.
 *
 * Pure helpers, kept apart from the data hook so they can be tested. The
 * wording on the card is always "no record since …", never "gone": an
 * absence of records is not an absence of the animal.
 */

/** Years without a record before a species counts as not seen in a long time. */
export const LOST_GAP_YEARS = 30

/** Records a species needs before the gap, so one stray record never counts. */
export const LOST_MIN_OLD_RECORDS = 5

/** Animal classes only: plant lists in old datasets are full of crops
 *  (beans, barley) that read as nonsense on a "not seen since" card.
 *  GBIF backbone class keys. */
export const LOST_CLASS_KEYS = [
  212, // Aves
  359, // Mammalia
  131, // Amphibia
  11592253, // Squamata
  11418114, // Testudines
  216, // Insecta
  367, // Arachnida
  204, // Actinopterygii
  225, // Gastropoda
]

/** Vertebrates first: a bat or a lizard tells the story better than a fly. */
const CLASS_PRIORITY: Record<string, number> = {
  mammalia: 0,
  aves: 0,
  amphibia: 0,
  squamata: 0,
  testudines: 0,
  actinopterygii: 1,
}

export type FacetCount = { name: string; count: number }

/** The year a species must have no record from, for `now`. */
export const lostCutoffYear = (now: number) => now - LOST_GAP_YEARS

/**
 * Species with enough records before the cutoff and none since, most
 * recorded first. `old` is a speciesKey facet for the years before the
 * cutoff; `recentKeys` are the species among them recorded since.
 */
export const findLostSpecies = (
  old: FacetCount[],
  recentKeys: Iterable<number>,
): { speciesKey: number; count: number }[] => {
  const recent = new Set(recentKeys)
  return old
    .map((row) => ({ speciesKey: Number(row.name), count: Number(row.count) }))
    .filter(
      (row) =>
        Number.isFinite(row.speciesKey) &&
        row.count >= LOST_MIN_OLD_RECORDS &&
        !recent.has(row.speciesKey),
    )
    .sort((a, b) => b.count - a.count || a.speciesKey - b.speciesKey)
}

/** Orders resolved candidates: vertebrates first, then by record count. */
export const rankLostSpecies = <T extends { className?: string; count: number; speciesKey: number }>(
  candidates: T[],
): T[] =>
  candidates
    .slice()
    .sort((a, b) => {
      const pa = CLASS_PRIORITY[a.className?.toLowerCase() ?? ''] ?? 2
      const pb = CLASS_PRIORITY[b.className?.toLowerCase() ?? ''] ?? 2
      return pa - pb || b.count - a.count || a.speciesKey - b.speciesKey
    })

export type LostTimeline = {
  /** Left end of the axis. */
  start: number
  /** Right end of the axis: this year. */
  end: number
  /** Years with records, with their counts, oldest first. */
  records: { year: number; count: number }[]
  firstYear: number
  lastYear: number
  /** Whole years since the last record. */
  yearsSince: number
}

/** Axis for the card: from a round year before the first record to now. */
export const lostTimeline = (
  years: FacetCount[],
  now: number,
): LostTimeline | null => {
  const records = years
    .map((row) => ({ year: Number(row.name), count: Number(row.count) }))
    .filter((r) => Number.isFinite(r.year) && r.year > 0 && r.year <= now && r.count > 0)
    .sort((a, b) => a.year - b.year)
  if (records.length === 0) return null
  const firstYear = records[0].year
  const lastYear = records[records.length - 1].year
  return {
    start: Math.min(1900, Math.floor(firstYear / 50) * 50),
    end: now,
    records,
    firstYear,
    lastYear,
    yearsSince: now - lastYear,
  }
}

/** Position of `year` on the axis, 0–100. */
export const timelinePercent = (t: Pick<LostTimeline, 'start' | 'end'>, year: number) =>
  t.end === t.start ? 100 : ((year - t.start) / (t.end - t.start)) * 100
