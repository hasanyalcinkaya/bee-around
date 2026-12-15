/**
 * Pool for the "not recorded in a long time" card. All GBIF, at low queue
 * priority so it never holds up the rest of the poster's queries:
 *
 *   1. speciesKey facet for the years before the cutoff (animal classes only).
 *   2. The same species, filtered by key, for the years since: whatever is
 *      missing from this answer has no recent record. Split in chunks so the
 *      URL stays short.
 *   3. Names, to rank vertebrates first, and a photo check: the card is a
 *      photo card, so species without one are skipped (the lookup is cached
 *      and reused when the poster shows the photo).
 *   4. A year facet for the few species kept, for the card's timeline.
 *
 * An empty pool hides the card; the poster fills the space with species.
 */
import { useQuery } from '@tanstack/react-query'
import { fetchOccurrenceFacets, fetchSpecies } from '../../api/gbif'
import { ALL_IMAGE_SOURCES, resolveSpeciesImage } from '../../api/speciesImage'
import type { LostSpeciesCard, Place } from '../../types/lens'
import {
  LOST_CLASS_KEYS,
  findLostSpecies,
  lostCutoffYear,
  lostTimeline,
  rankLostSpecies,
} from '../../lib/lostSpecies'
import { facetCounts, placeGeoParams } from './shared'
import { speciesCardBase } from './speciesCards'

/** How deep the old-records facet goes. Lost species are rarely the most
 *  recorded ones, so this has to reach past the common species. */
const OLD_FACET_LIMIT = 200
/** Species keys per "recorded since?" request. */
const RECENT_CHUNK = 100
/** Candidates resolved for names and timelines. */
const CANDIDATES = 6
/** Pool the card picks from with the poster seed. */
const POOL_SIZE = 3

const NO_LOST_SPECIES: LostSpeciesCard[] = []

/** Wait before asking again for a photo that a busy source did not give. */
const PHOTO_RETRY_MS = 1500

/** Whether the species has a photo. Asked twice: a lookup that failed (rate
 *  limit, timeout) is not cached, so the second try asks the sources again,
 *  while a definite "no photo" comes back at once from the cache. */
const hasPhoto = async (speciesKey: number, scientificName: string) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const image = await resolveSpeciesImage({ speciesKey, scientificName, sources: ALL_IMAGE_SOURCES })
    if (image?.url) return true
    if (attempt === 0) await new Promise((r) => setTimeout(r, PHOTO_RETRY_MS))
  }
  return false
}

export type LostSpeciesResult = {
  lostSpeciesData: LostSpeciesCard[]
  isReady: boolean
}

export const useLostSpecies = (
  selectedPlace: Place | undefined,
  commonNameLanguage: string,
): LostSpeciesResult => {
  const now = new Date().getFullYear()
  const cutoff = lostCutoffYear(now)

  const candidatesQuery = useQuery({
    queryKey: ['lostSpeciesCandidates', selectedPlace?.id, cutoff],
    queryFn: async ({ signal }) => {
      if (!selectedPlace) return []
      const geo = placeGeoParams(selectedPlace)
      const old = await fetchOccurrenceFacets({
        ...geo,
        classKey: LOST_CLASS_KEYS,
        year: `1700,${cutoff - 1}`,
        facetFields: ['speciesKey'],
        facetLimit: OLD_FACET_LIMIT,
        signal,
        queuePriority: 'low',
      })
      const oldCounts = facetCounts(old, 'speciesKey')
      const keys = findLostSpecies(oldCounts, []).map((c) => c.speciesKey)
      if (keys.length === 0) return []

      const chunks: number[][] = []
      for (let i = 0; i < keys.length; i += RECENT_CHUNK) {
        chunks.push(keys.slice(i, i + RECENT_CHUNK))
      }
      const recent = await Promise.all(
        chunks.map((chunk) =>
          fetchOccurrenceFacets({
            ...geo,
            speciesKey: chunk,
            year: `${cutoff},${now}`,
            facetFields: ['speciesKey'],
            facetLimit: chunk.length,
            signal,
            queuePriority: 'low',
          }),
        ),
      )
      const recentKeys = recent.flatMap((r) =>
        facetCounts(r, 'speciesKey').map((row) => Number(row.name)),
      )
      return findLostSpecies(oldCounts, recentKeys)
    },
    enabled: Boolean(selectedPlace),
    staleTime: 1000 * 60 * 60,
    retry: 1,
  })

  const candidateKeys = candidatesQuery.data?.map((c) => c.speciesKey) ?? []

  const cardsQuery = useQuery({
    queryKey: ['lostSpeciesCards', selectedPlace?.id, commonNameLanguage, candidateKeys.slice(0, CANDIDATES * 2)],
    queryFn: async ({ signal }): Promise<LostSpeciesCard[]> => {
      if (!selectedPlace) return []
      const geo = placeGeoParams(selectedPlace)
      // Names first (cheap, cached), to rank vertebrates ahead of insects.
      const named = await Promise.all(
        (candidatesQuery.data ?? []).slice(0, CANDIDATES * 2).map(async (c) => {
          const species = await fetchSpecies({
            speciesKey: c.speciesKey,
            signal,
            language: commonNameLanguage,
          })
          return { ...c, species, className: species.class }
        }),
      )
      const ranked = rankLostSpecies(named).slice(0, CANDIDATES)
      const withPhoto = await Promise.all(
        ranked.map(async (c) => ((await hasPhoto(c.speciesKey, c.species.canonicalName ?? c.species.scientificName)) ? c : null)),
      )
      const picks = withPhoto.filter((c): c is (typeof ranked)[number] => c !== null)

      const cards = await Promise.all(
        picks.map(async (pick): Promise<LostSpeciesCard | null> => {
          const years = await fetchOccurrenceFacets({
            ...geo,
            speciesKey: pick.speciesKey,
            facetFields: ['year'],
            facetLimit: 100,
            signal,
            queuePriority: 'low',
          })
          const timeline = lostTimeline(facetCounts(years, 'year'), now)
          // The year facet can disagree with the candidate query when GBIF
          // reindexes; only keep species whose last record is before the cutoff.
          if (!timeline || timeline.lastYear >= cutoff) return null
          return {
            ...speciesCardBase(pick.speciesKey, pick.species),
            highlight: 'Not recorded in a long time',
            popularity: pick.count,
            recordYears: timeline.records,
            firstYear: timeline.firstYear,
            lastYear: timeline.lastYear,
            yearsSince: timeline.yearsSince,
            timelineStart: timeline.start,
            timelineEnd: timeline.end,
          }
        }),
      )
      return cards.filter((c): c is LostSpeciesCard => c !== null).slice(0, POOL_SIZE)
    },
    enabled: candidateKeys.length > 0,
    staleTime: 1000 * 60 * 60,
    retry: 1,
  })

  return {
    lostSpeciesData: cardsQuery.data ?? NO_LOST_SPECIES,
    isReady:
      !selectedPlace ||
      candidatesQuery.isError ||
      (candidatesQuery.isSuccess &&
        (candidateKeys.length === 0 || cardsQuery.isSuccess || cardsQuery.isError)),
  }
}
