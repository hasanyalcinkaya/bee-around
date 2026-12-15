/**
 * LandingPage — the first screen: the logo, one line on what to do, a place
 * search, and species cards drifting slowly around it.
 *
 * Nothing here calls an API until a place is chosen; the cards come from
 * fixed data (src/data/landingSpecies.ts).
 */
import type { CSSProperties } from 'react'
import LandingGlobe from '../components/LandingGlobe'
import CitySearch from '../components/CitySearch'
import { LANDING_SPECIES } from '../data/landingSpecies'
import { getUiText, type UiLanguage } from '../i18n/uiText'
import type { Place } from '../types/lens'
import './LandingPage.css'

const TAXON_TONES = ['orange', 'purple', 'indigo'] as const

const EYE_ICON = (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

interface Props {
  language: UiLanguage
  /** Places offered as one-click examples under the search. */
  suggestions: Place[]
  onSelect: (place: Place) => void
}

export default function LandingPage({ language, suggestions, onSelect }: Props) {
  const uiText = getUiText(language)
  const text = uiText.landing
  const compact = new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 })
  const base = import.meta.env.BASE_URL

  return (
    <section className="landing" aria-labelledby="landing-title">
      <LandingGlobe />
      <ul className="landing__cards" aria-label={text.cardsAria}>
        {LANDING_SPECIES.map((sp, i) => {
          const name = sp.commonName[language] ?? sp.commonName.en
          return (
            <li
              key={sp.slug}
              className={`landing__card landing__card--${i + 1}`}
              style={{ '--i': i } as CSSProperties}
            >
              <div className="landing__card-inner bento-card bento-card--mini">
                <div className="bento-mini__media landing__card-media">
                  <img
                    className="bento-mini__img"
                    src={`${base}landing/${sp.slug}.jpg`}
                    alt={name}
                    width={480}
                    height={360}
                    loading="eager"
                    decoding="async"
                    title={`${text.photo}: ${sp.photo.by}, iNaturalist (CC0)`}
                  />
                  <span className="bento-media__count">
                    {EYE_ICON}
                    <span className="landing__count-long">
                      {uiText.poster.observations(compact.format(sp.occurrences), sp.occurrences)}
                    </span>
                    <span className="landing__count-short" aria-hidden="true">
                      {compact.format(sp.occurrences)}
                    </span>
                  </span>
                </div>
                <div className="bento-mini__body">
                  <span className="bento-pills">
                    {sp.taxonomy.map((rank, t) => (
                      <span key={rank} className={`bento-pill bento-pill--${TAXON_TONES[t]}`}>{rank}</span>
                    ))}
                  </span>
                  <span className="bento-mini__name">{name}</span>
                  <span className="bento-mini__sci">{sp.scientificName}</span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="landing__hero">
        <h1 id="landing-title" className="landing__logo">
          <span
            className="landing__logo-art"
            aria-hidden="true"
            style={{ '--brand-lockup-url': `url("${base}brand/lockup.svg")` } as CSSProperties}
          />
          <span className="landing__sr-only">Bee Around</span>
        </h1>
        <p className="landing__title">{text.title}</p>
        <p className="landing__subtitle">{text.subtitle}</p>
        <div className="landing__search">
          <CitySearch onSelect={onSelect} language={language} text={uiText.citySearch} autoFocus />
        </div>
        <div className="landing__try">
          <span className="landing__try-label">{text.tryLabel}</span>
          {suggestions.map((place) => (
            <button
              key={place.id}
              type="button"
              className="landing__chip"
              onClick={() => onSelect(place)}
            >
              {place.label.split(',')[0]}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
