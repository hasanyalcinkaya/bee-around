/**
 * BentoPoster — full-page bento-style biodiversity poster.
 *
 * The poster is a pure function of its seed and the place's data: cards are
 * assembled and packed by lib/posterLayout. A new poster is only shown once all of its data and
 * images are ready, so Regenerate swaps the whole poster at once.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import LanguageFlag from '../components/LanguageFlag'
import { motion, AnimatePresence } from 'framer-motion'
import CitySearch from '../components/CitySearch'
import Loader from '../components/Loader'
import { selectLensData, useLensPools } from '../hooks/useLensData'
import { useSpeciesImages } from '../hooks/lensData/speciesImages'
import type { Placement } from '../lib/gridPacker'
import { printPosterToPdf } from '../lib/printPoster'
import { isPhone } from '../lib/isPhone'
import { usePosterColumns } from '../hooks/usePosterColumns'
import {
  getUiText,
  UI_LANGUAGES,
  type UiLanguage,
} from '../i18n/uiText'
import { posterUrl } from '../lib/shareToken'
import {
  assemblePosterCards,
  layoutPoster,
  type PosterCard,
} from '../lib/posterLayout'
import type { Place } from '../types/lens'
import { ALL_IMAGE_SOURCES } from '../api/speciesImage'
import { countFirstPosterTime, countPosterWithoutSpecies } from '../lib/analytics'
import {
  buildBentoTiles,
  buildSpeciesBackupTiles,
  buildThematicBackupTiles,
} from './bentoTiles'
import { POSTER_GRID_AREA, POSTER_GRID_H, POSTER_GRID_W } from '../lib/posterGrid'
import ThemeToggle from '../components/ThemeToggle'
import type { AppTheme } from '../lib/theme'
import './BentoPoster.css'

// Only the first poster of a page load is timed: it is what someone opening
// a shared link waits for, measured from the start of the page load.
let firstPosterTimed = false

/** Columns of the phone's A4 sheet: 4 × 6 cells is close to A4's shape. */
const SHEET_GRID_W = 4
/** The sheet's width in CSS px before it is scaled down; keep in step with
 * --sheet-width in BentoPoster.sheet.css. A cell is then as wide as on the
 * A3 poster, so the cards keep the poster's proportions. */
const SHEET_WIDTH_PX = 1000
const SHEET_SIDE_MARGIN_PX = 16

const readSheetScale = () =>
  Math.min(1, (window.innerWidth - SHEET_SIDE_MARGIN_PX * 2) / SHEET_WIDTH_PX)

