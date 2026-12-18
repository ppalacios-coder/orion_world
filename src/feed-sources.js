import * as maplibregl from 'maplibre-gl';
import { METRO_BOUNDS } from './config.js';

// Tier 3 live feeds. Every source here is free, needs no API key and sends CORS headers,
// so it is fetched straight from the browser on the static site (no backend, no secrets).
//
//   quakes     USGS earthquake catalogue (FDSN event API)         refresh 5 min
//   weather    Open-Meteo forecast API, current conditions grid   refresh 10 min
//   air        Open-Meteo air quality API (CAMS model)            refresh 30 min
//   volcanoes  NASA EONET open volcano events                     refresh 30 min

const FONT = ['Noto Sans Bold'];
const TIMEOUT_MS = 15_000;
const TZ = 'America/Guatemala';

async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const fc = (features) => ({ type: 'FeatureCollection', features });
const point = (lng, lat, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties });
const fmtTime = (ms) =>
  new Date(ms).toLocaleString([], { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Evenly spaced sample points inside the metro bounds (cols x rows), inset from the edges. */
function grid(cols, rows) {
  const [[w, s], [e, n]] = METRO_BOUNDS;
  const pts = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      pts.push([w + ((c + 0.5) * (e - w)) / cols, s + ((r + 0.5) * (n - s)) / rows]);
  return pts;
}

// Popup content is built with DOM nodes, never innerHTML: feed text comes from third parties.
function popupBody(title, rows, link) {
  const el = document.createElement('div');
  const t = document.createElement('strong');
  t.textContent = title;
  el.append(t);
  for (const row of rows.filter(Boolean)) {
    const d = document.createElement('div');
    d.className = 'muted';
    d.textContent = row;
    el.append(d);
  }
  if (link && /^https:\/\//.test(link.href)) {
    const a = document.createElement('a');
    a.href = link.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = link.text;
    el.append(a);
  }
  return el;
}

/**
 * GeoJSON polling feed: one source, a few layers, a click popup.
 * load() returns { data, summary }; popup(props, feature) returns a DOM node.
 */
function geojsonFeed({ id, layers, load, popup, attribution, ...rest }) {
  const src = `orion-feed-${id}`;
  let data = fc([]);
  let handlers = false;
  const popupEl = new maplibregl.Popup({ closeButton: true, maxWidth: '280px' });
  const layerIds = layers.map((l) => `${src}-${l.id}`);

  function add(map) {
    if (!map.getSource(src)) map.addSource(src, { type: 'geojson', data, attribution });
    for (const l of layers) {
      const lid = `${src}-${l.id}`;
      if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'visible');
      else map.addLayer({ ...l, id: lid, source: src });
    }
    if (!handlers) {
      handlers = true;
      const clickLayer = layerIds[0];
      map.on('click', clickLayer, (e) => {
        const f = e.features[0];
        popupEl.setLngLat(f.geometry.coordinates).setDOMContent(popup(f.properties, f)).addTo(map);
      });
      map.on('mouseenter', clickLayer, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', clickLayer, () => (map.getCanvas().style.cursor = ''));
    }
  }

  return {
    id,
    ...rest,
    start: add,
    restore: add,
    async update(map) {
      const res = await load();
      data = res.data;
      map.getSource(src)?.setData(data);
      return res.summary;
    },
    stop(map) {
      popupEl.remove();
      for (const lid of layerIds) if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'none');
    },
  };
}

// ---------------------------------------------------------------- Earthquakes (USGS)
// Guatemala sits on three plates; the region (incl. borders with Mexico, El Salvador, Honduras) is
// one of the most active in the Americas. Last 30 days, M2.5+, bounding box around Guatemala.
const QUAKE_BBOX = { minlatitude: 12.5, maxlatitude: 18.5, minlongitude: -93.5, maxlongitude: -87.5 };
const DAY = 86_400_000;

const quakes = geojsonFeed({
  id: 'quakes',
  label: 'Earthquakes (30 days)',
  hint: 'USGS, M2.5+ in and around Guatemala, last 30 days. Refreshes every 5 minutes.',
  refreshMs: 5 * 60_000,
  attribution: 'Earthquakes: <a href="https://earthquake.usgs.gov" target="_blank">USGS</a>',
  legend: [['#b91c1c', '< 24 h'], ['#f97316', '< 7 days'], ['#facc15', 'older']],
  layers: [
    {
      id: 'circle',
      type: 'circle',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'mag'], 2.5, 4, 5, 12, 7, 26],
        'circle-color': ['step', ['get', 'ageH'], '#b91c1c', 24, '#f97316', 168, '#facc15'],
        'circle-opacity': 0.75,
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 1,
      },
    },
    {
      id: 'label',
      type: 'symbol',
      minzoom: 7,
      filter: ['>=', ['get', 'mag'], 4],
      layout: { 'text-field': ['concat', 'M', ['number-format', ['get', 'mag'], { 'max-fraction-digits': 1 }]], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.6] },
      paint: { 'text-color': '#7f1d1d', 'text-halo-color': '#fff', 'text-halo-width': 1.2 },
    },
  ],
  async load() {
    const q = new URLSearchParams({
      format: 'geojson',
      starttime: new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10),
      minmagnitude: '2.5',
      orderby: 'time-asc', // newest drawn last, on top
      ...QUAKE_BBOX,
    });
    const json = await getJSON(`https://earthquake.usgs.gov/fdsnws/event/1/query?${q}`);
    const now = Date.now();
    const features = json.features.map((f) => ({
      ...f,
      properties: {
        title: f.properties.title,
        mag: f.properties.mag ?? 0,
        time: f.properties.time,
        ageH: (now - f.properties.time) / 3_600_000,
        depth: f.geometry.coordinates[2],
        felt: f.properties.felt,
        url: f.properties.url,
      },
    }));
    const day = features.filter((f) => f.properties.ageH < 24).length;
    return { data: fc(features), summary: `${features.length} (${day} today)` };
  },
  popup: (p) =>
    popupBody(
      p.title,
      [
        fmtTime(p.time),
        `Depth ${Math.round(p.depth)} km`,
        p.felt ? `${p.felt} "felt it" reports` : null,
      ],
      { href: p.url, text: 'USGS event page' },
    ),
});

