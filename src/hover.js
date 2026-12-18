import { POI_KINDS } from './layers.js';

// Tier 2: hover metadata. One tooltip follows the cursor and describes the top feature under it.
// Order = priority when features overlap (points first, areas last).
const HOVER_LAYERS = [
  ...Object.keys(POI_KINDS).map((k) => `orion-poi-${k}`),
  'orion-roads-line',
  'orion-3d-buildings',
  'orion-zonas-fill',
  'orion-municipios-fill',
];

const ROAD_CLASS = { motorway: 'Motorway', trunk: 'Trunk road', primary: 'Primary road', secondary: 'Secondary road', tertiary: 'Tertiary road' };
const GENERIC_TYPES = new Set(['school', 'hospital', 'shopping_mall', 'college_university']);

function describe(f) {
  const p = f.properties;
  const layer = f.layer.id;
  if (layer.startsWith('orion-poi-')) {
    const subtype = GENERIC_TYPES.has(p.type) ? null : p.type?.replaceAll('_', ' ');
    return {
      title: p.name || 'Sin nombre',
      lines: [
        [POI_KINDS[p.kind]?.label, subtype].filter(Boolean).join(' · '),
        p.municipio,
        p.confidence != null ? `Confidence ${Math.round(p.confidence * 100)}%` : null,
      ],
    };
  }
  if (layer === 'orion-roads-line') return { title: p.name || 'Unnamed road', lines: [ROAD_CLASS[p.class] ?? p.class] };
  if (layer === 'orion-3d-buildings') {
    const h = Number(p.render_height);
    const base = Number(p.render_min_height) || 0;
    const height = Number.isFinite(h) && h > 0 ? h - base : null;
    return {
      title: p.name || 'Building',
      lines: [
        height ? `Height ~${Math.round(height)} m (≈${Math.max(1, Math.round(height / 3))} floors)` : 'Height not mapped',
        'OpenStreetMap footprint',
      ],
    };
  }
  if (layer === 'orion-zonas-fill') return { title: p.name, lines: [p.municipio] };
  if (layer === 'orion-municipios-fill') return { title: p.name, lines: ['Municipio'] };
  return null;
}

export function initHover(map, isEnabled) {
  const tip = document.createElement('div');
  tip.id = 'hover-tip';
  tip.hidden = true;
  map.getContainer().append(tip);

  const hide = () => (tip.hidden = true);

  map.on('mousemove', (e) => {
    if (!isEnabled()) return hide();
    const layers = HOVER_LAYERS.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none');
    if (!layers.length) return hide();
    const hits = map.queryRenderedFeatures(e.point, { layers });
    if (!hits.length) return hide();
    hits.sort((a, b) => HOVER_LAYERS.indexOf(a.layer.id) - HOVER_LAYERS.indexOf(b.layer.id));
    const info = describe(hits[0]);
    if (!info) return hide();

    const title = document.createElement('strong');
    title.textContent = info.title;
    tip.replaceChildren(title);
    for (const line of info.lines.filter(Boolean)) {
      const div = document.createElement('div');
      div.className = 'muted';
      div.textContent = line;
      tip.append(div);
    }
    tip.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
    tip.hidden = false;
  });
  map.getCanvas().addEventListener('mouseleave', hide);
  map.on('movestart', hide);
}
