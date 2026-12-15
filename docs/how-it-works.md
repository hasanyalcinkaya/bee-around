# How Bee Around Works

Bee Around creates a biodiversity poster for one selected place. The poster is intentionally compact: it gives a reader a strong first impression, then provides links, credits, and caveats so they can inspect the underlying data trail.

The app is exploratory rather than fixed-report oriented. A single place can produce many valid posters because there is usually more GBIF data than can fit in 24 grid cells.

## Landing Page

A visit without a poster in its URL (no `s=` param) opens the landing page (`src/pages/LandingPage.tsx`): the logo, a one-line prompt, the place search, and suggested places (Istanbul, Nairobi, Helsinki, Bogotá, Singapore). Choosing a place opens its poster; the browser Back button and the header logo return to the landing page. A shared link opens its poster directly.

The species cards around the search come from fixed data in `src/data/landingSpecies.ts`, so the landing page makes no API calls until a place is chosen. Each card shows the species' worldwide GBIF occurrence count and GBIF backbone kingdom, phylum, and class (collected on 2026-12-15), its iNaturalist common name in the interface language, and a CC0 iNaturalist photo stored in `public/landing/`. The cards drift a few pixels on long, out-of-step loops; with reduced motion turned on they stay still. The two columns of cards mirror each other: each right-hand card sits as far from the right edge as the card across from it does from the left. Below 1100 px the cards move to the edges, and below 1000 px four cards are shown; on phones (640 px and below) they become a row of four small photos above the logo, in the page flow, and on very short screens they are hidden so the search stays above the fold. A faint globe turns slowly behind the page, rising from the bottom edge; it stands still with reduced motion. The page height follows the browser's dynamic viewport, so no empty strip shows when a mobile browser bar hides.

The poster itself is mounted only after a place is chosen, then kept mounted so the About page and Back keep its state.

## Place Search And Area Selection

Place search uses OpenStreetMap Nominatim:

```text
GET https://nominatim.openstreetmap.org/search
  ?format=json
  &q={query}
  &limit=6
  &addressdetails=1
  &accept-language={language}
  &featuretype=city
```

The app sends the same language as the interface in `accept-language` and as an `Accept-Language` header. Results are deduplicated by normalized city name plus country. If both ordinary city and administrative-boundary variants appear for the same label, the administrative result is preferred because it usually gives a more useful area box.

Search runs while the user types, 400 ms after the last keystroke. To respect the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/), requests start at least 1 second apart, and TanStack Query caches each search (by language and query, ignoring case and extra spaces) for an hour after its last use, so retyping a city sends no new request. The policy does not allow autocomplete on the public server; moving to a provider that allows it (for example LocationIQ) is the planned fix if traffic grows.

Each selected place stores:

- `label`: short visible label such as `Munich, DE`;
- `latitude` and `longitude`: used for the title globe and share token;
- `countryCode`: ISO-2 code when Nominatim supplies one;
- `radiusKm`: fallback search radius, normally 35 km for searched places;
- `bbox`: Nominatim bounding box when available, as `minLat`, `maxLat`, `minLon`, `maxLon`.

GBIF area selection is:

- Prefer the Nominatim `bbox`.
- If no `bbox` exists, convert `radiusKm` to a latitude/longitude box around the point using 110.574 km per degree latitude and `111.32 * cos(latitude)` km per degree longitude.
- If a `bbox` is very large and a valid country code exists, use GBIF `country=XX` instead of latitude/longitude ranges. "Very large" means latitude span at least 20 degrees or longitude span at least 40 degrees.

This is good for a public poster, not a legal boundary analysis. Record coordinates, Nominatim boundaries, and GBIF indexing all have their own precision limits.

## GBIF Request Pattern

All GBIF calls use `https://api.gbif.org/v1`. Occurrence summaries use:

```text
GET /occurrence/search?limit=0&facet=...
```

`limit=0` keeps payloads small while still returning the total `count` and facet counts. The app does not download all matching records for the poster.