// ---------------------------------------------------------------- Weather now (Open-Meteo)
// Rain matters for real estate here: flash flooding, slope failures and road closures in the
// rainy season (May to October). 4 x 3 grid over the metro, current conditions + next 3 h.
const WMO = {
  0: 'Clear', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers', 95: 'Thunderstorm', 96: 'Thunderstorm, hail', 99: 'Thunderstorm, hail',
};
const WEATHER_PTS = grid(4, 3);

const weather = geojsonFeed({
  id: 'weather',
  label: 'Weather & rain now',
  hint: 'Open-Meteo forecast models, current conditions on a 4 x 3 grid over the metro. Refreshes every 10 minutes.',
  refreshMs: 10 * 60_000,
  attribution: 'Weather: <a href="https://open-meteo.com" target="_blank">Open-Meteo</a>',
  legend: [['#cbd5e1', 'dry'], ['#60a5fa', 'rain'], ['#1d4ed8', 'heavy rain'], ['#7c3aed', 'storm']],
  layers: [
    {
      id: 'circle',
      type: 'circle',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 9, 13, 14],
        'circle-color': ['case', ['>=', ['get', 'code'], 95], '#7c3aed', ['>=', ['get', 'precip'], 4], '#1d4ed8', ['>', ['get', 'precip'], 0], '#60a5fa', '#cbd5e1'],
        'circle-opacity': 0.85,
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 1.5,
      },
    },
    {
      id: 'label',
      type: 'symbol',
      minzoom: 9.5, // grid labels collide when zoomed out to the whole country
      layout: {
        'text-field': ['concat', ['to-string', ['round', ['get', 'temp']]], '°  ', ['to-string', ['get', 'prob']], '%'],
        'text-font': FONT,
        'text-size': 12,
        'text-offset': [0, 1.7],
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#0f172a', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
    },
  ],
  async load() {
    const q = new URLSearchParams({
      latitude: WEATHER_PTS.map((p) => p[1].toFixed(3)).join(','),
      longitude: WEATHER_PTS.map((p) => p[0].toFixed(3)).join(','),
      current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m',
      hourly: 'precipitation_probability,precipitation',
      forecast_hours: '3',
      timezone: TZ,
    });
    const json = await getJSON(`https://api.open-meteo.com/v1/forecast?${q}`);
    const list = Array.isArray(json) ? json : [json];
    const features = list.map((d, i) => {
      const c = d.current;
      return point(WEATHER_PTS[i][0], WEATHER_PTS[i][1], {
        temp: c.temperature_2m,
        feels: c.apparent_temperature,
        rh: c.relative_humidity_2m,
        precip: c.precipitation,
        code: c.weather_code,
        wind: c.wind_speed_10m,
        gust: c.wind_gusts_10m,
        prob: Math.max(0, ...(d.hourly.precipitation_probability ?? []).map((v) => v ?? 0)),
        next3: (d.hourly.precipitation ?? []).reduce((a, v) => a + (v ?? 0), 0),
        time: c.time,
      });
    });
    const raining = features.filter((f) => f.properties.precip > 0).length;
    return { data: fc(features), summary: raining ? `rain at ${raining}/${features.length}` : 'dry' };
  },
  popup: (p) =>
    popupBody(
      `${WMO[p.code] ?? `Code ${p.code}`}, ${Math.round(p.temp)} °C`,
      [
        `Feels like ${Math.round(p.feels)} °C · humidity ${p.rh}%`,
        `Rain now ${p.precip} mm · next 3 h ${p.next3.toFixed(1)} mm (max ${p.prob}% chance)`,
        `Wind ${Math.round(p.wind)} km/h, gusts ${Math.round(p.gust)} km/h`,
        `Model time ${p.time.replace('T', ' ')} (Guatemala)`,
      ],
      { href: 'https://open-meteo.com', text: 'Open-Meteo' },
    ),
});

