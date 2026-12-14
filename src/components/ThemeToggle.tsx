import type { AppTheme } from '../lib/theme'

type Props = {
  theme: AppTheme
  onChange: (theme: AppTheme) => void
  label: string
  disabled?: boolean
}

/** One button that flips between the light and dark theme. */
function ThemeToggle({ theme, onChange, label, disabled = false }: Props) {
  const isDark = theme === 'dark'
  return (
    <button
      type="button"
      className="bento-toolbar__icon-btn"
      title={label}
      aria-label={label}
      aria-pressed={isDark}
      disabled={disabled}
      onClick={() => onChange(isDark ? 'light' : 'dark')}
    >
      {isDark ? (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      )}
    </button>
  )
}

export default ThemeToggle