Every occurrence search names the GBIF Backbone taxonomy explicitly (`checklistKey=d7dddbf4-2cf0-4f39-9b2a-bb099caae36c`). GBIF is moving to the Catalogue of Life (COL XR) taxonomy, whose taxon keys differ from the Backbone keys this app uses for its taxon filters and precomputed data; occurrence search still defaults to the Backbone, and naming it keeps the app working if that default changes. A full move to COL XR keys is only needed if GBIF retires the Backbone.

The GBIF client allows up to 6 concurrent requests overall, including at most 3 occurrence searches. Occurrence searches initially start 100 ms apart. Species and dataset metadata can use spare capacity immediately, without waiting behind the search timer. This avoids search bursts while keeping metadata fast. This pace is a starting point, not a guaranteed GBIF allowance: GBIF changes its limits with server load. The queue is first-in, first-out, except that the six IUCN species-count searches are low priority. The poster does not wait for them, so they start after other queued searches, one at a time. The pace itself does not change. A poster needs about 21 distinct occurrence searches (a few more when a fallback filter or severity cascade is used).

A `429` pauses all new GBIF requests in that browser tab, including retries. The queue honors `Retry-After` (seconds or an HTTP date), or uses exponential backoff when that header is unavailable, with a small random delay to spread retries. Each rate-limit wave also doubles the spacing for the affected request type (search or metadata), up to 1 second. After the cooldown, every 6 successful responses shorten the spacing by 20% until it returns to the starting pace. Each request still has at most 3 retries for `429`. A server error (`5xx`) or dropped connection is retried once after 1 second; other errors are not retried. Other tabs and devices have independent queues, so this cannot eliminate every rate limit.

Identical in-flight occurrence, species, and dataset requests share one promise. Successful occurrence facet responses are cached for 30 minutes; species and dataset metadata are cached in memory for the session. A caller cancelling its wait does not cancel a shared request still needed by another caller. Failed responses are not cached.

The queue itself only changes request timing. It never alters query parameters, response order, candidate pools, seeds, or the URL format. No persistent occurrence cache or background refresh is introduced. Repeatability still depends on the same upstream data and calendar month, as described below.

Run `npm test` for the GBIF and Nominatim transport regression checks, including cooldowns, retry limits, concurrency, caching, language separation, and cancellation during shared requests.

## Main Summary Query

The first place-level query asks for:

```text
facet=month
facet=year
facet=datasetKey
facet=kingdomKey
facet=basisOfRecord
facet=speciesKey
facetLimit=300
speciesKey.facetLimit=500
```

The same request also feeds signature species (see below), so GBIF is queried once for both. `<field>.facetLimit` overrides `facetLimit` for that facet only.

It powers:

- total GBIF records: response `count`;
- monthly bars: `facet=month`, placed into a 12-item Jan-Dec array;
- record history: `facet=year`, sorted ascending;
- kingdom breakdown: top 5 `kingdomKey` counts, resolved through `/species/{key}` for labels;
- top datasets: top 3 `datasetKey` counts, resolved through `/dataset/{uuid}`;
- evidence mix: `basisOfRecord` counts divided by total records.

If this request fails or returns no month or kingdom data, the poster never substitutes example numbers: the total shows `—`, the kingdom list is hidden, and the month chart reads "Monthly data unavailable". The card keeps its place, so the layout of a shared poster does not change.

## Poster Cards

The poster uses a fixed 6 x 4 grid, 24 cells total. Cards are generated in registry order and skipped if there is no eligible data or no remaining area.

### Title

Shows the selected place name, subtitle, and a small globe marker at the selected latitude/longitude. The title card is pinned to the top-left of the poster.

### Sightings And Comparison

Shows the total GBIF occurrence count for the selected area. It also shows the top 3 kingdoms by share:

```text
kingdomShare = kingdomCount / sum(topKingdomCountsShown)
```

The same card includes IUCN record buckets when available:

