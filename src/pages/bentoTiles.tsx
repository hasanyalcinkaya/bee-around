/**
 * Bento card registry + tile builder.
 *
 * Single source of truth for what cards exist on the poster, how big they
 * are, how they should be placed, and how they render their content.
 *
 * Each card is one entry in {@link CARD_DEFS}. A card may emit zero, one,
 * or many tile instances per poster (e.g. `speciesMini` emits one tile per
 * species in the gallery). Eligibility lives inside the card's `build()`:
 * return `[]` to skip the card for the current data.
 *
 * Adding a new card type: append a new entry to {@link CARD_DEFS} — nothing
 * else changes. Removing one: delete its entry.
 *
 * Future hooks (not implemented yet — the shape is ready for them):
 *   - Priority / max-instance caps per card type for tight layouts.
 */
import type { CSSProperties, ReactNode } from 'react'
import type { LensData } from '../hooks/useLensData'
import type { Anchor } from '../lib/gridPacker'
import { POSTER_GRID_AREA } from '../lib/posterGrid'
import Globe from '../components/Globe'
import type { UiLanguage, UiText } from '../i18n/uiText'
import { seededShuffle } from '../hooks/lensData/shared'
import { SPECIES_MINI_COUNT } from '../data/lensSelection'
import { IMAGE_SOURCE_LABELS } from '../api/speciesImage'
import TitlePlaceName from './bento/TitlePlaceName'
import type {
  LostSpeciesCard,
  DatasetSummary,
  ImageCredit,
  SpeciesCard,
  ThematicStripCard,
  ThreatenedSpecies,
} from '../types/lens'
import type { SignatureSpeciesCard } from '../hooks/lensData/signatureSpecies'
import { timelinePercent } from '../lib/lostSpecies'
import { QRCodeSVG } from 'qrcode.react'
import BentoTooltip from './bento/BentoTooltip'
// NOTE: ~36 MB JSON; bundled into the main chunk for now. When this card
// graduates from the prototype, switch to a slimmed runtime payload or a
// dynamic import. The shape matches `precompute_comparison_sample.ipynb`.
import comparisonRaw from '../comparison_precompute.json'

/** Corner the tile should be hard-pinned to. Resolved against the current
 *  grid size in {@link BentoPoster} so `bottom-right` follows the height. */
export type PinCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Allowed tile sizes on the bento grid. The packer assumes 1..2 cells per axis. */
export type TileSize = { w: 1 | 2; h: 1 | 2 }

export type TileRenderCtx = {
  disableTooltips?: boolean
}

/** A single rendered card on the poster. */
export type Tile = {
  id: string
  w: 1 | 2
  h: 1 | 2
  /** Soft preference — packer tries this corner first but may place elsewhere. */
  anchor?: Anchor
  /** Hard pin — packer is forced to put the tile in this corner. */
  pin?: PinCorner
  /** Exact-cell pin (overrides `pin`). Set by the poster layout for the
   *  corner cards and the phone rows. */
  pinXY?: { x: number; y: number }
  className: string
  render: (ctx?: TileRenderCtx) => ReactNode
  /** Stable slot identifier: one card per slot on a poster. Fillers have
   *  none. */
  slotId?: string
  /** Species ids (as in `SpeciesCardBase.id`) that this tile is showing.
   *  Used to prevent the same species appearing twice when backups fill
   *  gaps. */
  speciesIds?: string[]
}


const isAlicantePlace = (
  placeName: string,
  latitude?: number,
  longitude?: number,
): boolean => {
  if (placeName.toLocaleLowerCase().includes('alicante')) return true
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false
  return Math.abs(latitude - 38.3436365) < 0.35 && Math.abs(longitude - -0.4881708) < 0.35
}

/** What `buildBentoTiles` hands to each card. Lean on purpose. */
export type CardBuildCtx = {
  placeName: string
  latitude?: number
  longitude?: number
  /** ISO-2 code of the place's country; picks its comparison row. */
  countryCode?: string
  language: UiLanguage
  uiText: UiText
  /** Poster/content seed bumped by Regenerate; cards can key random picks to it. */
  contentSeed: number
  data: LensData
  /** Current shareable URL — encodes place + seed. Used by the sources QR. */
  shareUrl?: string
}

/** What a card's `build()` returns. Per-instance overrides are optional and
 *  only needed when one card type wants to vary size/placement/style per
 *  instance (e.g. alternating accents). */
export type TileInstance = {
  id: string
  render: (ctx?: TileRenderCtx) => ReactNode
  size?: TileSize
  anchor?: Anchor
  pin?: PinCorner
  className?: string  /** Stable identifier of the slot this instance fills. Survives content
   *  rotation (e.g. `mini-0` stays the same even when the species in slot
   *  0 changes). One card per slot on a poster. */
  slotId?: string
  /** Species ids (matching `SpeciesCardBase.id`) shown by this tile. */
  speciesIds?: string[]}

/** Definition of a card type. */
export type CardDef = {
  /** Stable identifier for the card type. */
  type: string
  /** Default size for instances of this card. */
  size: TileSize
  /** Default placement hint. */
  anchor?: Anchor
  pin?: PinCorner
  /** Default className. */
  className: string
  /** Produce tile instances for the current context. Return `[]` to skip. */
  build: (ctx: CardBuildCtx) => TileInstance[]
}

const THEMATIC_PRIMARY_COUNT = 2
const THEMATIC_CARD_CLASS = 'bento-card bento-card--mini bento-card--thematic'

function toThematicTileInstance(
  card: {
    id: ThematicStripCard['id']
    kicker: string
    species: CardBuildCtx['data']['thematicStripCards'][number]['species']
  },
  language: UiLanguage,
  uiText: UiText,
): TileInstance | null {
  const sp = card.species[0]
  if (!sp) return null
  const monthLabel = new Intl.DateTimeFormat(language, { month: 'long' }).format(new Date(2000, new Date().getMonth(), 1))
  const thematicLabel = (() => {
    switch (card.id) {
      case 'inSeason':
        return uiText.poster.thematic.inSeason(monthLabel)
      case 'smallWonders':
        return uiText.poster.thematic.smallWonder
      case 'nightCreatures':
        return uiText.poster.thematic.nightCreature
      default:
        return card.kicker
    }
  })()
  return {
    id: `thematic-${card.id}`,
    slotId: `thematic-${card.id}`,
    speciesIds: [sp.id],
    className:
      'bento-card bento-card--mini bento-card--thematic' +
      beeBuzzCardClass(sp),
    render: ({ disableTooltips = false } = {}) =>
      renderSpeciesMini(sp, {
        language,
        uiText,
        disableTooltips,
        status: { label: thematicLabel, tone: 'amber' },
        contextLine: thematicInfoLine(card.id, uiText),
      }),
  }
}

