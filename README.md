# Bee Around

![The Bee Around landing page: a place search asking "What lives around you?", surrounded by species cards with photos and GBIF observation counts.](public/og.jpg)

**[Try it live →](https://hasanyalcinkaya.github.io/bee-around/)**

> **v2.** This is a redesign of [the original Bee Around](https://github.com/enesdikmen/bee-around) by Enes Dikmen and Hasan Yalçınkaya. See [What changed in v2](#what-changed-in-v2).

Bee Around turns open biodiversity records into playful, shareable portraits of places. Pick a city or country-scale place and the app builds a bento poster showing what GBIF records reveal there: species, seasonality, record types, conservation signals, comparison context, data sources, photo credits, and a QR-backed share link.

It is designed for people who want a friendly first step into biodiversity data: educators, students, outreach teams, GBIF nodes, local communities, challenge judges, and curious readers who may not normally open a data portal first.

Bee Around is honest about scope: it visualizes available GBIF-mediated records for the selected area. It is not a complete census of all life in that place.

## What It Does

- Opens on a landing page: the logo, one line on what to do, a place search with example places, and species cards drifting around it. Shared links skip it and open their poster directly.
- Searches places with OpenStreetMap Nominatim, then asks GBIF for compact occurrence summaries for that area.
- Builds a fixed 6 x 4 poster with a title card (pinned top-left), total-record card, hero species, mini species cards, thematic species, seasonality and evidence mix, at-risk species, signature species, a "not recorded in a long time" species with its record timeline, and sources/QR card (pinned bottom-right, with a Sources panel listing the top contributing GBIF datasets).
- Uses public GBIF endpoints directly from the browser: `/v1/occurrence/search`, `/v1/species/{key}`, `/v1/species/{key}/media`, and `/v1/dataset/{uuid}`.
- Uses image sources in this order: iNaturalist, Wikidata/Wikimedia Commons, then GBIF species media. Image credits and source links are shown when metadata is available.
- Lets each Regenerate produce a new deterministic version of the same place using a poster seed. Shared URLs reopen the same place, seed, theme, and language.
- Lets users switch between light and dark themes, switch interface/name language, and export with the browser print/PDF flow.

## How The Poster Is Calculated

Most numbers come from GBIF occurrence facet queries with `limit=0`. That means Bee Around asks GBIF for counts and grouped summaries, not full occurrence downloads.

For a place, the main summary query requests:

```text
GET https://api.gbif.org/v1/occurrence/search
  ?limit=0
  &decimalLatitude=min,max
  &decimalLongitude=min,max
  &facet=month
  &facet=year
  &facet=datasetKey
  &facet=kingdomKey
  &facet=basisOfRecord
  &facetLimit=300
```

Country-scale bounding boxes, defined as at least 20 degrees of latitude or 40 degrees of longitude, use `country=XX` instead of latitude/longitude ranges when an ISO-2 country code is available.

The poster also makes smaller facet queries for species-selection pools, IUCN buckets, threatened species, thematic species, signature species, and species not recorded in a long time. Details are in [How Bee Around works](docs/how-it-works.md) and [Data and attribution](docs/data-and-attribution.md).

## Why Bee Around Exists

GBIF makes a huge amount of biodiversity data available, but a first encounter
with that data can still feel technical for people who are not already working
inside biodiversity informatics. Bee Around is built for that first step. It
starts with a familiar question, "what does open biodiversity data say about
this place?", and turns the answer into a compact visual poster.

The poster format is intentionally playful and approachable. Regenerate gives
another view of the same place, light and dark themes and language options make the output easier to adapt, and the browser
print/PDF flow turns a digital view into a physical outreach object. The QR code
on the poster reopens the same generated state, so a classroom poster, event
handout, or local display can still lead viewers back to the interactive version
with sources, credits, GBIF species links, and method notes.

Bee Around is not a replacement for GBIF.org, formal occurrence downloads,
dataset citation workflows, or expert biodiversity assessment. It is a bridge
into them: a visual, shareable, and honest first glimpse of available
GBIF-mediated records for a place.

The project emphasizes:

- access: place-first exploration instead of query parameters first;
- outreach: posters, QR links, themes, language options, and print/PDF export;
- transparency: visible caveats, source links, licenses, and GBIF taxon links;
- repeatability: seeded regeneration and stateful URLs;
- public value: education, GBIF node communication, local biodiversity
  conversation, and quick demonstrations of open data.

## What Changed In v2

v2 keeps the data pipeline of the original and reworks how the poster looks and behaves:

- **Visual language.** Flat white cards with a thin border, photo-first species cards with an observation count on the image, and colour-coded taxonomy pills (kingdom, phylum, class). Self-hosted Inter for all text.
- **Brand.** A new BeeAround logo set (mark, wordmark, horizontal and stacked lockups) in `public/brand/`, used in the header, the landing page, the sources card, the About page, and the favicon. While a poster loads, a round version of the mark (`mark-round.svg`, balanced around its centre) turns in place of the old bee animation (which also drops the `lottie-web` dependency).
- **Two themes.** Light and dark replace the five themed skins, switched with one button.
- **Simpler poster model.** A poster is just a place and a seed. Per-card locking was removed: the title and sources cards are pinned to their corners, and Regenerate reshuffles everything else. Share links carry only place, seed, language, and theme.
- **Quieter interactions.** No hover panels on the sources card; its datasets open from a Sources button instead. Bee cards hum gently instead of shaking. A species card's info panel opens on hover and stays while the pointer is on the card or the panel, so its photo-source link can be clicked; it closes once the pointer leaves both. On touch screens a tap opens it.
- **Landing page.** Visitors start from a search screen instead of a ready-made poster. The About page is one click away from it, as from the poster. Six species cards drift around the search with real worldwide GBIF counts and CC0 iNaturalist photos; Istanbul is the first suggested place. The landing page makes no API calls until a place is chosen.
- **Not recorded in a long time.** A new wide card shows a species that was recorded in the place before but has no GBIF record there for 30 years: a black-and-white photo, the last record year, a timeline whose dashed tail is the years without a record, and a link to record it on iNaturalist. It says "no record", never "gone". Places without such a species show species cards instead.
- **Share on phones.** On a phone the PDF button becomes a Share button that opens the phone's share sheet with the poster link, since phone browsers print the poster unreliably; computers and tablets keep the PDF button.
- **Usage counting.** A cookieless [GoatCounter](https://www.goatcounter.com/) counts page views and a few anonymous events (crashes, failed requests, posters without species, time to the first poster); see [Usage Monitoring](docs/how-it-works.md#usage-monitoring).

## Learn More

- [How Bee Around works](docs/how-it-works.md)
- [Data and attribution](docs/data-and-attribution.md)
- [Precompute notebook](docs/precompute_comparison_sample.ipynb)

## Status

[![Project Status: Active](https://www.repostatus.org/badges/latest/active.svg)](https://www.repostatus.org/#active)

v2 is actively developed. It runs entirely in the browser against public APIs,
so an upstream API change could break it. Issues are open, and the MIT license
means anyone is free to fork it.

## License

Bee Around is open source under the [MIT License](LICENSE). The app uses
third-party biodiversity records, place data, and species images; see
[Data and attribution](docs/data-and-attribution.md) for source, license, and
citation notes for those materials.

## Run Locally

From this folder:

```bash
npm install
npm run dev
```

Then open the local URL printed by Vite.

To build a production version:

```bash
npm run build
```

Pushing to `main` runs the tests, builds the site, and deploys it to GitHub
Pages (`.github/workflows/deploy.yml`). The site is served under
`/bee-around/`; set `BASE_PATH` to build for another path.

## Implementation Notes

Bee Around is a frontend-only React/Vite app. It calls public web APIs directly from the browser. It includes two static precomputed data files derived from GBIF API queries: `comparison_precompute.json` for peer percentiles and curated comparison rows, and `global_baseline.json` for global occurrence totals and top-species counts used in signature-species ratios. The precompute workflow used to create those files is documented in `docs/precompute_comparison_sample.ipynb`.
