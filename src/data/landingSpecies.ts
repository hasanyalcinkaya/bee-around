/**
 * The species floating around the landing page search.
 *
 * Fixed data, so the landing page makes no API calls before a place is
 * chosen. Collected on 2026-12-15:
 * - `occurrences`: worldwide GBIF occurrence count for `gbifKey`;
 * - `taxonomy`: GBIF backbone kingdom, phylum and class;
 * - `commonName`: iNaturalist preferred common name in each UI language;
 * - photos (`public/landing/<slug>.jpg`): CC0 iNaturalist photos, cropped to
 *   4:3 and resized to 480 × 360. CC0 needs no credit; it is given anyway.
 */
import type { UiLanguage } from '../i18n/uiText'

export type LandingSpecies = {
  slug: string
  scientificName: string
  gbifKey: number
  taxonomy: [string, string, string]
  occurrences: number
  commonName: Record<UiLanguage, string>
  photo: { by: string; observation: number }
}

export const LANDING_SPECIES: LandingSpecies[] = [
  {
    slug: 'corvus-cornix',
    scientificName: 'Corvus cornix',
    gbifKey: 2482515,
    taxonomy: ['Animalia', 'Chordata', 'Aves'],
    occurrences: 4505327,
    commonName: { en: 'Hooded Crow', fr: 'Corneille mantelée', es: 'Corneja cenicienta', tr: 'Leş Kargası', de: 'Nebelkrähe', it: 'Cornacchia grigia', pt: 'Gralha-cinzenta' },
    photo: { by: 'Nicolás Tamargo', observation: 39292603 },
  },
  {
    slug: 'vulpes-vulpes',
    scientificName: 'Vulpes vulpes',
    gbifKey: 5219243,
    taxonomy: ['Animalia', 'Chordata', 'Mammalia'],
    occurrences: 2084284,
    commonName: { en: 'Red Fox', fr: 'Renard roux', es: 'Zorro rojo', tr: 'Kızıl Tilki', de: 'Rotfuchs', it: 'Volpe rossa', pt: 'Raposa-vermelha' },
    photo: { by: 'Terry Brunholtz', observation: 327531235 },
  },
  {
    slug: 'apis-mellifera',
    scientificName: 'Apis mellifera',
    gbifKey: 1341976,
    taxonomy: ['Animalia', 'Arthropoda', 'Insecta'],
    occurrences: 1348028,
    commonName: { en: 'Western Honey Bee', fr: 'Abeille domestique', es: 'Abeja melífera europea', tr: 'Bal arısı', de: 'Westliche Honigbiene', it: 'Ape europea', pt: 'Abelha-do-mel' },
    photo: { by: 'Richard Fuller', observation: 267774084 },
  },
  {
    slug: 'salamandra-salamandra',
    scientificName: 'Salamandra salamandra',
    gbifKey: 2431776,
    taxonomy: ['Animalia', 'Chordata', 'Amphibia'],
    occurrences: 261145,
    commonName: { en: 'Fire Salamander', fr: 'Salamandre tachetée', es: 'Salamandra común', tr: 'Benekli Semender', de: 'Feuersalamander', it: 'Salamandra pezzata', pt: 'Salamandra-de-pintas-amarelas' },
    photo: { by: 'Harukano', observation: 271825146 },
  },
  {
    slug: 'sciurus-vulgaris',
    scientificName: 'Sciurus vulgaris',
    gbifKey: 8211070,
    taxonomy: ['Animalia', 'Chordata', 'Mammalia'],
    occurrences: 1039714,
    commonName: { en: 'Eurasian Red Squirrel', fr: 'Écureuil roux', es: 'Ardilla roja', tr: 'Kızıl Sincap', de: 'Eurasisches Eichhörnchen', it: 'Scoiattolo rosso', pt: 'Esquilo-vermelho' },
    photo: { by: 'Murielle Desrois', observation: 38095132 },
  },
  {
    slug: 'alcedo-atthis',
    scientificName: 'Alcedo atthis',
    gbifKey: 2475532,
    taxonomy: ['Animalia', 'Chordata', 'Aves'],
    occurrences: 2686484,
    commonName: { en: 'Common Kingfisher', fr: "Martin-pêcheur d'Europe", es: 'Martín pescador euroasiático', tr: 'Yalıçapkını', de: 'Eisvogel', it: 'Martin pescatore comune', pt: 'Guarda-rios' },
    photo: { by: 'Wouter Koch', observation: 3614281 },
  },
]
