import * as maplibregl from 'maplibre-gl';
import { allowed } from './tiers.js';

// Static data layers built by scripts/build_layers.py into public/data/.
// Each file is fetched the first time its layer is turned on, so the initial load stays light.
const DATA_URL = (name) => `${import.meta.env.BASE_URL}data/${name}.geojson`;
const ATTRIBUTION = 'Layers: <a href="https://overturemaps.org" target="_blank">Overture Maps</a>, © OpenStreetMap contributors';
const FONT = ['Noto Sans Bold']; // available in the OpenFreeMap glyphs used by every base map

export const POI_KINDS = {
  school: { label: 'Schools', color: '#1f77b4' },
  university: { label: 'Universities', color: '#6a3d9a' },
  hospital: { label: 'Hospitals', color: '#d62728' },
  mall: { label: 'Malls', color: '#ff7f0e' },
  transit: { label: 'Transit stations', color: '#2ca02c' },
};

const ROAD_COLOR = ['match', ['get', 'class'], ['motorway', 'trunk'], '#c2410c', 'primary', '#ea580c', 'secondary', '#f59e0b', '#a3a3a3'];
const ROAD_WIDTH = (scale) => ['interpolate', ['linear'], ['zoom'], 10, ['*', scale, ['match', ['get', 'rank'], 1, 2.5, 2, 2, 3, 1.4, 0.8]], 16, ['*', scale, ['match', ['get', 'rank'], 1, 6, 2, 4.5, 3, 3, 2]]];

// group id -> { source file, layer specs }. Layer order in each list is draw order.
const GROUPS = {
  municipios: {
    source: 'municipios',
    layers: [
      // Transparent fill so the whole municipio area answers hover queries.
      { id: 'municipios-fill', type: 'fill', paint: { 'fill-color': '#000', 'fill-opacity': 0 } },
      { id: 'municipios-line', type: 'line', paint: { 'line-color': '#111', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 14, 2.5], 'line-dasharray': [3, 2] } },
      { id: 'municipios-label', type: 'symbol', top: true, maxzoom: 13,
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 13, 'text-transform': 'uppercase', 'text-letter-spacing': 0.08 },
        paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } },
    ],
  },
  zonas: {
    source: 'zonas',
    layers: [
      { id: 'zonas-fill', type: 'fill', paint: { 'fill-color': '#000', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.08, 0] } },
      { id: 'zonas-line', type: 'line', paint: { 'line-color': '#444', 'line-width': 1, 'line-opacity': 0.7 } },
      { id: 'zonas-label', type: 'symbol', top: true, minzoom: 11,
        layout: { 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 16] },
        paint: { 'text-color': '#333', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } },
    ],
  },
  roads: {
    source: 'roads',
    layers: [
      { id: 'roads-casing', type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': ROAD_WIDTH(1.6) } },
      { id: 'roads-line', type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROAD_COLOR, 'line-width': ROAD_WIDTH(1), 'line-opacity': 0.85 } },
    ],
  },
  ...Object.fromEntries(
    Object.entries(POI_KINDS).map(([kind, { color }]) => [
      `poi-${kind}`,
      {
        source: 'pois',
        layers: [
          { id: `poi-${kind}`, type: 'circle', top: true, filter: ['==', ['get', 'kind'], kind],
            paint: { 'circle-color': color, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 16, 7], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } },
        ],
      },
    ]),
  ),
};

const cache = {}; // source name -> Promise<GeoJSON>
const load = (name) => (cache[name] ??= fetch(DATA_URL(name)).then((r) => {
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
}));

const enabled = new Set();

async function addGroup(map, id) {
  const g = GROUPS[id];
  const data = await load(g.source);
  if (!enabled.has(id)) return; // toggled off while loading
  if (!map.getSource(g.source)) map.addSource(g.source, { type: 'geojson', data, attribution: ATTRIBUTION, generateId: true });
  const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol' && !l.id.startsWith('orion-'))?.id;
  for (const { top, ...spec } of g.layers) {
    const layerId = `orion-${spec.id}`;
    if (map.getLayer(layerId)) map.setLayoutProperty(layerId, 'visibility', 'visible');
    else map.addLayer({ ...spec, id: layerId, source: g.source }, top ? undefined : firstSymbol);
  }
}

function hideGroup(map, id) {
  for (const spec of GROUPS[id].layers) {
    const layerId = `orion-${spec.id}`;
    if (map.getLayer(layerId)) map.setLayoutProperty(layerId, 'visibility', 'none');
  }
}

export function setLayer(map, id, on) {
  if (on && !allowed(id)) return; // above this view's tier clearance
  if (on) {
    enabled.add(id);
    return addGroup(map, id).catch((e) => console.error('Layer failed to load', e));
  }
  enabled.delete(id);
  hideGroup(map, id);
}

/** Base map swaps drop custom layers; call after every style.load to restore the enabled ones in order. */
export async function restoreLayers(map) {
  for (const id of Object.keys(GROUPS)) if (enabled.has(id)) await addGroup(map, id);
}

// Overture types that only repeat the layer name; finer ones (private_school, bus_station) are shown.
const GENERIC_TYPES = new Set(['school', 'hospital', 'shopping_mall', 'college_university']);

export function initLayerInteractions(map) {
  const poiLayers = Object.keys(POI_KINDS).map((k) => `orion-poi-${k}`);
  const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '260px' });

  map.on('click', (e) => {
    const layers = poiLayers.filter((l) => map.getLayer(l));
    const f = layers.length ? map.queryRenderedFeatures(e.point, { layers })[0] : null;
    if (!f) return;
    const p = f.properties;
    const el = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = p.name || 'Sin nombre';
    const meta = document.createElement('div');
    meta.className = 'muted';
    const subtype = GENERIC_TYPES.has(p.type) ? null : p.type?.replaceAll('_', ' ');
    meta.textContent = [POI_KINDS[p.kind]?.label, subtype, p.municipio].filter(Boolean).join(' · ');
    el.append(title, meta);
    popup.setLngLat(f.geometry.coordinates).setDOMContent(el).addTo(map);
  });

  for (const l of poiLayers) {
    map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', l, () => (map.getCanvas().style.cursor = ''));
  }

  // Zone hover highlight (the tooltip itself lives in hover.js).
  let hovered = null;
  map.on('mousemove', 'orion-zonas-fill', (e) => {
    const f = e.features[0];
    if (hovered !== null) map.setFeatureState({ source: 'zonas', id: hovered }, { hover: false });
    hovered = f.id;
    map.setFeatureState({ source: 'zonas', id: hovered }, { hover: true });
  });
  map.on('mouseleave', 'orion-zonas-fill', () => {
    if (hovered !== null && map.getSource('zonas')) map.setFeatureState({ source: 'zonas', id: hovered }, { hover: false });
    hovered = null;
  });
}
