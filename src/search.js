import * as maplibregl from 'maplibre-gl';
import { CITY_CENTER, GEOCODER_URL, METRO_BOUNDS } from './config.js';

const debounce = (fn, ms) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};

function label(p) {
  const name = p.name || p.street || '';
  const rest = [p.street && p.name ? p.street : null, p.district, p.city, p.state].filter(Boolean);
  return { name, detail: [...new Set(rest)].join(', ') };
}

export function initSearch(map) {
  const input = document.getElementById('search-input');
  const list = document.getElementById('search-results');
  const marker = new maplibregl.Marker({ color: '#c0392b' });
  let controller;

  const run = debounce(async (q) => {
    if (q.trim().length < 3) {
      list.hidden = true;
      return;
    }
    controller?.abort();
    controller = new AbortController();
    const [[w, s], [e, n]] = METRO_BOUNDS;
    const c = map.getCenter() ?? { lng: CITY_CENTER[0], lat: CITY_CENTER[1] };
    const url = `${GEOCODER_URL}?q=${encodeURIComponent(q)}&limit=6&lat=${c.lat}&lon=${c.lng}&bbox=${w - 0.3},${s - 0.3},${e + 0.3},${n + 0.3}`;
    try {
      const data = await fetch(url, { signal: controller.signal }).then((r) => r.json());
      list.innerHTML = '';
      if (!data.features?.length) {
        list.innerHTML = '<li class="muted">No results</li>';
      }
      for (const f of data.features ?? []) {
        const { name, detail } = label(f.properties);
        const li = document.createElement('li');
        li.innerHTML = `<strong></strong><span></span>`;
        li.querySelector('strong').textContent = name;
        li.querySelector('span').textContent = detail;
        li.addEventListener('click', () => {
          const [lng, lat] = f.geometry.coordinates;
          const ext = f.properties.extent; // [minLon, maxLat, maxLon, minLat]
          if (ext) map.fitBounds([[ext[0], ext[3]], [ext[2], ext[1]]], { padding: 60, maxZoom: 17 });
          else map.flyTo({ center: [lng, lat], zoom: 16 });
          marker.setLngLat([lng, lat]).addTo(map);
          list.hidden = true;
          input.value = name;
        });
        list.appendChild(li);
      }
      list.hidden = false;
    } catch (err) {
      if (err.name !== 'AbortError') {
        list.innerHTML = '<li class="muted">Search unavailable</li>';
        list.hidden = false;
      }
    }
  }, 300);

  input.addEventListener('input', () => run(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') list.querySelector('li:not(.muted)')?.click();
    if (e.key === 'Escape') list.hidden = true;
  });
}
