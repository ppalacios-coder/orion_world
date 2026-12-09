import { BASEMAPS } from './config.js';

/** Build a satellite style: Esri imagery with OpenFreeMap labels and roads on top. */
async function satelliteStyle() {
  const cfg = BASEMAPS.satellite;
  const labels = await fetch(cfg.labelsStyle).then((r) => r.json());
  const keep = labels.layers.filter(
    (l) => l.type === 'symbol' || (l.type === 'line' && /^(road|highway|bridge|tunnel)/.test(l.id)),
  );
  return {
    ...labels,
    sources: {
      ...labels.sources,
      imagery: { type: 'raster', tiles: cfg.tiles, tileSize: 256, maxzoom: 19, attribution: cfg.attribution },
    },
    layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }, ...keep],
  };
}

export async function resolveStyle(name) {
  const cfg = BASEMAPS[name];
  if (cfg.type === 'style') return cfg.url;
  return satelliteStyle();
}

/** Toggle 3D building extrusions. Adds a fill-extrusion layer if the style has none. */
export function set3DBuildings(map, on) {
  const style = map.getStyle();
  if (!style) return;
  const vector = Object.entries(style.sources).find(([, s]) => s.type === 'vector');
  if (!vector) return;
  if (!map.getLayer('orion-3d-buildings')) {
    const firstSymbol = style.layers.find((l) => l.type === 'symbol')?.id;
    map.addLayer(
      {
        id: 'orion-3d-buildings',
        type: 'fill-extrusion',
        source: vector[0],
        'source-layer': 'building',
        minzoom: 14,
        paint: {
          'fill-extrusion-color': '#d6d2c8',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.85,
        },
      },
      firstSymbol,
    );
  }
  map.setLayoutProperty('orion-3d-buildings', 'visibility', on ? 'visible' : 'none');
  // Hide the style's own 3D layer to avoid double extrusions.
  for (const l of style.layers) {
    if (l.type === 'fill-extrusion' && l.id !== 'orion-3d-buildings') {
      map.setLayoutProperty(l.id, 'visibility', 'none');
    }
  }
  map.easeTo({ pitch: on ? 55 : 0, duration: 800 });
}