- "Doing well": `LC`
- "Watch list": `NT + DD`
- "At risk": `VU + EN + CR`

Counts here are species-facet counts by IUCN category from the conservation query, not local population estimates. These counts load after the rest of the poster is shown: the numbers read `…` until they arrive, and the section is hidden if they fail. No species card depends on them. The sightings card always shows live content (like the sources card), so it never freezes the placeholder.

The comparison bars come from `comparison_precompute.json`, not from live browser computation. The selected place is matched to the nearest precomputed city within 75 km; if no city matches, the app uses the row for the place's country (by ISO code), and only without a country code the first country row whose bounding box contains the point. Bounding boxes alone are unreliable: France's spans its overseas territories. When a country row is used, the card is titled with the country's name ("How Mali compares"), so a city never presents its country's figures as its own. The card currently displays:

- recording intensity percentile: records per square kilometer;
- threatened-share percentile: threatened IUCN record share.

`uniqueSpecies` exists in the precomputed file but is intentionally not displayed in the current card.

### Hero Species

The hero is the first item in `topSpeciesData`. Top species are built from taxonomic slot rules. Each slot asks GBIF for `facet=speciesKey` with a taxon filter and `facetLimit=5`, then keeps the top 3 (`pickFromTop`). The facet size matches the thematic searches, so the same filter (for example, insects for the hero slot and the small wonder theme) is one GBIF request.

Hero and mini slot rules:

- Mammal: `classKey=359`, fallback `classKey=358`, fallback `classKey=131`
- Bird: `classKey=212`
- Insect: `classKey=216`
- Flowering plant: `classKey=220`
- Tree or fern: `classKey=194`, fallback `classKey=7228684`, fallback `classKey=196`
- Fungus: `kingdomKey=5`

The app sorts each pool by count descending, then taxon key ascending. It keeps candidates whose count is at least 10% of the top candidate, while always keeping at least the first 2 candidates when available. A seeded shuffle chooses one unseen species per slot.

### Mini Species

Mini species cards use the remaining `topSpeciesData` entries after the hero. The fixed layout renders up to 7 mini cards (5 when the "not recorded in a long time" card is shown) when GBIF-derived candidates are available. Two extra mini slots are selected from underrepresented groups when available:

- Reptile: `classKey=358`
- Amphibian: `classKey=131`
- Fish: `classKey=204`
- Arachnid: `classKey=367`

If the local data is too sparse for a species slot, that slot is skipped. Bee Around does not substitute static species into the gallery; empty poster space is handled by other eligible cards, backup GBIF-derived candidates, or neutral filler cells.

### Thematic Species

The poster can show two primary thematic 1 x 1 species cards, plus hidden backup candidates used to fill gaps in the grid. Three themes are built:

- In season: top `speciesKey` records for the current calendar month, `facetLimit=5`, keep up to 3.
- Small wonder: merges insect `classKey=216` and fungus `kingdomKey=5`, `facetLimit=5` per source, keep up to 3 unique species. Both searches are shared with the insect and fungus hero slots.
- Night creature: merges bats `orderKey=734`, owls `orderKey=1450`, nightjars `familyKey=5225`, frogmouths `familyKey=9337`, potoos `familyKey=9324`, oilbird `familyKey=9346`, moth families `7015`, `6950`, `4532185`, `8841`, hawk moths `familyKey=8868`, and fireflies `familyKey=4737`. GBIF treats repeated values of one filter as OR, so this is two searches: one with both `orderKey` values and one with all `familyKey` values. Each species belongs to one order and family, so the merged top 3 matches per-source searches. The source label (for example "Owl") comes from the species record's `orderKey`/`familyKey`.

GBIF facet counts are approximate, slightly more so for broader searches, so a merged search can report a count a few records lower than a single-source search. Counts also change as GBIF indexes new records.

Within each theme, species are sorted by count and deduplicated. A seeded shuffle rotates viable candidates. The three theme cards are also seeded-shuffled; after deduplication, the first two surviving themes are rendered.

