import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleLoader } from './helpers.mjs'

const lost = await (await moduleLoader('src/lib/lostSpecies.ts'))()

test('a species counts as not recorded in a long time only with enough old records and none since', () => {
  const old = [
    { name: '1', count: 40 }, // recorded since: not lost
    { name: '2', count: 12 },
    { name: '3', count: 4 }, // too few old records to trust
    { name: '4', count: 30 },
  ]
  assert.deepEqual(lost.findLostSpecies(old, [1]), [
    { speciesKey: 4, count: 30 },
    { speciesKey: 2, count: 12 },
  ])
})

test('vertebrates come before insects, then the most recorded', () => {
  const ranked = lost.rankLostSpecies([
    { speciesKey: 1, count: 80, className: 'Insecta' },
    { speciesKey: 2, count: 10, className: 'Mammalia' },
    { speciesKey: 3, count: 20, className: 'Squamata' },
  ])
  assert.deepEqual(ranked.map((c) => c.speciesKey), [3, 2, 1])
})

test('the timeline runs from a round year to now and counts the years since', () => {
  const t = lost.lostTimeline(
    [
      { name: '1971', count: 17 },
      { name: '1953', count: 14 },
    ],
    2026,
  )
  assert.equal(t.start, 1900)
  assert.equal(t.end, 2026)
  assert.equal(t.firstYear, 1953)
  assert.equal(t.lastYear, 1971)
  assert.equal(t.yearsSince, 55)
  assert.deepEqual(t.records.map((r) => r.year), [1953, 1971])
  assert.equal(lost.timelinePercent(t, 1900), 0)
  assert.equal(lost.timelinePercent(t, 2026), 100)
})

test('records before 1900 move the start of the timeline back', () => {
  const t = lost.lostTimeline([{ name: '1872', count: 3 }], 2026)
  assert.equal(t.start, 1850)
})

test('no records give no timeline', () => {
  assert.equal(lost.lostTimeline([], 2026), null)
})

test('the cutoff is thirty years back', () => {
  assert.equal(lost.lostCutoffYear(2026), 1996)
})
