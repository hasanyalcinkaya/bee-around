/** The interface themes: a light and a dark take on one visual language. */
export const APP_THEMES = ['light', 'dark'] as const
export type AppTheme = (typeof APP_THEMES)[number]

export const DEFAULT_THEME: AppTheme = 'light'

export const isAppTheme = (value: string | null | undefined): value is AppTheme =>
  (APP_THEMES as readonly string[]).includes(value ?? '')

export const themeClassName = (theme: AppTheme) => `theme-${theme}`
