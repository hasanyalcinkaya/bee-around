import { useEffect, useRef, useState, type CSSProperties } from 'react'
import LanguageFlag from './components/LanguageFlag'
import BentoPoster from './pages/BentoPoster'
import AboutPage from './pages/AboutPage'
import LandingPage from './pages/LandingPage'
import { places } from './data/lensFallbacks'
import {
  getUiText,
  normalizeUiLanguage,
  UI_LANGUAGES,
  type UiLanguage,
} from './i18n/uiText'
import {
  canonicalizePlace,
  readLanguageFromLocation,
  readShareFromLocation,
  readThemeFromLocation,
} from './lib/shareToken'
import type { Place } from './types/lens'
import { DEFAULT_THEME, isAppTheme, themeClassName, type AppTheme } from './lib/theme'
import ThemeToggle from './components/ThemeToggle'

type AppView = 'home' | 'poster' | 'about'

const brandAsset = (name: string) => `url("${import.meta.env.BASE_URL}brand/${name}.svg")`
const THEME_STORAGE_KEY = 'bee-around-theme'

const readThemeFromStorage = (): AppTheme => {
  if (typeof window === 'undefined') return DEFAULT_THEME
  const themeFromUrl = readThemeFromLocation()
  if (isAppTheme(themeFromUrl)) return themeFromUrl
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isAppTheme(stored) ? stored : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

/** `#about` is the About page; a URL with a poster (`?s=`) is the poster;
 *  anything else is the landing page. */
const readViewFromLocation = (): AppView => {
  if (typeof window === 'undefined') return 'home'
  if (window.location.hash === '#about') return 'about'
  return new URL(window.location.href).searchParams.has('s') ? 'poster' : 'home'
}

const initialShare = readShareFromLocation()
const initialLanguage = readLanguageFromLocation()
// Istanbul is the first suggestion on the landing page, treated like a
// searched city so the URL and state follow the same custom-place (`c.*`
// token) path as a search. The box is Nominatim's administrative boundary,
// which search also prefers.
const defaultPlace = canonicalizePlace({
  id: 'default-istanbul-bootstrap',
  label: 'İstanbul, TR',
  country: 'Türkiye',
  countryCode: 'TR',
  latitude: 41.006381,
  longitude: 28.9758715,
  radiusKm: 35,
  bbox: {
    minLat: 40.7376735,
    maxLat: 41.671,
    minLon: 27.9708481,
    maxLon: 29.9588048,
  },
})

/** One-click examples on the landing page: Istanbul, then known places. */
const SUGGESTED_PLACES: Place[] = [
  defaultPlace,
  ...['Nairobi', 'Helsinki', 'Bogotá', 'Singapore'].flatMap((name) =>
    places.filter((p) => p.label.startsWith(name)),
  ),
]

function App() {
  const [selectedPlace, setSelectedPlace] = useState<Place>(
    initialShare?.place ?? defaultPlace,
  )
  const [view, setView] = useState<AppView>(readViewFromLocation)
  // The poster mounts (and starts fetching) only once someone asks for one,
  // then stays mounted so About and back keep its state.
  const [posterStarted, setPosterStarted] = useState(() => initialShare !== null)
  if (view === 'poster' && !posterStarted) setPosterStarted(true)
  const [theme, setTheme] = useState<AppTheme>(readThemeFromStorage)
  const [commonNameLanguage, setCommonNameLanguage] = useState<UiLanguage>(() =>
    normalizeUiLanguage(initialLanguage),
  )
  const uiText = getUiText(commonNameLanguage)

  // Always canonicalize so the sharer's `place.id`/`label` match what a
  // receiver will reconstruct from the URL — this keeps seeded RNG keys
  // (and therefore species picks + card layout) identical across the link.
  const handlePlaceChange = (p: Place) => setSelectedPlace(canonicalizePlace(p))

  useEffect(() => {
    const syncView = () => setView(readViewFromLocation())
    window.addEventListener('hashchange', syncView)
    window.addEventListener('popstate', syncView)
    return () => {
      window.removeEventListener('hashchange', syncView)
      window.removeEventListener('popstate', syncView)
    }
  }, [])

  // Once the page scrolls, a frosted bar fades in behind the fixed header and
  // toolbar so cards passing under them do not clash with the buttons. Its
  // height follows the lowest of them, since the toolbar wraps to more rows
  // on narrow screens and in longer languages.
  const [isScrolled, setIsScrolled] = useState(false)
  const shellRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      setIsScrolled(window.scrollY > 4)
      const shell = shellRef.current
      if (!shell) return
      const bars = shell.querySelectorAll<HTMLElement>(
        '.app-header, .app-header-controls, .app-view:not(.app-view--hidden) .bento-toolbar',
      )
      let bottom = 0
      bars.forEach((el) => {
        const rect = el.getBoundingClientRect()
        if (rect.height > 0 && rect.top < 120) bottom = Math.max(bottom, rect.bottom)
      })
      if (bottom > 0) shell.style.setProperty('--topbar-h', `${Math.ceil(bottom + 12)}px`)
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [view])

  // Keep <html lang> in step with the interface language so screen readers
  // and browser translation pick the right language.
  useEffect(() => {
    document.documentElement.lang = commonNameLanguage
  }, [commonNameLanguage])

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Ignore storage errors; theme still applies for current session.
    }
  }, [theme])

  const showView = (nextView: AppView) => {
    if (nextView === 'about') {
      if (window.location.hash !== '#about') window.location.hash = 'about'
      else setView('about')
      return
    }

    const url = new URL(window.location.href)
    url.hash = ''
    // The landing page has no poster in its URL; the poster writes its own.
    if (nextView === 'home') url.search = ''
    window.history.pushState({}, '', url)
    setView(nextView)
  }

  const startPoster = (place: Place) => {
    handlePlaceChange(place)
    showView('poster')
  }

  return (
    <div
      ref={shellRef}
      className={`app-shell ${themeClassName(theme)} text-ink${isScrolled ? ' app-shell--scrolled' : ''}`}
    >
      <header className={`app-header${view === 'home' ? ' app-header--home' : ''}`}>
        <button
          type="button"
          className="app-brand"
          onClick={() => showView('home')}
          aria-label="Bee Around"
          style={
            {
              '--brand-lockup-url': brandAsset('lockup'),
              '--brand-mark-url': brandAsset('mark'),
            } as CSSProperties
          }
        >
          <span className="app-brand__logo" aria-hidden="true" />
          <span className="app-brand__tag">{uiText.toolbar.appTagline}</span>
        </button>
      </header>
      {view !== 'poster' && (
        <AppHeaderControls
          theme={theme}
          onThemeChange={setTheme}
          commonNameLanguage={commonNameLanguage}
          onLanguageChange={setCommonNameLanguage}
          onShowAbout={view === 'home' ? () => showView('about') : undefined}
        />
      )}

      <main className="app-main">
        {view === 'home' && (
          <LandingPage
            language={commonNameLanguage}
            suggestions={SUGGESTED_PLACES}
            onSelect={startPoster}
          />
        )}
        {posterStarted && (
          <section className={`app-view${view === 'poster' ? '' : ' app-view--hidden'}`} aria-hidden={view !== 'poster'}>
            <BentoPoster
              selectedPlace={selectedPlace}
              onPlaceChange={handlePlaceChange}
              theme={theme}
              onThemeChange={setTheme}
              commonNameLanguage={commonNameLanguage}
              onLanguageChange={setCommonNameLanguage}
              initialSeed={initialShare?.seed}
              onShowAbout={() => showView('about')}
              isActive={view !== 'home'}
            />
          </section>
        )}
        <section className={`app-view${view === 'about' ? '' : ' app-view--hidden'}`} aria-hidden={view !== 'about'}>
          <AboutPage
            language={commonNameLanguage}
            onBack={() => showView(posterStarted ? 'poster' : 'home')}
          />
        </section>
      </main>
    </div>
  )
}

