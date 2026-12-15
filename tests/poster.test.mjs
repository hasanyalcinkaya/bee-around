import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleLoader } from './helpers.mjs'

const layout = await (await moduleLoader('src/lib/posterLayout.ts'))()

const tile = (id, w = 1, h = 1, extra = {}) => ({
  id,
  slotId: id,
  w,
  h,
  className: '',
  render: () => null,
  ...extra,
})

// A full 24-cell poster for one seed: title, sightings, hero, 7 minis,
// 2 themes, seasonality, 2 at-risk, signature, sources.
const posterFor = (seed) => ({
  main: [
    tile('title', 2, 1),
    tile('sightings', 1, 2),
    tile('hero', 2, 2, { speciesIds: [`hero-${seed}`] }),
    ...Array.from({ length: 7 }, (_, i) => tile(`mini-${i}`, 1, 1, { id: `sp-${seed}-${i}`, speciesIds: [`m${i}-${seed}`] })),
    tile(seed % 2 ? 'thematic-nightCreatures' : 'thematic-inSeason', 1, 1, { speciesIds: [`night-${seed}`] }),
    tile('thematic-smallWonders', 1, 1, { speciesIds: [`small-${seed}`] }),
    tile('seasonality', 2, 1),
    tile('at-risk-0', 1, 1, { speciesIds: [`risk0-${seed}`] }),
    tile('at-risk-1', 1, 1, { speciesIds: [`risk1-${seed}`] }),
    tile('signature-species', 1, 1, { speciesIds: [`sig-${seed}`] }),
    tile('sources', 2, 1, { id: `sources@${seed}` }),
  ],
  backups: [tile(`species-backup-${seed}`, 1, 1, { speciesIds: [`backup-${seed}`] })],
})

const areaOf = (cards) => cards.reduce((sum, c) => sum + c.w * c.h, 0)

const assertFullLayout = (result, cols) => {
  const rows = 24 / cols
  const cells = new Set()
  for (const p of result.placements) {
    for (let dx = 0; dx < p.w; dx++) {
      for (let dy = 0; dy < p.h; dy++) {
        assert.ok(p.x + dx < cols && p.y + dy < rows, `${p.id} inside the grid`)
        const key = `${p.x + dx},${p.y + dy}`
        assert.ok(!cells.has(key), `${p.id} overlaps`)
        cells.add(key)
      }
    }
  }
  assert.equal(cells.size, 24)
  assert.equal(result.placements.length, result.cards.length)
}

const rowOf = (result, slotId) => {
  const card = result.cards.find((c) => c.slotId === slotId)
  return result.placements.find((p) => p.id === card.id)
}

test('title is pinned top-left and sources bottom-right at every width', () => {
  for (const cols of [2, 3, 4, 6]) {
    const cards = layout.assemblePosterCards(cols, posterFor(1))
    const result = layout.layoutPoster(cards, cols, 1)
    assertFullLayout(result, cols)
    const rows = 24 / cols
    const title = rowOf(result, 'title')
    const sources = rowOf(result, 'sources')
    assert.deepEqual([title.x, title.y], [0, 0], `title at ${cols} columns`)
    assert.deepEqual([sources.x + sources.w, sources.y + sources.h], [cols, rows], `sources at ${cols} columns`)
  }
})

test('every seed gives a full poster and the same seed gives the same one', () => {
  for (const seed of [1, 2, 3, 9]) {
    const cards = layout.assemblePosterCards(6, posterFor(seed))
    assert.equal(areaOf(cards), 24)
    const a = layout.layoutPoster(cards, 6, seed)
    const b = layout.layoutPoster(layout.assemblePosterCards(6, posterFor(seed)), 6, seed)
    assertFullLayout(a, 6)
    assert.deepEqual(a.placements, b.placements)
  }
})

test('the card order matches the registry, so layouts are stable', () => {
  const cards = layout.assemblePosterCards(6, posterFor(1))
  assert.deepEqual(cards.map((c) => c.slotId), posterFor(1).main.map((t) => t.slotId))
})

test('a species is never shown twice, and backups fill the gap it leaves', () => {
  const tiles = posterFor(1)
  // The second mini repeats the hero's species.
  tiles.main[4] = tile('mini-1', 1, 1, { id: 'dup', speciesIds: ['hero-1'] })
  const cards = layout.assemblePosterCards(6, tiles)
  assert.equal(cards.filter((c) => c.speciesIds?.includes('hero-1')).length, 1)
  assert.ok(cards.some((c) => c.slotId === 'species-backup-1'), 'the backup fills the hole')
  assert.equal(areaOf(cards), 24)
})

test('a poster short of cards is completed with fillers', () => {
  const few = { main: [tile('title', 2, 1), tile('hero', 2, 2), tile('sources', 2, 1)], backups: [] }
  const cards = layout.assemblePosterCards(6, few)
  assert.equal(areaOf(cards), 24)
  assert.equal(cards.filter((c) => c.id.startsWith('filler-')).length, 16)
  assertFullLayout(layout.layoutPoster(cards, 6, 1), 6)
})

test('on a phone the wide cards are spread out', () => {
  const phone = layout.layoutPoster(layout.assemblePosterCards(2, posterFor(1)), 2, 1)
  assertFullLayout(phone, 2)
  assert.deepEqual(
    ['title', 'hero', 'sightings', 'seasonality', 'sources'].map((slotId) => rowOf(phone, slotId).y),
    [0, 1, 3, 7, 11],
  )
  const desktop = layout.assemblePosterCards(6, posterFor(1))
  const pinned = desktop.filter((c) => c.pinXY).map((c) => c.slotId)
  assert.deepEqual(pinned, ['title', 'sources'], 'wider grids pin only the corners')
})

test('the wide lost-species card takes two minis\' cells and the poster stays full', () => {
  const tiles = posterFor(1)
  const minis = tiles.main.filter((t) => t.slotId.startsWith('mini-'))
  const others = tiles.main.filter((t) => !t.slotId.startsWith('mini-'))
  tiles.main = [
    ...others.slice(0, 3),
    tile('lost-species', 2, 1, { speciesIds: ['lost-1'] }),
    ...minis.slice(0, 5),
    ...others.slice(3),
  ]
  for (const cols of [2, 3, 4, 6]) {
    const cards = layout.assemblePosterCards(cols, tiles)
    const result = layout.layoutPoster(cards, cols, 1)
    assertFullLayout(result, cols)
    const lostCard = rowOf(result, 'lost-species')
    assert.ok(lostCard, `lost-species shown at ${cols} columns`)
    assert.equal(lostCard.w, 2)
    assert.equal(cards.filter((c) => c.id.startsWith('filler-')).length, 0)
  }
})
