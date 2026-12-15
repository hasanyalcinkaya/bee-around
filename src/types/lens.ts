import type { ImageSource } from '../api/speciesImage'

export type ImageCredit = {
  source: ImageSource
  label: string
  author?: string
  license?: string
  licenseUrl?: string
  sourceUrl?: string
}

export type PlaceBBox = {
  minLat: number
  maxLat: number
  minLon: number
  maxLon: number
}

export type Place = {
  id: string
  label: string
  country: string
  /** ISO-2 country code (uppercase), when available. */
  countryCode?: string
  latitude: number
  longitude: number
  /** Fallback radius (km) used when no bbox is available. */
  radiusKm: number
  /** Real bounding box of the city/admin area (from Nominatim). */
  bbox?: PlaceBBox
}

export type SpeciesCard = {
  id: string
  commonName: string
  scientificName: string
  /** Binomial without authorship — used for image lookups (e.g. iNaturalist). */
  canonicalName?: string
  imageUrl: string
  /** Pre-cropped 1:1 thumbnail for square strip tiles; falls back to imageUrl. */
  squareImageUrl?: string
  /** Source that provided the currently shown image. */
  imageSource?: ImageSource
  /** Attribution metadata for the currently shown image, when the source exposes it. */
  imageCredit?: ImageCredit
  highlight: string
  taxonLine?: string
  popularity?: number
}

/** A species recorded in the place long ago, with no record in recent years. */
export type LostSpeciesCard = SpeciesCard & {
  /** Years with records in the place, oldest first. */
  recordYears: { year: number; count: number }[]
  firstYear: number
  lastYear: number
  /** Whole years since the last record. */
  yearsSince: number
  /** Left end of the card's timeline. */
  timelineStart: number
  /** Right end of the card's timeline: the current year. */
  timelineEnd: number
}

export type ThematicStripCard = {
  id: 'inSeason' | 'smallWonders' | 'nightCreatures'
  kicker: string
  species: SpeciesCard[]
}

export type BreakdownItem = {
  label: string
  count: number
}

export type IucnBucket = {
  status: string
  label: string
  count: number
  isCapped?: boolean
}

export type ThreatenedSpecies = SpeciesCard & {
  iucnCategory: 'CR' | 'EN' | 'VU'
  iucnLabel: string
}

export type ConservationSnapshot = {
  /** Red-list species counts load after the poster is shown. */
  countsStatus: 'pending' | 'ready' | 'error'
  totalAssessedSpecies: number
  threatenedCount: number
  threatenedPercent: number
  categoryBreakdown: IucnBucket[]
  threatenedSpecies: ThreatenedSpecies[]
}

export type DatasetSummary = {
  key: string
  title: string
  /** Number of matching occurrence records in the current place snapshot. */
  occurrenceCount?: number
  doi?: string
  publisher?: string
  license?: string
}