// ───────────────────────────────────────────────────────────────────────────
// Render helpers shared by multiple cards.
// ───────────────────────────────────────────────────────────────────────────

const MONTH = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

const fmtPct = (share: number) => {
  if (share >= 0.1) return `${Math.round(share * 100)}%`
  if (share >= 0.01) return `${(share * 100).toFixed(1)}%`
  return '<1%'
}

const sourceLabel = (source?: keyof typeof IMAGE_SOURCE_LABELS) =>
  source ? IMAGE_SOURCE_LABELS[source] : null

const creditLabel = (
  credit?: ImageCredit,
  source?: keyof typeof IMAGE_SOURCE_LABELS,
) => credit?.label ?? sourceLabel(source)

const imageCreditTitle = (
  uiText: UiText,
  credit?: ImageCredit,
  source?: keyof typeof IMAGE_SOURCE_LABELS,
) => {
  const label = creditLabel(credit, source)
  if (!label) return null
  const parts = [
    credit?.author ? uiText.poster.photoBy(credit.author) : uiText.poster.photoSource,
    credit?.license,
    label,
  ].filter(Boolean)
  return parts.join(' · ')
}

type SpeciesInfoCard = SpeciesCard | ThreatenedSpecies | SignatureSpeciesCard | LostSpeciesCard

const formatCount = (count: number | undefined, language: UiLanguage) =>
  typeof count === 'number' ? count.toLocaleString(language) : null

/** "http://creativecommons.org/licenses/by-nc/4.0/legalcode" → "CC BY-NC 4.0". */
const licenseLabel = (license: string) => {
  const cc = license.match(/creativecommons\.org\/licenses\/([a-z-]+)\/(\d\.\d)/i)
  if (cc) return `CC ${cc[1].toUpperCase()} ${cc[2]}`
  if (/publicdomain\/zero/i.test(license)) return 'CC0 1.0'
  return license
}

const datasetMetaLine = (dataset: DatasetSummary, uiText: UiText) =>
  [
    dataset.publisher ? `${uiText.poster.sourcesPublisher}: ${dataset.publisher}` : null,
    dataset.doi ? `DOI: ${dataset.doi}` : null,
    dataset.license ? `${uiText.poster.sourcesLicense}: ${licenseLabel(dataset.license)}` : null,
  ].filter(Boolean).join(' · ')

const SOURCES_PANEL_ID = 'bento-sources-panel'

/** The datasets behind the poster, opened from the sources card's link. A
 *  native popover: it opens on click only, sits above the poster, and closes
 *  on Escape or a click outside. */
