import { useSyncExternalStore } from 'react'
import { POSTER_GRID_W } from '../lib/posterGrid'

/**
 * Poster columns for the current viewport.
 *
 * The packer accepts any grid width and no tile is wider than 2 cells, so the
 * same tile set re-packs at 2 or 3 columns without becoming unplaceable. Total
 * area is fixed at POSTER_GRID_AREA, so rows are simply area / columns and stay
 * whole at 6, 4, 3 and 2.
 *
 * Narrower is not automatically better: the old mobile layout rendered 6
 * columns across a fixed 820px canvas, so each card was already ~137px wide and
 * the visitor panned sideways to read it. Three columns on a 393px phone would
 * be ~116px — smaller than before. Two columns is ~178px, which is the point of
 * the exercise.
 */
const COLUMN_BREAKPOINTS = [
  { query: '(max-width: 520px)', columns: 2 },
  { query: '(max-width: 820px)', columns: 3 },
  // Between tablet and desktop, six columns squeeze the text cards; four
  // keep every card about as wide as on a laptop.
  { query: '(max-width: 1180px)', columns: 4 },
] as const

const readColumns = (): number => {
  if (typeof window === 'undefined' || !window.matchMedia) return POSTER_GRID_W
  for (const breakpoint of COLUMN_BREAKPOINTS) {
    if (window.matchMedia(breakpoint.query).matches) return breakpoint.columns
  }
  return POSTER_GRID_W
}

const subscribe = (onChange: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const lists = COLUMN_BREAKPOINTS.map((b) => window.matchMedia(b.query))
  lists.forEach((list) => list.addEventListener('change', onChange))
  return () => {
    lists.forEach((list) => list.removeEventListener('change', onChange))
  }
}

const readServerColumns = () => POSTER_GRID_W

/** `forced` pins the column count whatever the window, used while printing:
 * 6 for the A3 poster, 4 for the phone's A4 sheet. */
export function usePosterColumns(forced: number | null): number {
  const columns = useSyncExternalStore(subscribe, readColumns, readServerColumns)
  return forced ?? columns
}