// ---------------------------------------------------------------- Air quality (Open-Meteo / CAMS)
// Model estimate (Copernicus CAMS, ~40 km global grid), not ground sensors: Guatemala City has
// no open, keyless sensor feed. Good for regional haze, volcanic and dry-season burning episodes.
const AQ_PTS = [[-90.55, 14.615], ...grid(2, 2)];
const AQI_BANDS = [[50, '#16a34a', 'good'], [100, '#eab308', 'moderate'], [150, '#f97316', 'sensitive'], [200, '#dc2626', 'unhealthy'], [300, '#7e22ce', 'very unhealthy'], [Infinity, '#7f1d1d', 'hazardous']];
const aqiBand = (v) => AQI_BANDS.find(([max]) => v <= max);

const air = geojsonFeed({
  id: 'air',
  label: 'Air quality (model)',
  hint: 'Open-Meteo air quality (Copernicus CAMS model), US AQI. Regional estimate, not street-level sensors. Refreshes every 30 minutes.',
  refreshMs: 30 * 60_000,
  attribution: 'Air quality: <a href="https://open-meteo.com" target="_blank">Open-Meteo</a>, Copernicus CAMS',
  legend: AQI_BANDS.slice(0, 4).map(([, color, label]) => [color, label]),
  layers: [
    {
      id: 'circle',
      type: 'circle',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 14, 13, 22],
        'circle-color': ['step', ['get', 'aqi'], ...AQI_BANDS.slice(0, -1).flatMap(([max, color]) => [color, max + 1]), AQI_BANDS.at(-1)[1]],
        'circle-opacity': 0.55,
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 1.5,
      },
    },
    {
      id: 'label',
      type: 'symbol',
      minzoom: 9.5,
      layout: { 'text-field': ['concat', 'AQI ', ['to-string', ['get', 'aqi']]], 'text-font': FONT, 'text-size': 11, 'text-allow-overlap': true },
      paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
    },
  ],
  async load() {
    const q = new URLSearchParams({
      latitude: AQ_PTS.map((p) => p[1].toFixed(3)).join(','),
      longitude: AQ_PTS.map((p) => p[0].toFixed(3)).join(','),
      current: 'us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide',
      timezone: TZ,
    });
    const json = await getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}`);
    const list = Array.isArray(json) ? json : [json];
    const features = list.map((d, i) =>
      point(AQ_PTS[i][0], AQ_PTS[i][1], {
        aqi: Math.round(d.current.us_aqi ?? 0),
        pm25: d.current.pm2_5,
        pm10: d.current.pm10,
        o3: d.current.ozone,
        no2: d.current.nitrogen_dioxide,
        time: d.current.time,
      }),
    );
    const worst = Math.max(...features.map((f) => f.properties.aqi));
    return { data: fc(features), summary: `AQI up to ${worst}` };
  },
  popup: (p) =>
    popupBody(
      `US AQI ${p.aqi} (${aqiBand(p.aqi)[2]})`,
      [
        `PM2.5 ${p.pm25} µg/m³ · PM10 ${p.pm10} µg/m³`,
        `Ozone ${p.o3} µg/m³ · NO₂ ${p.no2} µg/m³`,
        `Model estimate (CAMS, ~40 km grid), ${p.time.replace('T', ' ')}`,
      ],
      { href: 'https://open-meteo.com/en/docs/air-quality-api', text: 'About this data' },
    ),
});

// ---------------------------------------------------------------- Active volcanoes (NASA EONET)
// Fuego, Pacaya and Agua sit 25 to 45 km from the city; ash fall closes La Aurora airport and
// affects the south-west of the metro. EONET lists volcanoes currently flagged as active.
const volcanoes = geojsonFeed({
  id: 'volcanoes',
  label: 'Active volcanoes',
  hint: 'NASA EONET open volcano events in Guatemala (from Smithsonian GVP and partners). Refreshes every 30 minutes.',
  refreshMs: 30 * 60_000,
  attribution: 'Volcanoes: <a href="https://eonet.gsfc.nasa.gov" target="_blank">NASA EONET</a>',
  layers: [
    {
      id: 'circle',
      type: 'circle',
      paint: { 'circle-radius': 9, 'circle-color': '#9a3412', 'circle-stroke-color': '#fde68a', 'circle-stroke-width': 2.5 },
    },
    {
      id: 'label',
      type: 'symbol',
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12, 'text-offset': [0, 1.5], 'text-anchor': 'top' },
      paint: { 'text-color': '#7c2d12', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
    },
  ],
  async load() {
    const q = new URLSearchParams({ category: 'volcanoes', status: 'open', bbox: '-92.5,18,-88,13.5' });
    const json = await getJSON(`https://eonet.gsfc.nasa.gov/api/v3/events?${q}`);
    const features = json.events
      .map((ev) => {
        const g = ev.geometry.at(-1);
        if (g?.type !== 'Point') return null;
        return point(g.coordinates[0], g.coordinates[1], {
          name: ev.title.replace(/ Volcano.*$/, ''),
          title: ev.title,
          date: g.date,
          source: ev.sources?.[0]?.url ?? '',
          sourceId: ev.sources?.[0]?.id ?? '',
        });
      })
      .filter(Boolean);
    return { data: fc(features), summary: `${features.length} active` };
  },
  popup: (p) =>
    popupBody(p.title, [`Flagged active since ${new Date(p.date).toLocaleDateString([], { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })}`, p.sourceId ? `Source: ${p.sourceId}` : null], {
      href: p.source,
      text: 'Source report',
    }),
});

export const FEEDS = [weather, quakes, volcanoes, air];
