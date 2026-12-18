// Tier 1: 3D terrain from open elevation data.
// AWS Terrain Tiles (Mapzen "terrarium" encoding, SRTM-based, ~30 m in Guatemala).
// Public bucket on the AWS Open Data registry, CORS enabled, no key.
const DEM_SOURCE = 'orion-dem';
const DEM = {
  type: 'raster-dem',
  tiles: ['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 15,
  attribution: 'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank">AWS Terrain Tiles</a> (SRTM, Mapzen)',
};
const EXAGGERATION = 1.5; // the valley is subtle at 1.0; 1.5 makes ridges readable without distortion

/** Turn 3D terrain (relief + hillshade) on or off. Safe to call after every style swap. */
export function setTerrain(map, on) {
  if (!map.getStyle()) return;
  if (on) {
    if (!map.getSource(DEM_SOURCE)) map.addSource(DEM_SOURCE, DEM);
    if (!map.getLayer('orion-hillshade')) {
      // Under roads, labels and data layers: insert above the last fill/raster background layer.
      const firstLine = map.getStyle().layers.find((l) => l.type === 'line' || l.type === 'symbol')?.id;
      map.addLayer(
        {
          id: 'orion-hillshade',
          type: 'hillshade',
          source: DEM_SOURCE,
          paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#473b24' },
        },
        firstLine,
      );
    }
    map.setTerrain({ source: DEM_SOURCE, exaggeration: EXAGGERATION });
    if (map.getPitch() < 30) map.easeTo({ pitch: 60, duration: 800 });
  } else {
    map.setTerrain(null);
    if (map.getLayer('orion-hillshade')) map.removeLayer('orion-hillshade');
  }
}
