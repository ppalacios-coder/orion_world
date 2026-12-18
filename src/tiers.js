// Map tiers. Single source of truth for which layer/feature belongs to which tier.
//
//   Tier 1  Base map      basemaps, 3D terrain
//   Tier 2  Static data   boundaries, roads, places, 3D buildings, hover metadata
//   Tier 3  Live feeds    weather, earthquakes, volcanoes, air quality (feed-sources.js)
//
// Clearance is cumulative: Tier N clearance sees tiers 1..N.
// Set it with ?tier=N in the URL (e.g. ?tier=1 for home active-works spotting, ?tier=3 for CityLab).
// No parameter = full view (Tier 3).
//
// IMPORTANT: this is view-level filtering only. The site is static and public, and every data file
// in public/data/ is downloadable by anyone with the URL. Real access control needs authentication
// in front of the data (step 4).
export const TIERS = {
  1: { label: 'Base map', items: ['basemap', 'terrain'] },
  2: {
    label: 'Static data',
    items: ['buildings3d', 'hover', 'municipios', 'zonas', 'roads', 'poi-school', 'poi-university', 'poi-hospital', 'poi-mall', 'poi-transit'],
  },
  3: { label: 'Live feeds', items: ['feeds', 'feed-weather', 'feed-quakes', 'feed-volcanoes', 'feed-air'] },
};
export const MAX_TIER = 3;

/** Tier of a layer/feature id, or MAX_TIER if unlisted (deny by default). */
export function tierOf(id) {
  for (const [tier, { items }] of Object.entries(TIERS)) if (items.includes(id)) return Number(tier);
  return MAX_TIER;
}

function readClearance() {
  const raw = new URLSearchParams(location.search).get('tier');
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isInteger(n) && n >= 1 && n <= MAX_TIER ? n : MAX_TIER;
}

export const CLEARANCE = readClearance();

export const allowed = (id) => tierOf(id) <= CLEARANCE;