### Seasonality And Evidence Mix

The month chart uses the 12 monthly occurrence counts. Bar height is:

```text
monthHeight = monthCount / max(monthCounts)
```

Every nonzero display bar has a small minimum visible height so quiet months do not disappear visually.

The footer shows:

- first recorded year: earliest year facet value greater than 0;
- peak year: year facet row with the highest count;
- last-decade percentage: records from years greater than or equal to `currentYear - 9`, divided by all year-facet records.

The evidence mix uses `basisOfRecord` counts. Share is:

```text
recordTypeShare = basisOfRecordCount / totalRecords
```

The poster shows the top 2 record types and an "other" bucket when the remaining share is above 0.5%.

User-facing evidence labels map GBIF basis values to plain language:

- `HUMAN_OBSERVATION`: citizen-science sightings
- `OBSERVATION`: field observations
- `MACHINE_OBSERVATION`: cameras and sensors
- `PRESERVED_SPECIMEN`: museum and herbarium specimens
- `MATERIAL_SAMPLE`: field samples
- `MATERIAL_CITATION`: published research records
- `LIVING_SPECIMEN`: living collections
- `FOSSIL_SPECIMEN`: fossils
- `OCCURRENCE`: other records

### At-Risk Species

The conservation hook counts species by IUCN category for the sightings card:

```text
LC, NT, VU, EN, CR, DD
```

For each category, it requests:

```text
GET /occurrence/search
  ?limit=0
  &facet=speciesKey
  &facetLimit=40000
  &iucnRedListCategory={category}
```

The category card totals are the number of distinct species keys returned by each category facet. If the count reaches 40,000, it is marked capped. These are GBIF's heaviest searches, so they run one at a time, after other queued searches, and the poster does not wait for them.

Threatened species cards do not depend on these counts. They use a severity cascade:

1. Try `CR`.
2. If no `CR` species exist, try `EN`.
3. If no `EN` species exist, try `VU`.

Each step requests the top 12 species tagged with that category and keeps only those whose species-level category (`/species/{key}/iucnRedListCategory`) is the same; a category counts as having species only if one survives. The occurrence-level tag can be wrong: since GBIF's September 2026 reindexing most records of some common species, such as Hibiscus rosa-sinensis and Oxalis corniculata, carry `CR` while the species is not evaluated. The red-list counts above still use the occurrence-level tags, so they can include such species. After resolving species metadata, candidates are grouped by class for animals or kingdom for non-animals. From each group, the app keeps the top 3 by local record count and uses the poster seed to pick one. The rendered at-risk card then seeded-shuffles this pool and shows up to 2 species.

### Signature Species

The signature species card asks: which common-ish global species is observed disproportionately often in this place?

Live signature computation uses the `speciesKey` facet (limit 500) from the main summary query:

```text
GET /occurrence/search
  ?limit=0
  &facet=speciesKey
  &speciesKey.facetLimit=500
  (plus the summary facets)
```

It compares local species shares against `global_baseline.json`, which stores the global total record count and the top 500 global species counts.

Eligibility:

- selected place must have at least 2,000 local GBIF records;
- species must have at least 20 local records;
- species must exist in the top-500 global baseline;
- over-representation ratio must be at least 1.5.

Formula:

```text
localShare = localSpeciesCount / localTotalRecords
globalShare = globalSpeciesCount / globalTotalRecords
overRepresentationRatio = localShare / globalShare
```

The hook sorts by ratio descending, resolves metadata for the top 15, chooses a class-diverse pool of up to 3, and the card seeded-shuffles that pool to render one species. This is not an endemism claim. It is a "more represented here than globally in GBIF records" signal.

### Not Recorded In A Long Time

This wide (2 × 1) card shows a species that was recorded in the place in the past but has no GBIF record there for the last 30 years (`LOST_GAP_YEARS` in `src/lib/lostSpecies.ts`). The pool is built by `useLostSpecies` (`src/hooks/lensData/lostSpecies.ts`), at low queue priority:

1. Old records, animal classes only (birds, mammals, amphibians, lizards and snakes, turtles, insects, arachnids, ray-finned fish, snails). Plant lists in old datasets are full of crops, which read as nonsense on this card.

   ```text
   GET /occurrence/search?limit=0&year=1700,<cutoff - 1>
     &classKey=212&classKey=359&… &facet=speciesKey&facetLimit=200
   ```

2. Species with at least 5 records before the cutoff are asked about again for the years since, filtered by key in chunks of 100. Any species missing from that answer has no recent record.

   ```text
   GET /occurrence/search?limit=0&year=<cutoff>,<this year>
     &speciesKey=…&speciesKey=…&facet=speciesKey
   ```

3. Up to 12 candidates are named; vertebrates rank first, then the most recorded. Of the top 6, species without a photo are skipped (a failed photo lookup is tried once more).
4. A `year` facet for each kept species gives the card's timeline. A species whose year facet shows a record since the cutoff is dropped.

The pool holds up to 3 species, best first. The first poster shows the first one and each Regenerate moves to the next. The card shows the photo in black and white with the last record year, the name, a timeline from a round year before the first record to today (solid between the first and last record, dashed since, a dot per year with records, and a "No record in N years" badge right-aligned above its end), and a "Seen it? Record it" link to iNaturalist's upload page, whose research-grade observations reach GBIF.

The card always says "no record", never "gone": an absence of records can mean nobody looked, nobody published, or the records are not georeferenced. When the place has no such species, the card is not shown and the two species minis it would replace are shown instead.

### Sources And QR

The sources card shows the Bee Around logo, GBIF branding, and a QR code for the current share URL. It is pinned to the bottom-right.

Its **Sources** button opens a panel (a native HTML popover, so it opens on click only and closes on Escape, the close button, or a click outside). The panel says what comes from GBIF and lists the top contributing datasets, each linking to its GBIF dataset page with its matching record count, publisher, DOI, and license. Creative Commons license URLs are shown as short names such as `CC BY 4.0`. The panel is left out of printed posters.

Top dataset metadata is fetched for the 5 largest `datasetKey` facet values:

```text
GET /dataset/{uuid}
```

Metadata includes title, publisher, DOI, and license when GBIF provides them.

## Species Names And Images

Species metadata comes from:

```text
GET /species/{key}
```

The selected language is sent as `Accept-Language`. Card naming preference is:

```text
vernacularName -> canonicalName -> scientificName
```

Scientific names remain visible because common names may be missing, duplicated, translated differently, or region-specific.

