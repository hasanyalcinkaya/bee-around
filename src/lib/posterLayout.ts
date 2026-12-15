/**
 * Builds the poster for one seed: which cards are shown and where. Pure, so
 * a share URL (place + seed) always reproduces the same poster.
 *
 * 1. The title card is pinned top-left and the sources card bottom-right.
 * 2. The seed's cards fill the remaining area in registry order, skipping
 *    slots and species that are already shown. On a phone the wide cards
 *    take set rows (see PHONE_ROWS).
 * 3. Backup cards fill any gap, then invisible fillers, so the poster always
 *    has exactly POSTER_GRID_AREA cells.
 * 4. Packing never fails: if the cards cannot fit around the pinned ones,
 *    the largest is swapped for fillers until they do.
 */
import { pack, packWithRetries, type BoxSpec, type Placement } from './gridPacker'
import { POSTER_GRID_AREA, posterRows } from './posterGrid'
import type { Tile } from '../pages/bentoTiles'

/** Cards with a fixed corner on every poster, at every width. */
const CORNER_SLOTS: Record<string, 'top-left' | 'bottom-right'> = {
  title: 'top-left',
  sources: 'bottom-right',
}

/** At 2 columns every 2-wide card spans the screen, and random packing tends
 *  to bunch them at the bottom, leaving a long run of same-size photos. These
 *  rows spread them out instead: title, hero, the numbers, then seasonality
 *  midway, with sources last. */
const PHONE_ROWS: Record<string, { x: number; y: number }> = {
  hero: { x: 0, y: 1 },
  sightings: { x: 0, y: 3 },
  seasonality: { x: 0, y: 7 },
}

/** The cards one seed's poster offers: the main set, then gap-filling backups
 *  in priority order. */
export type SeedTiles = { main: Tile[]; backups: Tile[] }

export type PosterCard = Tile

export type PosterLayout = {
  cards: PosterCard[]
  placements: Placement[]
}

const area = (t: { w: number; h: number }) => t.w * t.h

const filler = (i: number): PosterCard => ({
  id: `filler-${i}`,
  w: 1,
  h: 1,
  className: 'bento-card bento-card--filler',
  render: () => null,
})

export function assemblePosterCards(cols: number, tiles: SeedTiles): PosterCard[] {
  const rows = posterRows(cols)
  const cards: PosterCard[] = []
  const usedIds = new Set<string>()
  const usedSlots = new Set<string>()
  const usedSpecies = new Set<string>()
  const occupied = new Set<string>()
  let usedArea = 0

  const conflicts = (t: Tile) =>
    usedIds.has(t.id) ||
    (!!t.slotId && usedSlots.has(t.slotId)) ||
    !!t.speciesIds?.some((id) => usedSpecies.has(id))

  const add = (card: PosterCard) => {
    cards.push(card)
    usedIds.add(card.id)
    if (card.slotId) usedSlots.add(card.slotId)
    card.speciesIds?.forEach((id) => usedSpecies.add(id))
    usedArea += area(card)
  }

  // A set position is kept when it is inside the grid and free.
  const claimCells = (x: number, y: number, w: number, h: number) => {
    if (x < 0 || y < 0 || x + w > cols || y + h > rows) return false
    const cells: string[] = []
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) cells.push(`${x + dx},${y + dy}`)
    }
    if (cells.some((c) => occupied.has(c))) return false
    cells.forEach((c) => occupied.add(c))
    return true
  }

  const all = [...tiles.main, ...tiles.backups]
  const pinFor = (tile: Tile) => {
    const corner = tile.slotId ? CORNER_SLOTS[tile.slotId] : undefined
    if (corner === 'top-left') return { x: 0, y: 0 }
    if (corner === 'bottom-right') return { x: cols - tile.w, y: rows - tile.h }
    return cols === 2 && tile.slotId ? PHONE_ROWS[tile.slotId] : undefined
  }

  // Corner cards claim their cells first, so no phone row can take them.
  const corners = all.filter((t) => t.slotId && CORNER_SLOTS[t.slotId])
  const cornerPins = new Map<string, { x: number; y: number }>()
  for (const tile of corners) {
    const pos = pinFor(tile)!
    if (claimCells(pos.x, pos.y, tile.w, tile.h)) cornerPins.set(tile.id, pos)
  }

  for (const tile of all) {
    if (usedArea >= POSTER_GRID_AREA) break
    if (conflicts(tile) || usedArea + area(tile) > POSTER_GRID_AREA) continue
    if (cornerPins.has(tile.id)) {
      add({ ...tile, pinXY: cornerPins.get(tile.id) })
      continue
    }
    const row = pinFor(tile)
    const pinned = !!row && claimCells(row.x, row.y, tile.w, tile.h)
    add({ ...tile, pinXY: pinned ? row : undefined })
  }

  let i = 0
  while (usedArea < POSTER_GRID_AREA) add(filler(i++))
  return cards
}

const specFor = (card: PosterCard, cols: number, rows: number): BoxSpec => {
  const box = { id: card.id, w: card.w, h: card.h }
  if (card.pinXY) return { ...box, constraint: { pin: card.pinXY } }
  if (card.pin) {
    const x = card.pin.endsWith('right') ? cols - card.w : 0
    const y = card.pin.startsWith('bottom') ? rows - card.h : 0
    return { ...box, constraint: { pin: { x, y } } }
  }
  if (card.anchor) return { ...box, constraint: { anchor: card.anchor } }
  return box
}

/** Packs the cards into a `cols`-wide grid. Always returns a full layout. */
export function layoutPoster(cards: PosterCard[], cols: number, seed: number): PosterLayout {
  const rows = posterRows(cols)
  let current = cards
  let fillerIndex = cards.filter((c) => c.id.startsWith('filler-')).length
  for (;;) {
    const result = packWithRetries(
      { width: cols, height: rows, boxes: current.map((c) => specFor(c, cols, rows)), seed: seed * 7919 },
      60,
    )
    if (result) return { cards: current, placements: result.placements }
    // Swap the largest unpinned card for fillers and try again. 1 × 1 cards
    // always fit around valid pins, so this ends.
    const victim = current
      .filter((c) => !c.pinXY && area(c) > 1)
      .sort((a, b) => area(b) - area(a))[0]
    if (!victim) break
    const replacements = Array.from({ length: area(victim) }, () => filler(fillerIndex++))
    current = [...current.filter((c) => c !== victim), ...replacements]
  }
  // Unreachable with valid pins; as a last resort ignore pins entirely.
  const free = current.map((c) => ({ ...c, pinXY: undefined, pin: undefined }))
  const result = pack({ width: cols, height: rows, boxes: free.map((c) => specFor(c, cols, rows)), seed })
  return { cards: free, placements: result?.placements ?? [] }
}
