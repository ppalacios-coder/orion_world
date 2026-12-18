import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { METRO_BOUNDS } from './config.js';
import { resolveStyle, set3DBuildings } from './basemap.js';
import { initSearch } from './search.js';
import { POI_KINDS, initLayerInteractions, restoreLayers, setLayer } from './layers.js';
import { setTerrain } from './terrain.js';
import { initHover } from './hover.js';
import { initLegendToggle } from './legend-toggle.js';
import { initFeedsPanel, restoreFeeds } from './feeds.js';
import { CLEARANCE, MAX_TIER, allowed } from './tiers.js';

// MapLibre v6 ships its worker as a separate module; point it at the bundled copy.
maplibregl.setWorkerUrl(workerUrl);

initLegendToggle();

const map = new maplibregl.Map({
  container: 'map',
  style: await resolveStyle('streets'),
  bounds: METRO_BOUNDS,
  fitBoundsOptions: { padding: 20 },
  maxPitch: 70,
  hash: true, // shareable URLs: #zoom/lat/lng/bearing/pitch
});
window.orionMap = map;

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true }), 'bottom-right');
map.addControl(new maplibregl.FullscreenControl(), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

// Tiers: drop panel groups above this view's clearance (?tier=N). View-level only, see tiers.js.
document.querySelectorAll('.tier').forEach((el) => {
  if (Number(el.dataset.tier) > CLEARANCE) el.remove();
});
if (CLEARANCE < MAX_TIER) document.getElementById('clearance').textContent = `Tier ${CLEARANCE} view`;

const toggleTerrain = document.getElementById('toggle-terrain');
const toggle3d = document.getElementById('toggle-3d'); // null when Tier 2 is hidden
const toggleHover = document.getElementById('toggle-hover');
const terrainOn = () => toggleTerrain.checked;
const buildingsOn = () => allowed('buildings3d') && !!toggle3d?.checked;

// Tilt when something 3D turns on; flatten only when nothing 3D is left.
function updatePitch(turnedOn) {
  if (turnedOn && map.getPitch() < 30) map.easeTo({ pitch: 55, duration: 800 });
  else if (!terrainOn() && !buildingsOn()) map.easeTo({ pitch: 0, duration: 800 });
}

// Tier 1: base map switcher. A style swap drops custom sources/layers, so re-apply every tier after it.
document.querySelectorAll('input[name="basemap"]').forEach((el) =>
  el.addEventListener('change', async () => {
    map.setStyle(await resolveStyle(el.value));
    map.once('style.load', () => {
      setTerrain(map, terrainOn());
      if (allowed('buildings3d')) set3DBuildings(map, buildingsOn());
      restoreLayers(map);
      restoreFeeds(map);
    });
  }),
);
toggleTerrain.addEventListener('change', () => {
  setTerrain(map, terrainOn());
  updatePitch(terrainOn());
});

// Tier 2: static layers. POI checkboxes are generated from POI_KINDS so the legend matches the map.
const poiBox = document.getElementById('poi-toggles');
if (poiBox) {
  for (const [kind, { label, color }] of Object.entries(POI_KINDS)) {
    const row = document.createElement('label');
    row.innerHTML = `<input type="checkbox" data-layer="poi-${kind}" /> <span class="swatch dot" style="background:${color}"></span> ${label}`;
    poiBox.append(row);
  }
}
const layerInputs = document.querySelectorAll('input[data-layer]');
layerInputs.forEach((el) => el.addEventListener('change', () => setLayer(map, el.dataset.layer, el.checked)));
toggle3d?.addEventListener('change', () => {
  set3DBuildings(map, buildingsOn());
  updatePitch(buildingsOn());
});

// Tier 3: live feeds (see feed-sources.js).
const feedBox = document.getElementById('feed-toggles');
if (feedBox) initFeedsPanel(map, feedBox);

map.on('load', () => {
  if (allowed('buildings3d')) set3DBuildings(map, false);
  layerInputs.forEach((el) => el.checked && setLayer(map, el.dataset.layer, true));
  if (allowed('municipios')) initLayerInteractions(map);
  if (allowed('hover')) initHover(map, () => toggleHover.checked);
});

document.getElementById('reset-view').addEventListener('click', () =>
  map.fitBounds(METRO_BOUNDS, { padding: 20, pitch: 0, bearing: 0 }),
);

// Cursor coordinates (handy for checking parcels and addresses).
const coords = document.getElementById('coords');
map.on('mousemove', (e) => {
  coords.textContent = `${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)} · z${map.getZoom().toFixed(1)}`;
});

initSearch(map);