GBIF passes common names on as each source wrote them, and some sources write them all in lower case ("black rat"). A name with no capital letter at all is capitalised before it is shown (`src/lib/commonName.ts`): in English each word ("Black Rat", matching iNaturalist's style), in other languages only the first letter, with that language's casing rules (Turkish "ispinoz" becomes "İspinoz"). Names that already contain a capital letter are shown as GBIF gives them.

Images are best-effort. For every species without an existing image, the app tries active image sources in priority order:

1. iNaturalist: `/v1/taxa?per_page=10&rank=species&q={canonicalName}`. The result must exactly match the scientific name, or else its `matched_term` must (this finds species iNaturalist lists under a newer name, e.g. GBIF's *Aquila pomarina* is iNaturalist's *Clanga pomarina*), to avoid fuzzy mismatches. Uses `default_photo.medium_url` and `square_url` where available.
2. Wikidata/Wikimedia: SPARQL query for `P846` equal to the GBIF taxon key, then Wikidata entity `P18`, then Commons image metadata and thumbnails.
3. GBIF: `/species/{key}/media?limit=1`, using the first item with `identifier` or `references`.

Image fetches time out after 8 seconds per source. Answers are cached for the session per species and source: a photo, and also a definite "no photo", so species without one are not looked up again on every pass. Failed lookups (network error, timeout, rate limit, server error) are not cached, so background retries can recover from them. The UI does not filter species by image availability because doing so would make identical share links choose different species depending on image-fetch luck.

## Deduplication Rules

Species candidates are built independently, then a single deduplication pass avoids repeated species across cards. Earlier slots win:

1. Top species gallery: hero plus mini cards claim all their species.
2. At-risk pool: removes species already claimed, then claims survivors.
3. Thematic cards: removes claimed species; first 2 surviving themes claim their first species. Up to 2 more themes are kept as backup.
4. Signature species: removes species claimed above.
5. Not recorded in a long time: removes species claimed above, including the signature pool.

This is why a highly recorded species may be present in a lower-priority pool but not appear: it may already be visible elsewhere.

## Regenerate, Seeds, And Layout

The poster is a pure function of two things: the place's data and one number, the poster seed. `posterSeed` starts at 1 and increments when the user clicks Regenerate; it is kept when the place changes. Seeded choices use an FNV-1a hash and a mulberry32 pseudo-random generator. Given the same place, seed, language, and source data, the same poster is reproduced.

Regenerate can change:

- selected species within candidate pools;
- which thematic cards appear;
- the signature species pick;
- the "not recorded in a long time" species;
- grid placement of every card except the title and sources cards.

It does not change the selected place or the underlying GBIF query area.

`src/lib/posterLayout.ts` builds the poster for a seed:

The poster always has 24 cells; only the column count follows the window: 6 columns above 1180 px, 4 up to 1180 px, 3 up to 820 px, and 2 on phones (520 px and below). Print always uses 6.

1. The title card is pinned top-left and the sources card bottom-right, at every column count.
2. The seed's cards fill the remaining area in registry order, skipping slots and species already shown. At 2 columns (phones), the hero, sightings, and seasonality cards take set rows so the wide cards are spread out.
3. Backup cards, then invisible fillers, fill any gap, so the poster always has 24 cells.
4. Packing never fails: if the cards cannot fit around the pinned ones, the largest is swapped for fillers until they do.

Data is fetched once per place (`useLensPools`); the picks for a seed come from `selectLensData(pools, seed)`, which is pure, so Regenerate makes no new place queries. A new poster is shown only when all of its data is ready, so Regenerate and language changes swap the whole poster at once instead of updating card by card. The first poster of a place also waits for its photos, so a shared link opens complete; after that, photos not looked up yet fade in when they arrive.

## Share URLs

The app keeps the URL synchronized with the place, seed, language, and theme; the sources QR code is built from the same values, so both always match.

The `s=` parameter stores place and seed:

- known fallback place: `k.<seed36>.<index36>`
- searched/custom place: `c.<seed36>.<lat>.<lon>.<r10>.<bbox|_>.<nameB64>[.<cc>]`

Coordinates and bbox values are quantized to 1e-4 degrees. Radius is stored in tenths of a kilometer. Custom places are canonicalized so the original tab and reopened tab use the same geometry and therefore the same seeded selection keys.

The URL also stores `lang=` and `theme=` (`light` or `dark`). Other params are dropped.

## Precomputed Comparison Data

Bee Around ships with:

- `comparison_precompute.json`: 477 rows, generated on 2026-05-12, with 195 countries and 282 cities.
- `global_baseline.json`: global total record count, monthly counts, and top 500 global species counts.

The reproducible workflow lives in [`precompute_comparison_sample.ipynb`](precompute_comparison_sample.ipynb). Both files are derived from GBIF API queries. The notebook is checkpointed and writes its working files under `~/bee_around_precompute/` so longer runs can be interrupted and resumed.

Inputs and caches:

- optional `~/bee_around_precompute/countries.csv` and `~/bee_around_precompute/cities.csv` provide the country and city query lists; if they are absent, the notebook falls back to a tiny inline sample;
- Nominatim results are cached in `~/bee_around_precompute/nominatim_cache.json`;
- one checkpoint JSON is written per place under `~/bee_around_precompute/checkpoints/`;
- `~/bee_around_precompute/global_baseline.json` is reused until deleted or rebuilt.

The notebook:

1. Resolves curated countries and cities through Nominatim and stores their labels, point coordinates, country code, and bounding boxes.
2. Uses polite request handling: a custom user agent, Nominatim throttling near 1 request/second, GBIF pacing, retries for transient errors, and `Retry-After` handling.
3. Uses GBIF occurrence facets for each bounding box.
4. Computes approximate bbox area on a sphere using Earth radius 6371.0088 km:

```text
area = abs(sin(latMax) - sin(latMin)) * abs(lonDeltaRadians) * earthRadiusKm^2
```

5. Computes:

```text
recordsPerKm2 = totalRecords / areaKm2
threatenedShare = (VU + EN + CR record counts) / all returned IUCN record counts
uniqueSpecies = paginated count of speciesKey facet rows
```

The unique-species count is paginated with `facet=speciesKey`, `facetLimit=1000`, and increasing `facetOffset`. This avoids the old shortcut of using `len(speciesFacetRows)`, which silently saturated when a place had more species than the facet limit.

6. Converts each metric into a percentile within its own cohort, where cities compare to cities and countries compare to countries:

```text
percentile = numberOfCohortValuesLessThanOrEqualToThisValue / cohortSize
```

7. Builds `global_baseline.json` from global GBIF occurrence counts and the top 500 global species counts.
8. Computes precomputed signature species with the same share-ratio idea used at runtime:

```text
localShare / globalShare
```

The notebook writes a full working output, but the app ships a slim runtime file. The current `src/comparison_precompute.json` rows contain `id`, `kind`, `place`, `percentiles`, and `signatureSpecies`; they do not include the full intermediate metric object. The runtime comparison card uses only the row lookup and percentiles. Runtime live signature species uses `global_baseline.json` directly so it can work for any searched place, not only curated precompute rows. Both JSON files are used: `comparison_precompute.json` is for peer percentiles, and `global_baseline.json` is for local-vs-global species share ratios.

## Export And Print

The PDF button opens the browser print dialog. From there, choose Save as PDF or print normally. The poster is sized as a fixed grid, so exported versions keep the same card arrangement. Species photos are raster images; text, icons, QR code, and most layout graphics remain browser-rendered.

On phones (a touch screen whose short side is at most 600 px, see `src/lib/isPhone.ts`) the PDF button opens an A4 portrait sheet instead: the same poster re-packed to 4 × 6 cells, shown as a scaled preview under a bar with Close, Share, and Save PDF. Save PDF opens the print menu with an A4 page. The sheet is laid out at a fixed 1000 px width, so a cell is as wide as on the A3 poster, and is scaled to 176 × 264 mm in print, which fits both A4 and US Letter (`src/pages/bento/BentoPoster.sheet.css`). The preview stays until it is closed, and the page rule stays until the next print, because phone browsers can report a print as finished before they lay out its preview. Share opens the phone's share sheet with the poster link, or copies the link where there is none. Tablets and computers print the A3 poster directly.

## Usage Monitoring

The site uses [GoatCounter](https://www.goatcounter.com/), which is cookieless and stores no personal data. Besides page views, `src/lib/analytics.ts` sends a few anonymous events, each at most once per page load:

- `error/<name>: <message>`: a crash caught by the error boundary, an uncaught error, or an unhandled promise rejection. Opaque cross-origin "Script error." reports and cancelled requests are ignored.
- `fail/<query>/<status>`: a request that still failed after its retries, grouped by query name and HTTP status (or `network`), for example `fail/topSpeciesPool/429`.
- `data/no-species`: a poster that shows no species at all. GBIF answering without data (for example after a taxonomy change) is not an error, so the `fail/` events would miss it.
- `perf/first-poster/<bucket>`: how long the first poster took to appear, from the start of the page load, in the buckets `0-2s`, `2-4s`, `4-8s`, `8-15s`, and `15s+`.

GoatCounter is absent in local development and when a visitor blocks it; the app works the same either way.
