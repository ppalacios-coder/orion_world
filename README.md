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
| Build | Vite | Static output in `dist/` |
| Hosting | GitHub Pages | `.github/workflows/deploy.yml` |

## Features (step 1)

- Opens framed on the Guatemala City metro area
- Streets / Light / Satellite base maps
- 3D building extrusions (tilts the map)
- Place search with results biased to the metro area
- Shareable URLs (`#zoom/lat/lng/bearing/pitch`)
- Cursor coordinates, scale bar, geolocation, fullscreen

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs dist/
```

## Roadmap

1. ~~Base map and scaffold~~
2. Static GIS layers: municipal and zone boundaries, roads, POIs
3. Live / refreshing open data feeds
4. Inspect popups, filtering, styling, hosting and access control