/** How far the sheet preview is scaled down to fit the window. */
function useSheetScale(isOpen: boolean) {
  const [scale, setScale] = useState(readSheetScale)
  useEffect(() => {
    if (!isOpen) return
    const update = () => setScale(readSheetScale())
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [isOpen])
  return scale
}

/** A complete poster, ready to show. */
type PosterView = {
  placeId: string
  cols: number
  cards: PosterCard[]
  placements: Map<string, Placement>
}

interface Props {
  selectedPlace: Place
  onPlaceChange: (place: Place) => void
  theme: AppTheme
  onThemeChange: (theme: AppTheme) => void
  commonNameLanguage: UiLanguage
  onLanguageChange: (language: UiLanguage) => void
  onShowAbout?: () => void
  /** Seed from a shared URL. */
  initialSeed?: number
  /** False while the landing page is shown: the poster then leaves the URL
   *  alone. */
  isActive?: boolean
}

function BentoPoster({
  selectedPlace,
  onPlaceChange,
  theme,
  onThemeChange,
  commonNameLanguage,
  onLanguageChange,
  onShowAbout,
  initialSeed,
  isActive = true,
}: Props) {
  const [isLanguageMenuOpen, setIsLanguageMenuOpen] = useState(false)
  const uiText = getUiText(commonNameLanguage)
  // Printing always renders the canonical wide poster, whatever the screen is.
  const [forcePosterWide, setForcePosterWide] = useState(false)
  const pendingPrintRef = useRef(false)
  // Phones print an A4 portrait sheet of 4 columns, shown first as a preview
  // that stays until closed, so the print never depends on when a phone
  // browser reports the print as finished.
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const sheetScale = useSheetScale(isSheetOpen)
  const GRID_W = usePosterColumns(
    forcePosterWide ? POSTER_GRID_W : isSheetOpen ? SHEET_GRID_W : null,
  )
  const languageMenuRef = useRef<HTMLDivElement | null>(null)
  const closeLanguageMenu = () => setIsLanguageMenuOpen(false)
  const selectLanguage = (language: UiLanguage) => {
    onLanguageChange(language)
    closeLanguageMenu()
  }

  const placeName = selectedPlace?.label?.split(',')[0]?.trim() ?? uiText.citySearch.pickCity
  const latitude = selectedPlace?.latitude
  const longitude = selectedPlace?.longitude
  const countryCode = selectedPlace?.countryCode

  // Source priority is intentionally fixed in UI for a simpler experience.
  // To change fallback order later, edit `ALL_IMAGE_SOURCES` in
  // `src/api/speciesImage.ts`.
  const effectiveSources = ALL_IMAGE_SOURCES

  // ── State: the seed. Regenerate increments it; it is kept across places.
  const [seed, setSeed] = useState(() =>
    initialSeed && Number.isFinite(initialSeed) ? initialSeed : 1,
  )

  // ── Data: fetched once per place, selected per seed ───────────────────
  const pools = useLensPools(selectedPlace, commonNameLanguage)
  const posterData = useMemo(
    () => (pools.isReady ? [selectLensData(pools, seed)] : []),
    [pools, seed],
  )
  const { applyImages, isReady: imagesReady } = useSpeciesImages(posterData, effectiveSources)
  // The last complete poster, kept on screen while the next one loads.
  const [lastView, setLastView] = useState<PosterView | null>(null)
  // The first poster of a place waits for its photos, so a shared link opens
  // complete. Later posters (Regenerate, language) show at once: their
  // species are final, and photos not looked up yet fade in when they arrive.
  const hasShownPlace = lastView?.placeId === selectedPlace.id
  const isComplete = pools.isReady && posterData.length > 0 && (imagesReady || hasShownPlace)

  // The address bar and the sources QR code both come from the place and seed.
  const shareUrl = useMemo(() => {
    const url = posterUrl(selectedPlace, seed, commonNameLanguage, theme)
    url.hash = ''
    return url.toString()
  }, [selectedPlace, seed, commonNameLanguage, theme])

  useEffect(() => {
    if (!isActive) return
    const next = posterUrl(selectedPlace, seed, commonNameLanguage, theme).toString()
    if (next !== window.location.href) window.history.replaceState(null, '', next)
  }, [isActive, selectedPlace, seed, commonNameLanguage, theme])

  // ── View: assemble and pack a complete poster ─────────────────────────
  const assembled = useMemo(() => {
    if (!isComplete) return null
    const data = applyImages(posterData[0])
    const cards = assemblePosterCards(GRID_W, {
      main: buildBentoTiles({
        placeName,
        latitude,
        longitude,
        countryCode,
        data,
        contentSeed: seed,
        shareUrl,
        language: commonNameLanguage,
        uiText,
      }),
      backups: [
        ...buildThematicBackupTiles(data, commonNameLanguage, uiText),
        ...buildSpeciesBackupTiles(data, commonNameLanguage, uiText),
      ],
    })
    return {
      cards,
      seed,
      cols: GRID_W,
      key: `${seed}|${GRID_W}|${cards.map((c) => c.id).join(',')}`,
    }
  }, [isComplete, posterData, applyImages, seed, GRID_W, shareUrl, placeName, latitude, longitude, countryCode, commonNameLanguage, uiText])

  // Packing is kept while the same cards sit in the same places, so switching
  // language or a late photo never reshuffles the poster. It is
  // recomputed during render (not in an effect) so no frame shows a stale layout.
  const [layout, setLayout] = useState<{ key: string; cards: PosterCard[]; placements: Placement[] } | null>(null)
  let currentLayout = layout
  if (assembled) {
    const reusable =
      layout?.key === assembled.key &&
      assembled.cards.every((c) => {
        if (!c.pinXY) return true
        const p = layout.placements.find((pl) => pl.id === c.id)
        return p?.x === c.pinXY.x && p?.y === c.pinXY.y
      })
    if (!reusable) {
      currentLayout = { key: assembled.key, ...layoutPoster(assembled.cards, assembled.cols, assembled.seed) }
      setLayout(currentLayout)
    }
  }

  const view = useMemo<PosterView | null>(() => {
    if (!assembled || !currentLayout) return null
    // Refresh content (images, language) on the kept layout.
    const byId = new Map(assembled.cards.map((c) => [c.id, c]))
    return {
      placeId: selectedPlace.id,
      cols: assembled.cols,
      cards: currentLayout.cards.map((c) => byId.get(c.id) ?? c),
      placements: new Map(currentLayout.placements.map((p) => [p.id, p])),
    }
  }, [assembled, currentLayout, selectedPlace.id])

  if (view && view !== lastView) setLastView(view)
  const shownView = view ?? lastView
  // The loader covers the first poster of a place; Regenerate and language
  // changes keep the previous poster up until the new one is complete.
  const isLoadingSnapshot = !view && shownView?.placeId !== selectedPlace.id
  const isToolbarDisabled = isLoadingSnapshot
  // Menus never show over the loader.
  const showLanguageMenu = isLanguageMenuOpen && !isToolbarDisabled
  const shownCols = shownView?.cols ?? GRID_W
  const shownRows = POSTER_GRID_AREA / shownCols

  useEffect(() => {
    if (isLoadingSnapshot || firstPosterTimed) return
    firstPosterTimed = true
    countFirstPosterTime(performance.now() / 1000)
  }, [isLoadingSnapshot])

  const hasSpecies = view ? view.cards.some((c) => c.speciesIds?.length) : null
  useEffect(() => {
    if (hasSpecies === false) countPosterWithoutSpecies()
  }, [hasSpecies])

  useEffect(() => {
    if (!isLanguageMenuOpen) return

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!languageMenuRef.current?.contains(target)) closeLanguageMenu()
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLanguageMenu()
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isLanguageMenuOpen])

  // Phones print an A4 sheet from a preview (see lib/isPhone), which can also
  // share the poster link.
  const [onPhone] = useState(isPhone)
  const [linkCopied, setLinkCopied] = useState(false)
  useEffect(() => {
    if (!linkCopied) return
    const timer = window.setTimeout(() => setLinkCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [linkCopied])

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Bee Around - ${placeName}`, url: shareUrl })
      } catch {
        // Closing the share sheet rejects; nothing to do.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(shareUrl)
      setLinkCopied(true)
    } catch {
      // No clipboard access: the address bar still holds the link.
    }
  }

  const openSheet = () => {
    if (isToolbarDisabled) return
    setIsLanguageMenuOpen(false)
    setIsSheetOpen(true)
    window.scrollTo(0, 0)
  }

  const printSheet = () => {
    printPosterToPdf({
      gridW: SHEET_GRID_W,
      gridH: POSTER_GRID_AREA / SHEET_GRID_W,
      placeName,
      seed,
      sheet: true,
    })
  }

  const handleDownloadPdf = () => {
    if (isToolbarDisabled) return
    if (onPhone) {
      openSheet()
      return
    }
    // On a narrow viewport the poster is packed at 2 or 3 columns. Re-pack to
    // the canonical width first and print from the effect below, once that
    // layout has actually rendered.
    if (GRID_W !== POSTER_GRID_W) {
      pendingPrintRef.current = true
      setForcePosterWide(true)
      return
    }
    printPosterToPdf({
      gridW: POSTER_GRID_W,
      gridH: POSTER_GRID_H,
      placeName,
      seed,
    })
  }

  useEffect(() => {
    if (!pendingPrintRef.current) return
    if (!forcePosterWide || shownView?.cols !== POSTER_GRID_W) return
    pendingPrintRef.current = false
    const restoreNarrowLayout = () => {
      setForcePosterWide(false)
      window.removeEventListener('afterprint', restoreNarrowLayout)
    }
    window.addEventListener('afterprint', restoreNarrowLayout)
    printPosterToPdf({
      gridW: POSTER_GRID_W,
      gridH: POSTER_GRID_H,
      placeName,
      seed,
    })
  }, [forcePosterWide, shownView?.cols, placeName, seed])

  return (
    <div
      className={`bento-shell${isSheetOpen ? ' bento-shell--sheet' : ''}`}
      style={isSheetOpen ? ({ '--sheet-scale': sheetScale } as CSSProperties) : undefined}
    >
      {isSheetOpen && (
        <div className="bento-sheet-bar" role="toolbar" aria-label={uiText.toolbar.sheetTitle}>
          <button
            type="button"
            className="bento-toolbar__icon-btn"
            aria-label={uiText.toolbar.sheetClose}
            title={uiText.toolbar.sheetClose}
            onClick={() => setIsSheetOpen(false)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <span className="bento-sheet-bar__title">{uiText.toolbar.sheetTitle}</span>
          <button
            type="button"
            className="bento-toolbar__icon-btn"
            aria-label={linkCopied ? uiText.toolbar.shareCopied : uiText.toolbar.share}
            title={uiText.toolbar.shareTitle}
            onClick={handleShare}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {linkCopied ? (
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              ) : (
                <>
                  <path d="M12 15V4" />
                  <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
                  <path d="M8 11H6v9h12v-9h-2" />
                </>
              )}
            </svg>
          </button>
          <button
            type="button"
            className="bento-toolbar__btn bento-toolbar__btn--primary"
            onClick={printSheet}
            disabled={isLoadingSnapshot || shownView?.cols !== SHEET_GRID_W}
          >
            {uiText.toolbar.sheetPrint}
          </button>
        </div>
      )}
      {isSheetOpen && <p className="bento-sheet-hint">{uiText.toolbar.sheetHint}</p>}
      <div className="bento-toolbar">
        <CitySearch
          selected={selectedPlace}
          onSelect={onPlaceChange}
          language={commonNameLanguage}
          text={uiText.citySearch}
          disabled={isToolbarDisabled}
        />
        <button
          type="button"
          className="bento-toolbar__btn bento-toolbar__btn--primary"
          disabled={isToolbarDisabled}
          onClick={() => {
            if (isToolbarDisabled) return
            setSeed((s) => s + 1)
          }}
          title={uiText.toolbar.regenerateTitle}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 12a8 8 0 1 1-2.34-5.66" />
            <path d="M20 4v4.5h-4.5" />
          </svg>
          {uiText.toolbar.regenerate}
        </button>
        <button
          type="button"
          className="bento-toolbar__btn bento-toolbar__btn--pdf"
          aria-label={uiText.toolbar.pdf}
          onClick={handleDownloadPdf}
          disabled={isToolbarDisabled}
          title={uiText.toolbar.pdfTitle}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4v11" />
            <path d="m7 10.5 5 5 5-5" />
            <path d="M5 20h14" />
          </svg>
          <span className="bento-toolbar__label">{uiText.toolbar.pdf}</span>
        </button>
        {onShowAbout && (
          <button
            type="button"
            className="bento-toolbar__icon-btn"
            title={uiText.toolbar.about}
            aria-label={uiText.toolbar.about}
            disabled={isToolbarDisabled}
            onClick={onShowAbout}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 10.5v5.25" strokeLinecap="round" />
              <path d="M12 7.25h.01" strokeLinecap="round" />
            </svg>
          </button>
        )}
        <ThemeToggle
          theme={theme}
          onChange={onThemeChange}
          label={uiText.toolbar.theme}
          disabled={isToolbarDisabled}
        />
        <div className="bento-toolbar__menu" ref={languageMenuRef}>
          <button
            type="button"
            className="bento-toolbar__icon-btn"
            title={uiText.toolbar.language}
            aria-label={uiText.toolbar.languageAria}
            aria-haspopup="menu"
            aria-expanded={showLanguageMenu}
            disabled={isToolbarDisabled}
            onClick={() => setIsLanguageMenuOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M3.5 12h17" />
              <path d="M12 3.5c2.3 2.4 3.6 5.4 3.6 8.5S14.3 18.1 12 20.5" />
              <path d="M12 3.5c-2.3 2.4-3.6 5.4-3.6 8.5S9.7 18.1 12 20.5" />
            </svg>
          </button>
          {showLanguageMenu && (
            <div className="bento-toolbar__menu-popover" role="menu" aria-label={uiText.toolbar.language}>
              {UI_LANGUAGES.map((option) => {
                const isActive = option.code === commonNameLanguage
                return (
                  <button
                    key={option.code}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    className={
                      'bento-toolbar__menu-option' +
                      (isActive ? ' bento-toolbar__menu-option--active' : '')
                    }
                    disabled={isToolbarDisabled}
                    onClick={() => selectLanguage(option.code)}
                  >
                    <LanguageFlag language={option.code} />
                    {option.label}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <div
        className={`bento-grid-wrap${isLoadingSnapshot ? ' bento-grid-wrap--loading' : ''}${
          shownView ? '' : ' bento-grid-wrap--empty'
        }`}
      >
        <div
          className="bento-grid"
          style={{
            gridTemplateColumns: `repeat(${shownCols}, 1fr)`,
            gridTemplateRows: `repeat(${shownRows}, 1fr)`,
            aspectRatio: `${shownCols} / ${shownRows}`,
          }}
        >
          <AnimatePresence>
            {(shownView?.cards ?? []).map((t) => {
              const p = shownView?.placements.get(t.id)
              if (!p) return null
              // Corner cards stay put between posters instead of popping in.
              const isPinned = t.slotId === 'title' || t.slotId === 'sources'
              const tileKey = t.slotId ? `slot-${t.slotId}` : `tile-${t.id}`
              const className = [
                t.className,
                p.y === 0 ? 'bento-card--top-row' : '',
              ].filter(Boolean).join(' ')
              const style = {
                gridColumn: `${p.x + 1} / span ${p.w}`,
                gridRow: `${p.y + 1} / span ${p.h}`,
              }
              const cardBody = (
                <>
                  {t.render({ disableTooltips: isLoadingSnapshot || isSheetOpen })}
                </>
              )

              return (
                <motion.div
                  key={tileKey}
                  layout={isPinned ? false : 'position'}
                  initial={isPinned ? false : { opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={isPinned ? undefined : { opacity: 0, scale: 0.92 }}
                  transition={
                    isPinned
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 220, damping: 26 }
                  }
                  className={className}
                  style={style}
                >
                  {cardBody}
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
        {isLoadingSnapshot && (
          <div className="bento-grid-loading" role="status" aria-live="polite">
            <Loader
              size={76}
              label={uiText.toolbar.loadingSnapshot}
              steps={uiText.toolbar.loadingSnapshotSteps}
            />
          </div>
        )}
      </div>
      <p className="bento-print-footer" aria-hidden="true">
        <span>{uiText.poster.printFooter}</span>
      </p>
    </div>
  )
}

export default BentoPoster
