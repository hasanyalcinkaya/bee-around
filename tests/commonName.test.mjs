import test from 'node:test'
import assert from 'node:assert/strict'
import { moduleLoader } from './helpers.mjs'

const { tidyCommonName } = await (await moduleLoader('src/lib/commonName.ts'))()

test('all-lowercase English names get each word capitalised', () => {
  assert.equal(tidyCommonName('black rat', 'en'), 'Black Rat')
  assert.equal(tidyCommonName('common field-speedwell', 'en'), 'Common Field-speedwell')
  assert.equal(tidyCommonName('brown rat'), 'Brown Rat')
})

test('other languages get only the first letter, with their own casing rules', () => {
  assert.equal(tidyCommonName('kara sıçan', 'tr'), 'Kara sıçan')
  assert.equal(tidyCommonName('ispinoz', 'tr'), 'İspinoz')
  assert.equal(tidyCommonName('rat noir', 'fr'), 'Rat noir')
})

test('names that already have a capital letter are left alone', () => {
  assert.equal(tidyCommonName('Eurasian Red Squirrel', 'en'), 'Eurasian Red Squirrel')
  assert.equal(tidyCommonName("rat d'Europe", 'fr'), "rat d'Europe")
  assert.equal(tidyCommonName(undefined, 'en'), undefined)
  assert.equal(tidyCommonName('', 'en'), '')
})