function AppHeaderControls({
  theme,
  onThemeChange,
  commonNameLanguage,
  onLanguageChange,
  onShowAbout,
}: {
  theme: AppTheme
  onThemeChange: (theme: AppTheme) => void
  commonNameLanguage: UiLanguage
  onLanguageChange: (language: UiLanguage) => void
  /** Shown on the landing page; the About page itself has a Back button. */
  onShowAbout?: () => void
}) {
  const [isLanguageMenuOpen, setIsLanguageMenuOpen] = useState(false)
  const languageMenuRef = useRef<HTMLDivElement | null>(null)
  const uiText = getUiText(commonNameLanguage)

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (!languageMenuRef.current?.contains(target)) setIsLanguageMenuOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [])

  return (
    <div className="bento-toolbar app-header-controls" aria-label={uiText.toolbar.displayOptions}>
      {onShowAbout && (
        <button
          type="button"
          className="bento-toolbar__icon-btn"
          title={uiText.toolbar.about}
          aria-label={uiText.toolbar.about}
          onClick={onShowAbout}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9">
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 10.5v5.25" strokeLinecap="round" />
            <path d="M12 7.25h.01" strokeLinecap="round" />
          </svg>
        </button>
      )}
      <ThemeToggle theme={theme} onChange={onThemeChange} label={uiText.toolbar.theme} />
      <div className="bento-toolbar__menu" ref={languageMenuRef}>
        <button
          type="button"
          className="bento-toolbar__icon-btn"
          title={uiText.toolbar.language}
          aria-label={uiText.toolbar.languageAria}
          aria-haspopup="menu"
          aria-expanded={isLanguageMenuOpen}
          onClick={() => setIsLanguageMenuOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
            <circle cx="12" cy="12" r="8.5" />
            <path d="M3.5 12h17" />
            <path d="M12 3.5c2.3 2.4 3.6 5.4 3.6 8.5S14.3 18.1 12 20.5" />
            <path d="M12 3.5c-2.3 2.4-3.6 5.4-3.6 8.5S9.7 18.1 12 20.5" />
          </svg>
        </button>
        {isLanguageMenuOpen && (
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
                  onClick={() => {
                    onLanguageChange(option.code)
                    setIsLanguageMenuOpen(false)
                  }}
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
  )
}

export default App
