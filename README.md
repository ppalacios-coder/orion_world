# Orion World

Web map for real-estate analysis of Guatemala City and its metro area
(Mixco, Villa Nueva, Santa Catarina Pinula, San Miguel Petapa, Chinautla, Fraijanes),
built on an open stack.

**Live:** https://ppalacios-coder.github.io/orion_world/ (deployed from `main`)

## Stack

| Piece | Choice | Notes |
|---|---|---|
| Map engine | [MapLibre GL JS](https://maplibre.org/) v6 | Open-source, WebGL vector maps |
| Basemaps | [OpenFreeMap](https://openfreemap.org/) (Liberty, Positron) | OpenStreetMap data, no API key |
| Satellite | Esri World Imagery | Fine for development; commercial use needs an ArcGIS account or another imagery source |
| Search | [Photon](https://photon.komoot.io/) | OSM geocoder, biased to the metro area |
| Data layers | [Overture Maps](https://overturemaps.org/) release 2026-12-16.0 | Boundaries and roads from OpenStreetMap (ODbL); places CDLA-Permissive-2.0 |
| Build | Vite | Static output in `dist/` |
| Hosting | GitHub Pages | `.github/workflows/deploy.yml` |

## Features (step 1)

- Opens framed on the Guatemala City metro area
- Streets / Light / Satellite base maps
- 3D building extrusions (tilts the map)
- Place search with results biased to the metro area
- Shareable URLs (`#zoom/lat/lng/bearing/pitch`)
- Cursor coordinates, scale bar, geolocation, fullscreen

## Data layers (step 2)

Static GeoJSON in `public/data/`, each fetched only when its toggle is first turned on
(about 25 KB gzipped at startup for municipios + zonas, about 210 KB with everything on).

| File | Content | Features |
|---|---|---|
| `municipios.geojson` | Municipios of Guatemala department that touch the metro bbox | 16 |
| `zonas.geojson` | Zonas of Ciudad de Guatemala and Villa Nueva | 34 |
| `roads.geojson` | Trunk, primary, secondary and tertiary roads, merged by name | 555 |
| `pois.geojson` | Schools, universities, hospitals, malls, transit stations (confidence ≥ 0.5) | 2,230 |

Rebuild with the latest data:

```bash
pip install pyarrow shapely
python scripts/build_layers.py   # reads Overture's public S3 bucket, no key needed
```

Known gaps: Overture has no zone polygons for Mixco and other municipios, and its
transit coverage is thin (31 stations, a few Transmetro stops). A full Transmetro / bus
network from OpenStreetMap is a candidate for step 3.

## Tiers

Every layer belongs to one tier, defined in `src/tiers.js`; the layer panel shows them as three groups.

| Tier | Content |
|---|---|
| 1 Base map | Streets / Light / Satellite, 3D terrain (AWS Terrain Tiles, SRTM) |
| 2 Static data | Municipios, zonas, roads, places, 3D buildings (OpenFreeMap/OSM), hover metadata |
| 3 Live feeds | Weather & rain, earthquakes, active volcanoes, air quality (`src/feed-sources.js`) |

`?tier=N` limits a view to tiers 1..N (e.g. `?tier=1` for home active-works spotting, `?tier=3` or no parameter for CityLab).
**This is view-level filtering only.** The site and `public/data/*.geojson` are public; real clearance needs authentication (step 4).

## Live feeds (Tier 3)

All fetched straight from the browser: free, no API key, CORS-enabled. Polling pauses while the tab is hidden.

| Feed | Source | Refresh |
|---|---|---|
| Weather & rain now | [Open-Meteo](https://open-meteo.com) forecast API, 4 x 3 grid over the metro | 10 min |
| Earthquakes (30 days) | [USGS](https://earthquake.usgs.gov/fdsnws/event/1/) FDSN, M2.5+, Guatemala and borders | 5 min |
| Active volcanoes | [NASA EONET](https://eonet.gsfc.nasa.gov) open volcano events | 30 min |
| Air quality (model) | [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) air quality (Copernicus CAMS, ~40 km) | 30 min |

To add one, register it in `src/feed-sources.js` and list `feed-<id>` in `src/tiers.js`.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs dist/
```

## Roadmap

1. ~~Base map and scaffold~~
2. ~~Static GIS layers: municipal and zone boundaries, roads, POIs~~
3. ~~Live / refreshing open data feeds~~
4. Inspect popups, filtering, styling, hosting and access control
