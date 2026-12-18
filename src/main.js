import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { METRO_BOUNDS } from './config.js';
import { resolveStyle, set3DBuildings } from './basemap.js';
import { initSearch } from './search.js';
import { POI_KINDS, initLayerInteractions, restoreLayers, setLayer } from './layers.js';

// MapLibre v6 ships its worker as a separate module; point it at the bundled copy.
maplibregl.setWorkerUrl(workerUrl);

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

const toggle3d = document.getElementById('toggle-3d');

// Base map switcher. Re-apply 3D after each style swap.
document.querySelectorAll('input[name="basemap"]').forEach((el) =>
  el.addEventListener('change', async () => {
    map.setStyle(await resolveStyle(el.value));
    map.once('style.load', () => {
      set3DBuildings(map, toggle3d.checked);
      restoreLayers(map);
    });
  }),
);
// Data layer toggles. POI checkboxes are generated from POI_KINDS so the legend matches the map.
const poiBox = document.getElementById('poi-toggles');
for (const [kind, { label, color }] of Object.entries(POI_KINDS)) {
  const row = document.createElement('label');
  row.innerHTML = `<input type="checkbox" data-layer="poi-${kind}" /> <span class="swatch dot" style="background:${color}"></span> ${label}`;
  poiBox.append(row);
}
const layerInputs = document.querySelectorAll('input[data-layer]');
layerInputs.forEach((el) => el.addEventListener('change', () => setLayer(map, el.dataset.layer, el.checked)));

map.on('load', () => {
  set3DBuildings(map, false);
  layerInputs.forEach((el) => el.checked && setLayer(map, el.dataset.layer, true));
  initLayerInteractions(map);
});
toggle3d.addEventListener('change', () => set3DBuildings(map, toggle3d.checked));

document.getElementById('reset-view').addEventListener('click', () =>
  map.fitBounds(METRO_BOUNDS, { padding: 20, pitch: 0, bearing: 0 }),
);

// Cursor coordinates (handy for checking parcels and addresses).
const coords = document.getElementById('coords');
map.on('mousemove', (e) => {
  coords.textContent = `${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)} · z${map.getZoom().toFixed(1)}`;
});

initSearch(map);