const renderSourcesPanel = (data: LensData, language: UiLanguage, uiText: UiText) => {
  const datasets = data.datasetSummaries.slice(0, 5)
  return (
    <div
      id={SOURCES_PANEL_ID}
      popover="auto"
      className="bento-sources-panel"
      role="dialog"
      aria-label={uiText.poster.sources}
    >
      <div className="bento-sources-panel__head">
        <h2 className="bento-sources-panel__title">{uiText.poster.sources}</h2>
        <button
          type="button"
          className="bento-sources-panel__close"
          popoverTarget={SOURCES_PANEL_ID}
          popoverTargetAction="hide"
          aria-label={uiText.poster.sourcesClose}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <p className="bento-sources-panel__note">{uiText.poster.sourcesDataNote}</p>
      {datasets.length > 0 && (
        <section className="bento-sources-panel__section">
          <h3 className="bento-sources-panel__heading">{uiText.poster.sourcesTopDatasets}</h3>
          <ul className="bento-sources-panel__list">
            {datasets.map((dataset) => {
              const count = formatCount(dataset.occurrenceCount, language)
              const meta = datasetMetaLine(dataset, uiText)
              return (
                <li key={dataset.key}>
                  <a
                    className="bento-sources-panel__dataset"
                    href={`https://www.gbif.org/dataset/${dataset.key}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="bento-sources-panel__dataset-title">
                      {dataset.title}
                      <span className="bento-sources-panel__external" aria-hidden="true">↗</span>
                    </span>
                    {count && (
                      <span className="bento-sources-panel__dataset-count">
                        {uiText.poster.sourcesMatchingRecords(count)}
                      </span>
                    )}
                    {meta && <span className="bento-sources-panel__dataset-meta">{meta}</span>}
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      <p className="bento-sources-panel__note">{uiText.poster.sourcesReuseNote}</p>
    </div>
  )
}

const formatRatio = (ratio: number) =>
  ratio >= 10 ? `${Math.round(ratio)}×` : `${ratio.toFixed(1)}×`

const thematicInfoLine = (id: ThematicStripCard['id'], uiText: UiText) => {
  switch (id) {
    case 'inSeason':
      return uiText.poster.thematicInfo.inSeason
    case 'smallWonders':
      return uiText.poster.thematicInfo.smallWonders
    case 'nightCreatures':
      return uiText.poster.thematicInfo.nightCreatures
  }
}

const BEE_NAME_PATTERN =
  /\b(bee|bees|bumblebee|bumblebees|honeybee|honeybees|mason bee|mining bee|leafcutter bee|sweat bee)\b/i
const BEE_TAXON_PATTERN =
  /\b(anthophila|apidae|apis|bombus|andrena|halictus|megachile|osmia|nomada|colletes|eucera|lasio?glossum|xylocopa|melipona)\b/i

const isBeeSpecies = (
  sp: Pick<SpeciesCard, 'commonName' | 'scientificName' | 'canonicalName'>,
) => {
  const commonName = sp.commonName ?? ''
  const scientificName = `${sp.scientificName ?? ''} ${sp.canonicalName ?? ''}`
  return BEE_NAME_PATTERN.test(commonName) || BEE_TAXON_PATTERN.test(scientificName)
}

const beeBuzzCardClass = (
  sp: Pick<SpeciesCard, 'commonName' | 'scientificName' | 'canonicalName'>,
) => (isBeeSpecies(sp) ? ' bento-card--bee-buzz' : '')

const renderBeeChat = (
  sp: Pick<SpeciesCard, 'commonName' | 'scientificName' | 'canonicalName'>,
) => {
  if (!isBeeSpecies(sp)) return null
  return <span className="bento-bee-chat">hi cousin!</span>
}

const renderSpeciesInfoButton = (
  sp: SpeciesInfoCard,
  {
    uiText,
    className = '',
    contextLine,
    disabled = false,
  }: {
    uiText: UiText
    className?: string
    contextLine?: string
    disabled?: boolean
  },
) => {
  const photoLabel = creditLabel(sp.imageCredit, sp.imageSource)
  const photoTitle = imageCreditTitle(uiText, sp.imageCredit, sp.imageSource)
  const iucnLabel =
    'iucnLabel' in sp && sp.iucnLabel
      ? `${sp.iucnLabel}${sp.iucnCategory ? ` (${sp.iucnCategory})` : ''}`
      : null
  const signatureRatio =
    'overRepresentationRatio' in sp &&
    typeof sp.overRepresentationRatio === 'number'
      ? formatRatio(sp.overRepresentationRatio)
      : null
  const classes = ['bento-species-info', className].filter(Boolean).join(' ')
  const panel = (
    <>
      <span className="bento-species-info__name">{sp.commonName}</span>
      <span className="bento-species-info__sci">{sp.scientificName}</span>
      {sp.taxonLine && (
        <span className="bento-species-info__line">{sp.taxonLine}</span>
      )}
      {iucnLabel ? (
        <span className="bento-species-info__line">{uiText.poster.iucnTooltip(iucnLabel)}</span>
      ) : signatureRatio ? (
        <span className="bento-species-info__line">
          {uiText.poster.signatureTooltip(signatureRatio)}
        </span>
      ) : contextLine ? (
        <span className="bento-species-info__line">{contextLine}</span>
      ) : null}
      <a
        className="bento-species-info__taxon-link"
        href={`https://www.gbif.org/species/${sp.id}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => event.currentTarget.blur()}
      >
        {uiText.poster.taxonLink}
        <span className="bento-species-info__external" aria-hidden="true">↗︎</span>
      </a>
      {photoLabel && (
        <span className="bento-species-info__photo">
          {photoTitle && sp.imageCredit?.sourceUrl ? (
            <a
              href={sp.imageCredit.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.currentTarget.blur()}
            >
              {photoTitle}
              <span className="bento-species-info__external" aria-hidden="true">↗︎</span>
            </a>
          ) : photoTitle ? (
            <span>{photoTitle}</span>
          ) : sp.imageCredit?.sourceUrl ? (
            <a
              href={sp.imageCredit.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.currentTarget.blur()}
            >
              {uiText.poster.photoSourceLabel(photoLabel)}
              <span className="bento-species-info__external" aria-hidden="true">↗︎</span>
            </a>
          ) : (
            <span>{uiText.poster.photoSourceLabel(photoLabel)}</span>
          )}
        </span>
      )}
    </>
  )

  return (
    <BentoTooltip
      className={classes}
      ariaLabel={uiText.poster.speciesDetailsAria(sp.commonName)}
      panelClassName="bento-species-info__panel"
      panel={panel}
      disabled={disabled}
    />
  )
}

type SpeciesImageProps = {
  src?: string
  alt: string
  className: string
  uiText: UiText
  loading?: 'lazy' | 'eager'
}

const renderSpeciesImage = ({
  src,
  alt,
  className,
  loading = 'lazy',
  uiText,
}: SpeciesImageProps) => {
  if (src) {
    return <img src={src} alt={alt} className={className} loading={loading} />
  }
  return (
    <div
      className={`${className} bento-img-placeholder`}
      role="img"
      aria-label={uiText.poster.imageUnavailableAria(alt)}
    />
  )
}

const heroImageSrc = (src: string) => {
  if (!/static\.inaturalist\.org/i.test(src)) return src
  return src.replace(
    /\/(square|small|medium|large|original)\.(jpe?g|png|webp)(?=($|\?))/i,
    '/large.$2',
  )
}

// ───────────────────────────────────────────────────────────────────────────
// Species card body. Every species card (hero, mini, at-risk, signature,
// thematic, backups) shares one recipe: a photo with the observation count
// laid over its lower edge, then a row of tinted pills (status first, then
// kingdom · phylum · class), then the common and scientific name.
// ───────────────────────────────────────────────────────────────────────────

type PillTone = 'orange' | 'purple' | 'indigo' | 'green' | 'red' | 'amber' | 'neutral'

type SpeciesStatus = { label: string; tone: PillTone }

const TAXON_TONES: PillTone[] = ['orange', 'purple', 'indigo']

const taxonPills = (taxonLine?: string) =>
  (taxonLine ?? '')
    .split('·')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, TAXON_TONES.length)

const EYE_ICON = (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

const renderSpeciesBody = (
  sp: SpeciesInfoCard,
  {
    variant,
    language,
    uiText,
    status,
    imageSrc = sp.imageUrl,
  }: {
    variant: 'mini' | 'hero'
    language: UiLanguage
    uiText: UiText
    status?: SpeciesStatus
    imageSrc?: string
  },
) => {
  const count = sp.popularity ? sp.popularity.toLocaleString(language) : null
  const NameTag = variant === 'hero' ? 'h2' : 'span'
  return (
    <>
      <div className={`bento-${variant}__media`}>
        {renderSpeciesImage({
          src: imageSrc,
          alt: sp.commonName,
          className: `bento-${variant}__img`,
          uiText,
        })}
        {count && (
          <span className="bento-media__count">
            {EYE_ICON}
            {uiText.poster.observations(count, sp.popularity ?? 0)}
          </span>
        )}
      </div>
      <div className={`bento-${variant}__body`}>
        <span className="bento-pills">
          {status && <span className={`bento-pill bento-pill--${status.tone}`}>{status.label}</span>}
          {taxonPills(sp.taxonLine).map((name, i) => (
            <span key={name} className={`bento-pill bento-pill--${TAXON_TONES[i]}`}>{name}</span>
          ))}
        </span>
        <NameTag className={`bento-${variant}__name`}>{sp.commonName}</NameTag>
        <span className={`bento-${variant}__sci`}>{sp.scientificName}</span>
      </div>
    </>
  )
}

/** A complete 1×1 species card: photo, details tooltip and text. */
const renderSpeciesMini = (
  sp: SpeciesInfoCard,
  {
    language,
    uiText,
    disableTooltips,
    status,
    contextLine,
  }: {
    language: UiLanguage
    uiText: UiText
    disableTooltips: boolean
    status?: SpeciesStatus
    contextLine?: string
  },
) => (
  <>
    {renderSpeciesBody(sp, { variant: 'mini', language, uiText, status })}
    {renderBeeChat(sp)}
    {renderSpeciesInfoButton(sp, { uiText, contextLine, disabled: disableTooltips })}
  </>
)

/** Where "Seen it? Record it" sends people: iNaturalist's upload page, whose
 *  research-grade observations reach GBIF. */
const INATURALIST_UPLOAD_URL = 'https://www.inaturalist.org/observations/upload'

/** Labels under the timeline closer than this (in % of its width) collide;
 *  the first-record label is dropped then. */
const LOST_LABEL_GAP = 14

/**
 * "Not recorded in a long time": a black-and-white photo with the last
 * record year on it; the name; a timeline from the first record to today
 * whose dashed tail is the years without one; and a call to record it.
 */
const renderLostSpecies = (
  sp: LostSpeciesCard,
  { uiText, disableTooltips }: { uiText: UiText; disableTooltips: boolean },
) => {
  const t = { start: sp.timelineStart, end: sp.timelineEnd }
  const at = (year: number) => timelinePercent(t, year)
  const last = at(sp.lastYear)
  const maxCount = Math.max(...sp.recordYears.map((r) => r.count), 1)
  const yearLabel = (year: number) => String(year)
  const labels: { key: string; left: number; text: string }[] = [
    { key: 'start', left: 0, text: yearLabel(t.start) },
  ]
  const first = at(sp.firstYear)
  if (sp.firstYear !== sp.lastYear && first - 0 >= LOST_LABEL_GAP && last - first >= LOST_LABEL_GAP) {
    labels.push({ key: 'first', left: first, text: yearLabel(sp.firstYear) })
  }
  if (last >= LOST_LABEL_GAP && 100 - last >= LOST_LABEL_GAP) {
    labels.push({ key: 'last', left: last, text: yearLabel(sp.lastYear) })
  }
  labels.push({ key: 'end', left: 100, text: uiText.poster.lostToday })
  const gapText = uiText.poster.lostYearsSince(sp.yearsSince)
  return (
    <>
      <div className="bento-lost__media">
        {renderSpeciesImage({
          src: sp.imageUrl,
          alt: sp.commonName,
          className: 'bento-lost__img',
          uiText,
        })}
        <span className="bento-lost__year">
          <small>{uiText.poster.lostLastRecord}</small>
          {sp.lastYear}
        </span>
      </div>
      <div className="bento-lost__body">
        <span className="bento-lost__kicker">{uiText.poster.lostKicker}</span>
        <span className="bento-lost__name">{sp.commonName}</span>
        {sp.commonName !== (sp.canonicalName ?? sp.scientificName) && (
          <span className="bento-lost__sci">{sp.canonicalName ?? sp.scientificName}</span>
        )}
        <div
          className="bento-lost__timeline"
          role="img"
          aria-label={uiText.poster.lostAria(sp.commonName, sp.lastYear, sp.yearsSince)}
        >
          <span className="bento-lost__gap-label" style={{ left: `${(last + 100) / 2}%` }}>
            {gapText}
          </span>
          <span className="bento-lost__base" style={{ width: `${first}%` }} />
          <span
            className="bento-lost__line"
            style={{ left: `${first}%`, width: `${Math.max(last - first, 0)}%` }}
          />
          <span className="bento-lost__gap" style={{ left: `${last}%` }} />
          {sp.recordYears.map((r) => {
            const size = 0.3125 + 0.25 * Math.sqrt(r.count / maxCount)
            return (
              <span
                key={r.year}
                className="bento-lost__dot"
                style={{ left: `${at(r.year)}%`, width: `${size}rem`, height: `${size}rem` }}
              />
            )
          })}
          <span className="bento-lost__now" />
          {labels.map((l) => (
            <span
              key={l.key}
              className={`bento-lost__axis bento-lost__axis--${l.key}`}
              style={{ left: `${l.left}%` }}
            >
              {l.text}
            </span>
          ))}
        </div>
        <a
          className="bento-lost__cta"
          href={INATURALIST_UPLOAD_URL}
          target="_blank"
          rel="noreferrer"
        >
          {uiText.poster.lostCta} <span aria-hidden="true">→</span>
          <span className="bento-lost__cta-source">iNaturalist</span>
        </a>
      </div>
      {renderSpeciesInfoButton(sp, {
        uiText,
        className: 'bento-species-info--lost',
        contextLine: gapText,
        disabled: disableTooltips,
      })}
    </>
  )
}

// ───────────────────────────────────────────────────────────────────────────
// Comparison precompute — lookup helpers for the "how this place compares"
// card. The notebook produces one row per curated city/country; here we
// resolve the *currently selected* place to its closest matching row.
// ───────────────────────────────────────────────────────────────────────────

type ComparisonPercentiles = {
  cohort: 'city' | 'country'
  cohortSize: number
  recordsPerKm2?: number | null
  uniqueSpecies?: number | null
  threatenedShare?: number | null
}

type ComparisonSignature = {
  speciesKey: number
  localCount: number
  globalCount: number
  localShare: number
  globalShare: number
  overRepresentationRatio: number
}

type ComparisonRow = {
  id: string
  kind: 'city' | 'country'
  place: {
    label: string
    latitude?: number | null
    longitude?: number | null
    bbox?: { minLat: number; maxLat: number; minLon: number; maxLon: number } | null
  }
  percentiles?: ComparisonPercentiles | null
  signatureSpecies?: ComparisonSignature[] | null
}

const COMPARISON_ROWS = (comparisonRaw as { rows: ComparisonRow[] }).rows ?? []

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

const rowCountryCode = (row: ComparisonRow) => row.place.label.split(', ')[1]

/** Resolve the currently selected place to a precomputed comparison row.
 *  Strategy: nearest city within 75 km (cohort=city), else the place's
 *  country by ISO code, else a country whose bbox contains the point
 *  (cohort=country). Boxes alone are unreliable — France's spans its
 *  overseas territories and contains Timbuktu. Returns `null` if nothing
 *  matches — the card will then opt out. */
function findComparisonRow(
  latitude: number | undefined,
  longitude: number | undefined,
  countryCode: string | undefined,
): ComparisonRow | null {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null
  let bestCity: ComparisonRow | null = null
  let bestCityDist = 75 // km cutoff
  for (const row of COMPARISON_ROWS) {
    if (row.kind !== 'city') continue
    const p = row.place
    if (typeof p.latitude !== 'number' || typeof p.longitude !== 'number') continue
    const d = haversineKm(latitude, longitude, p.latitude, p.longitude)
    if (d <= bestCityDist) {
      bestCityDist = d
      bestCity = row
    }
  }
  if (bestCity) return bestCity
  const byCode = countryCode
    ? COMPARISON_ROWS.find((row) => row.kind === 'country' && rowCountryCode(row) === countryCode)
    : undefined
  if (byCode) return byCode
  for (const row of COMPARISON_ROWS) {
    if (row.kind !== 'country') continue
    const bb = row.place.bbox
    if (!bb) continue
    if (
      latitude >= bb.minLat &&
      latitude <= bb.maxLat &&
      longitude >= bb.minLon &&
      longitude <= bb.maxLon
    ) {
      return row
    }
  }
  return null
}

/** Country name for a country row, in the interface language. Only 282
 *  cities are precomputed, so most places show their country's figures; the
 *  card names the country rather than calling them the place's. */
function countryRowName(row: ComparisonRow, language: UiLanguage): string {
  const [name, code] = row.place.label.split(', ')
  try {
    return (code && new Intl.DisplayNames([language], { type: 'region' }).of(code)) || name
  } catch {
    return name
  }
}

// ───────────────────────────────────────────────────────────────────────────
// Card registry. Each entry is self-contained: type, size, placement, style,
// and a `build` that decides eligibility and produces tile instances.
// ───────────────────────────────────────────────────────────────────────────

export const CARD_DEFS: CardDef[] = [
  {
    type: 'title',
    size: { w: 2, h: 1 },
    className: 'bento-card bento-card--title',
    build: ({ placeName, latitude, longitude, uiText }) => {
      const hasAlicanteHeart = isAlicantePlace(placeName, latitude, longitude)

      return [
        {
          id: 'title',
          slotId: 'title',
          render: () => (
            <div className="bento-title__layout">
              {typeof latitude === 'number' && typeof longitude === 'number' && (
                <Globe className="bento-title__globe" lat={latitude} lon={longitude} />
              )}
              <div className="bento-title__text">
                <h1 className="bento-title">
                  {hasAlicanteHeart && (
                    <span className="bento-title__alicante-heart" aria-hidden="true">
                      ♥
                    </span>
                  )}
                  <TitlePlaceName placeName={placeName} />
                  <span className="bento-title__sub">{uiText.poster.portraitTitle}</span>
                </h1>
              </div>
            </div>
          ),
        },
      ]
    },
  },

  {
    type: 'sightings',
    size: { w: 1, h: 2 },
    className: 'bento-card bento-card--sightings',
    build: ({ data, latitude, longitude, countryCode, language, uiText }) => {
      // Show the headline number plus the top 3 kingdoms as compact %
      // chips so users see the *composition* of those sightings, not just
      // the raw count. Falls back gracefully if breakdown is empty.
      const total = data.kingdomBreakdown.reduce((s, k) => s + k.count, 0)
      const topKingdoms = total > 0
        ? [...data.kingdomBreakdown]
            .sort((a, b) => b.count - a.count)
            .slice(0, 3)
            .map((k) => ({ label: k.label, share: k.count / total }))
        : []

      // IUCN buckets (merged from standalone card)
      const snap = data.conservationSnapshot
      const getIucn = (s: string) =>
        snap.categoryBreakdown.find((c) => c.status === s)?.count ?? 0
      const isIucnCapped = (s: string) =>
        snap.categoryBreakdown.find((c) => c.status === s)?.isCapped ?? false
      const makeIucnBucket = (
        label: string,
        statuses: string[],
        color: string,
      ) => ({
        label,
        count: statuses.reduce((sum, status) => sum + getIucn(status), 0),
        isCapped: statuses.some(isIucnCapped),
        color,
      })
      // Counts arrive after the poster is shown: keep the pills in place
      // with a placeholder until then, and hide them if the counts failed.
      const isIucnPending = snap.countsStatus === 'pending'
      const iucnBuckets = isIucnPending || snap.totalAssessedSpecies > 0
        ? [
            makeIucnBucket(uiText.poster.doingWell, ['LC'], 'rgb(var(--color-state-success))'),
            makeIucnBucket(uiText.poster.watchList, ['NT', 'DD'], 'rgb(var(--color-state-warning))'),
            makeIucnBucket(uiText.poster.atRisk, ['VU', 'EN', 'CR'], 'rgb(var(--color-state-danger))'),
          ]
        : []

      // Percentile context for the raw count: where does this place sit
      // against its peer cohort (cities or countries) from the precomputed
      // comparison sample? The 1×2 footprint gives room for two labelled
      // bars — recording intensity and threatened share — without
      // crowding the kingdom rows. This card now subsumes the old
      // standalone "How this place compares" tile.
      //
      // NOTE: `uniqueSpecies` is available in the precomputed rows, but is
      // intentionally omitted from this compact card so the visible comparison
      // stays focused on recording intensity and conservation signal.
      const cmpRow = findComparisonRow(latitude, longitude, countryCode)
      const pcts = cmpRow?.percentiles ?? null
      const comparisonTitle = cmpRow?.kind === 'country'
        ? uiText.poster.countryComparisonTitle(countryRowName(cmpRow, language))
        : uiText.poster.comparisonTitle
      const cohortLabel = pcts?.cohort === 'city' ? uiText.poster.cities : uiText.poster.countries
      const cohortSize = pcts?.cohortSize
      const ranks = pcts
        ? [
            { key: 'records', label: uiText.poster.recordingIntensity, pct: pcts.recordsPerKm2 },
            { key: 'threat',  label: uiText.poster.threatenedShare,    pct: pcts.threatenedShare },
          ].filter((r): r is { key: string; label: string; pct: number } =>
            typeof r.pct === 'number' && Number.isFinite(r.pct),
          )
        : []

      return [
        {
          id: 'sightings',
          slotId: 'sightings',
          render: () => (
            <>
              <span className="bento-card__kicker">{uiText.poster.sightingsOnGbif}</span>
              <span className="bento-sightings__num">
                {data.totalRecords ? data.totalRecords.toLocaleString(language) : '—'}
              </span>
              {topKingdoms.length > 0 && (
                <ul className="bento-sightings__breakdown">
                  {topKingdoms.map((k) => (
                    <li key={k.label} className="bento-sightings__row">
                      <span className="bento-sightings__pct">{fmtPct(k.share)}</span>
                      <span className="bento-sightings__label">{k.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              {iucnBuckets.length > 0 && (
                <div className="bento-sightings__iucn" aria-busy={isIucnPending}>
                  <span className="bento-sightings__iucn-head">{uiText.poster.iucnRedList}</span>
                  <div className="bento-sightings__iucn-pills">
                    {iucnBuckets.map((b) => (
                      <span key={b.label} className="bento-sightings__iucn-pill">
                        <span className="bento-sightings__iucn-dot" style={{ background: b.color }} />
                        <span className="bento-sightings__iucn-count">
                          {isIucnPending
                            ? '…'
                            : `${b.count.toLocaleString(language)}${b.isCapped ? '+' : ''}`}
                        </span>
                        <span className="bento-sightings__iucn-label">{b.label}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {ranks.length > 0 && (
                <div className="bento-sightings__ranks">
                  <p className="bento-sightings__ranks-head">
                    {comparisonTitle}
                    {typeof cohortSize === 'number' && (
                      <span className="bento-sightings__ranks-sub">
                        {' '}· {uiText.poster.comparedWith(cohortSize.toLocaleString(language), cohortLabel)}
                      </span>
                    )}
                  </p>
                  <ul className="bento-sightings__rank-list">
                    {ranks.map((r) => {
                      const pctVal = Math.max(0, Math.min(1, r.pct)) * 100
                      return (
                        <li key={r.key} className="bento-sightings__rank">
                          <div className="bento-sightings__rank-head">
                            <span className="bento-sightings__rank-label">{r.label}</span>
                            <span className="bento-sightings__rank-pct">
                              {uiText.poster.percentile(Math.max(1, Math.round(pctVal)))}
                            </span>
                          </div>
                          <div
                            className="bento-sightings__bar"
                            role="meter"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(pctVal)}
                            aria-label={uiText.poster.percentileAria(
                              r.label,
                              Math.max(1, Math.round(pctVal)),
                            )}
                          >
                            <span
                              className="bento-sightings__bar-fill"
                              style={{ width: `${pctVal}%` }}
                            />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </>
          ),
        },
      ]
    },
  },

  {
    type: 'hero',
    size: { w: 2, h: 2 },
    className: 'bento-card bento-card--hero',
    build: ({ data, language, uiText }) => {
      const hero = data.topSpeciesData[0]
      if (!hero) return []
      return [
        {
          id: 'hero',
          slotId: 'hero',
          speciesIds: [hero.id],
          className: `bento-card bento-card--hero${beeBuzzCardClass(hero)}`,
          render: ({ disableTooltips = false } = {}) => (
            <>
              {renderSpeciesInfoButton(hero, {
                uiText,
                className: 'bento-species-info--hero',
                disabled: disableTooltips,
              })}
              {renderSpeciesBody(hero, {
                variant: 'hero',
                language,
                uiText,
                imageSrc: heroImageSrc(hero.imageUrl),
              })}
              {renderBeeChat(hero)}
            </>
          ),
        },
      ]
    },
  },

  // Not recorded in a long time — one species with old records in the place
  // and none for LOST_GAP_YEARS. Wide, so the timeline can tell the story;
  // when the place has none, the species minis take the two cells instead.
  {
    type: 'lostSpecies',
    size: { w: 2, h: 1 },
    className: 'bento-card bento-card--lost',
    build: ({ data, contentSeed, uiText }) => {
      const pool = data.lostSpeciesData
      if (pool.length === 0) return []
      // Pool order is best first (vertebrates, then most recorded), so the
      // first poster shows the strongest story and Regenerate walks the rest.
      const sp = pool[Math.abs(contentSeed - 1) % pool.length]
      if (!sp) return []
      return [
        {
          id: 'lost-species',
          slotId: 'lost-species',
          speciesIds: [sp.id],
          render: ({ disableTooltips = false } = {}) =>
            renderLostSpecies(sp, { uiText, disableTooltips }),
        },
      ]
    },
  },

  {
    type: 'speciesMini',
    size: { w: 1, h: 1 },
    className: 'bento-card bento-card--mini',
    build: ({ data, language, uiText }) => {
      // The lost-species card takes two of the minis' cells when it shows.
      const count = SPECIES_MINI_COUNT - (data.lostSpeciesData.length > 0 ? 2 : 0)
      return data.topSpeciesData.slice(1, 1 + count).map((sp, idx) => ({
        id: `sp-${sp.id}`,
        slotId: `mini-${idx}`,
        speciesIds: [sp.id],
        className: `bento-card bento-card--mini${beeBuzzCardClass(sp)}`,
        render: ({ disableTooltips = false } = {}) =>
        renderSpeciesMini(sp, {
          language,
          uiText,
          disableTooltips,
        }),
      }))
    },
  },

  {
    type: 'thematicStrip',
    size: { w: 1, h: 1 },
    // One species per thematic card, rendered like a `speciesMini` with the
    // theme kicker shown in the text section below the photo. Alternates the
    // accent so a row of these stays visually varied.
    className: THEMATIC_CARD_CLASS,
    build: ({ data, language, uiText }) =>
      data.thematicStripCards
        .slice(0, THEMATIC_PRIMARY_COUNT)
        .map((card) => toThematicTileInstance(card, language, uiText))
        .filter((x): x is NonNullable<typeof x> => x !== null),
  },

  {
    type: 'seasonality',
    size: { w: 2, h: 1 },
    className: 'bento-card bento-card--season-how',
    build: ({ data, language, uiText }) => {
      const ys = data.yearSummary
      const fmtCount = (n: number) =>
        n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M`
          : n >= 1_000 ? `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`
          : String(n)
      const monthLabels = Array.from({ length: 12 }, (_, i) =>
        new Intl.DateTimeFormat(language, { month: 'short' })
          .format(new Date(2000, i, 1))
          .slice(0, 1)
          .toUpperCase(),
      )

      // Compute % of observations from the last 10 years
      const recentPct = (() => {
        if (!ys || ys.yearCounts.length < 2) return null
        const cutoff = new Date().getFullYear() - 9
        const total = ys.yearCounts.reduce((s, e) => s + e.count, 0)
        if (total === 0) return null
        const recent = ys.yearCounts
          .filter((e) => e.year >= cutoff)
          .reduce((s, e) => s + e.count, 0)
        return Math.round((recent / total) * 100)
      })()

      // How-we-know sources (merged from standalone card)
      const topRecords = data.recordsBreakdown.slice(0, 2)
      const restRecords = data.recordsBreakdown.slice(2)
      const restShare = restRecords.reduce((s, r) => s + r.share, 0)

      // Stacked-bar segments for "How we know": top-2 + optional rest bucket.
      type HowSeg = {
        key: string
        label: string
        share: number
        kind: 'primary' | 'secondary' | 'rest'
      }
      const howSegments: HowSeg[] = [
        ...topRecords.map((r, i) => ({
          key: r.key,
          label: uiText.poster.evidenceLabels[r.key] ?? r.label,
          share: r.share,
          kind: (i === 0 ? 'primary' : 'secondary') as HowSeg['kind'],
        })),
        ...(restShare > 0.005
          ? [
              {
                key: '_rest',
                label: uiText.poster.otherSources(restRecords.length),
                share: restShare,
                kind: 'rest' as const,
              },
            ]
          : []),
      ]

      return [
        {
          id: 'seasonality',
          slotId: 'seasonality',
          render: () => (
            <div className="bento-season-how">
              <div className="bento-season-how__left">
                {ys && (
                  <div className="bento-season__topmeta">
                    <span className="bento-season__since">
                      {uiText.poster.recordsSince(ys.firstYear)}
                    </span>
                  </div>
                )}
                {data.seasonalityData.length > 0 ? (
                  <div className="bento-season-bars" aria-label={uiText.poster.monthlyObservations}>
                    {data.seasonalityData.map((val, i) => {
                      const ratio = data.maxSeasonality > 0 ? val / data.maxSeasonality : 0
                      const monthLabel = monthLabels[i] ?? MONTH[i]
                      return (
                        <div key={`m-${i}`} className="bento-season-bars__col">
                          <div className="bento-season-bars__track">
                            <div
                              className="bento-season-bars__bar"
                              style={{ height: `${Math.max(ratio * 100, 3)}%` }}
                              title={`${monthLabel} · ${fmtCount(val)}`}
                            />
                          </div>
                          <span className="bento-season-bars__label">{monthLabel}</span>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="bento-season__empty">{uiText.poster.monthlyDataUnavailable}</p>
                )}
                {ys && (
                  <div className="bento-season__footer">
                    <span className="bento-season__chip">
                      {uiText.poster.peakYear(ys.peakYear, fmtCount(ys.peakYearCount))}
                    </span>
                    {recentPct !== null && (
                      <span className="bento-season__chip">
                        {uiText.poster.inLastDecade(recentPct)}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {howSegments.length > 0 && (
                <div className="bento-season-how__right">
                  <span className="bento-card__kicker bento-card__kicker--evidence">
                    {uiText.poster.evidenceMix}
                  </span>
                  <div className="bento-evidence__bar" aria-hidden="true">
                    {howSegments.map((seg) => (
                      <span
                        key={seg.key}
                        className={`bento-evidence__seg bento-evidence__seg--${seg.kind}`}
                        style={{ flexGrow: Math.max(seg.share, 0.02) }}
                      />
                    ))}
                  </div>
                  <ul className="bento-evidence">
                    {howSegments.map((seg) => (
                      <li
                        key={seg.key}
                        className={`bento-evidence__row bento-evidence__row--${seg.kind}`}
                      >
                        <span className="bento-evidence__dot" aria-hidden="true" />
                        <span className="bento-evidence__pct">{fmtPct(seg.share)}</span>
                        <span className="bento-evidence__label">{seg.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ),
        },
      ]
    },
  },

  {
    type: 'atRisk',
    size: { w: 1, h: 1 },
    className: 'bento-card bento-card--mini bento-card--at-risk',
    build: ({ data, contentSeed, language, uiText }) => {
      // Shuffle the *unfiltered* pool first so the order is deterministic
      // across reloads (only depends on data + seed). We intentionally do
      // NOT filter by `imageUrl` here — image resolution is best-effort
      // and lands asynchronously via background retries. Filtering would
      // shrink the tile count when an image hasn't loaded yet, leaving
      // empty grid cells. The placeholder in `renderSpeciesImage` covers
      // the brief gap; the real image swaps in once it resolves.
      const fullPool = data.conservationSnapshot.threatenedSpecies
      if (fullPool.length === 0) return []
      const ordered = seededShuffle(
        fullPool,
        `atRisk:${fullPool[0]?.iucnCategory ?? 'x'}:${contentSeed}`,
      )
      const picks = ordered.slice(0, 2)
      if (picks.length === 0) return []
      return picks.map((sp, i) => ({
        id: `at-risk-${i}`,
        slotId: `at-risk-${i}`,
        speciesIds: [sp.id],
        className: `bento-card bento-card--mini bento-card--at-risk${beeBuzzCardClass(sp)}`,
        render: ({ disableTooltips = false } = {}) =>
        renderSpeciesMini(sp, {
          language,
          uiText,
          disableTooltips,
          status: { label: uiText.poster.atRiskRibbon(sp.iucnCategory), tone: 'red' },
        }),
      }))
    },
  },

  // Signature species — one species over-represented in this place vs the
  // global GBIF baseline. Renders as a 1×1 species card (same visual
  // language as `speciesMini` / `atRisk`) with a ratio chip. The pool is
  // built by `useLiveSignatureSpecies` and trimmed by
  // `dedupeSpeciesAcrossLenses`, so the pick here can never duplicate the
  // hero, an at-risk species, or a thematic strip species. The hook now
  // returns a class-diverse top-3 pool; this card picks one using the
  // current content seed so Regenerate rotates within that pool.
  {
    type: 'signatureSpecies',
    size: { w: 1, h: 1 },
    className: 'bento-card bento-card--mini bento-card--signature',
    build: ({ data, placeName, latitude, longitude, contentSeed, language, uiText }) => {
      // Pick deterministically from the seeded shuffle. We intentionally
      // do NOT filter on `imageUrl` here — image resolution is
      // best-effort and can vary between tab loads (network blips, source
      // rate limits). Filtering by `imageUrl` would let two tabs with the
      // same share URL pick *different* species purely because of image
      // fetch luck, breaking share-link reproducibility. If the chosen
      // species' image fails, `renderSpeciesImage` shows a placeholder;
      // the species identity stays stable across tabs.
      const fullPool = data.signatureSpeciesData
      if (fullPool.length === 0) return []
      const ordered = seededShuffle(
        fullPool,
        `signature:${placeName}:${latitude ?? ''}:${longitude ?? ''}:${contentSeed}`,
      )
      const sp = ordered[0]
      if (!sp) return []
      const r = sp.overRepresentationRatio
      const ratioLabel =
        r >= 10 ? `${Math.round(r)}×` : `${r.toFixed(1)}×`
      return [
        {
          id: 'signature-species',
          slotId: 'signature-species',
          speciesIds: [sp.id],
          className: `bento-card bento-card--mini bento-card--signature${beeBuzzCardClass(sp)}`,
          render: ({ disableTooltips = false } = {}) =>
        renderSpeciesMini(sp, {
          language,
          uiText,
          disableTooltips,
          status: { label: uiText.poster.signatureRibbon(ratioLabel), tone: 'green' },
        }),
        },
      ]
    },
  },

  {
    type: 'sources',
    size: { w: 2, h: 1 },
    className: 'bento-card bento-sources',
    build: ({ data, language, shareUrl, uiText }) => {
      const brandLockupUrl = `url("${import.meta.env.BASE_URL}brand/lockup.svg")`
      const gbifLogoSrc = `${import.meta.env.BASE_URL}gbif-logo.png`
      return [
        {
          id: 'sources',
          slotId: 'sources',
          render: () => (
            <>
              <div className="bento-sources__text">
                <div
                  className="bento-sources__brand"
                  role="img"
                  aria-label="Bee Around"
                  style={{ '--brand-lockup-url': brandLockupUrl } as CSSProperties}
                />
                <span className="bento-sources__separator" aria-hidden="true" />
                <span className="bento-card__kicker">{uiText.poster.dataFrom}</span>
                <a
                  className="bento-sources__logo-link"
                  href="https://www.gbif.org/dataset/search"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={uiText.poster.openGbifDatasets}
                  title={uiText.poster.openGbifDatasets}
                >
                  <img
                    src={gbifLogoSrc}
                    alt="GBIF"
                    className="bento-sources__logo"
                    loading="eager"
                    decoding="async"
                  />
                </a>
                <p className="bento-sources__line">Global Biodiversity Information Facility</p>
                <button
                  type="button"
                  className="bento-sources__datasets"
                  popoverTarget={SOURCES_PANEL_ID}
                >
                  {uiText.poster.sources}
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
              {shareUrl && (
                <div className="bento-sources__qr" aria-label={uiText.poster.scanQr}>
                  <QRCodeSVG
                    value={shareUrl}
                    size={160}
                    bgColor="transparent"
                    fgColor="rgb(var(--color-ink))"
                    level="L"
                    marginSize={0}
                  />
                </div>
              )}
              {renderSourcesPanel(data, language, uiText)}
            </>
          ),
        },
      ]
    },
  },
]

// ───────────────────────────────────────────────────────────────────────────
// Public API used by the poster page.
// ───────────────────────────────────────────────────────────────────────────

export interface BuildTilesArgs {
  placeName: string
  /** Latitude of the selected place (degrees). Used by the title-tile globe. */
  latitude?: number
  /** Longitude of the selected place (degrees). Used by the title-tile globe. */
  longitude?: number
  /** ISO-2 code of the place's country. */
  countryCode?: string
  language: UiLanguage
  uiText: UiText
  data: LensData
  /** Regenerate seed used for tile-level random picks (species cards, etc.). */
  contentSeed: number
  /** Current shareable URL (place + seed). Used by the sources QR. */
  shareUrl?: string
}

/** Walk the card registry and produce concrete tiles for the current data. */
export function buildBentoTiles(args: BuildTilesArgs): Tile[] {
  const ctx: CardBuildCtx = args
  const tiles: Tile[] = []
  const areaBudget = POSTER_GRID_AREA
  let usedArea = 0
  for (const def of CARD_DEFS) {
    for (const inst of def.build(ctx)) {
      const w = inst.size?.w ?? def.size.w
      const h = inst.size?.h ?? def.size.h
      const area = w * h
      // Fixed-size poster should not grow when new cards are added.
      // Skip overflow tiles in registry order.
      if (usedArea + area > areaBudget) continue
      tiles.push({
        id: inst.id,
        w,
        h,
        anchor: inst.anchor ?? def.anchor,
        pin: inst.pin ?? def.pin,
        className: inst.className ?? def.className,
        render: inst.render,
        slotId: inst.slotId,
        speciesIds: inst.speciesIds,
      })
      usedArea += area
    }
  }
  return tiles
}

/**
 * Optional 1x1 fallback thematic tiles.
 *
 * Uses the same precomputed thematic pool and rendering logic as the main
 * thematic cards, but targets the candidates after the 2 primary slots.
 * The poster layout uses them to fill 1x1 gaps.
 */
export function buildThematicBackupTiles(
  data: LensData,
  language: UiLanguage,
  uiText: UiText,
): Tile[] {
  return data.thematicStripCards
    .slice(THEMATIC_PRIMARY_COUNT)
    .map((card) => toThematicTileInstance(card, language, uiText))
    .filter((inst): inst is NonNullable<typeof inst> => inst !== null)
    .map((inst) => ({
      id: inst.id,
      w: inst.size?.w ?? 1,
      h: inst.size?.h ?? 1,
      anchor: inst.anchor,
      pin: inst.pin,
      className: inst.className ?? THEMATIC_CARD_CLASS,
      render: inst.render,
      slotId: inst.slotId,
      speciesIds: inst.speciesIds,
    }))
}

/**
 * Optional 1x1 fallback species tiles.
 *
 * Drawn from unused threatened species (after the 2 primary at-risk slots)
 * and unused signature species (after the 1 primary signature slot). The
 * poster layout appends them when build-time dropouts leave 1x1 gaps. Rendered as plain species mini cards (no
 * ribbon) so they read as "noteworthy species" without claiming a
 * specialised slot identity.
 */
export function buildSpeciesBackupTiles(
  data: LensData,
  language: UiLanguage,
  uiText: UiText,
): Tile[] {
  const tiles: Tile[] = []
  const seen = new Set<string>()

  const pushSpeciesTile = (
    sp: SpeciesInfoCard,
    slotId: string,
  ) => {
    if (seen.has(sp.id)) return
    seen.add(sp.id)
    tiles.push({
      id: slotId,
      slotId,
      speciesIds: [sp.id],
      w: 1,
      h: 1,
      className: `bento-card bento-card--mini${beeBuzzCardClass(sp)}`,
      render: ({ disableTooltips = false } = {}) =>
        renderSpeciesMini(sp, {
          language,
          uiText,
          disableTooltips,
        }),
    })
  }

  // Threatened species past the 2 atRisk primaries.
  data.conservationSnapshot.threatenedSpecies.slice(2).forEach((sp, i) => {
    pushSpeciesTile(sp, `species-backup-threatened-${i}`)
  })
  // Signature species past the 1 signature primary.
  data.signatureSpeciesData.slice(1).forEach((sp, i) => {
    pushSpeciesTile(sp, `species-backup-signature-${i}`)
  })
  // Secondary species inside each thematic strip (every strip renders only
  // its [0]). These are real, already image-resolved, dedup-cleared species
  // that would otherwise go unused. They give the gap-filler a pool deep
  // enough to always cover the 1–2 cell shortfall that appears when
  // cross-lens dedup drains the thematic/atRisk/signature slots — the
  // root cause of the stray empty tiles on species-rich places.
  data.thematicStripCards.forEach((card) => {
    card.species.slice(1).forEach((sp, i) => {
      pushSpeciesTile(sp, `species-backup-thematic-${card.id}-${i}`)
    })
  })
  return tiles
}

/** Pad with invisible 1×1 fillers. When `targetArea` is set, pad up to that
 *  exact total area (used by the fixed 6×4 poster).
 *  Otherwise, pad to the next multiple of `gridW` so a rectangle can be
 *  tiled with no leftover. */
export function padToRectangle(
  tiles: Tile[],
  gridW: number,
  targetArea?: number,
): Tile[] {
  const totalArea = tiles.reduce((s, t) => s + t.w * t.h, 0)
  let fillerCount: number
  if (typeof targetArea === 'number') {
    fillerCount = Math.max(0, targetArea - totalArea)
  } else {
    const remainder = totalArea % gridW
    if (remainder === 0) return tiles
    fillerCount = gridW - remainder
  }
  if (fillerCount === 0) return tiles
  const fillers: Tile[] = Array.from({ length: fillerCount }, (_, i) => ({
    id: `filler-${i}`,
    w: 1,
    h: 1,
    className: 'bento-card bento-card--filler',
    render: () => null,
  }))
  return [...tiles, ...fillers]
}
