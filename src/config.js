// Guatemala City metro area: Guatemala, Mixco, Villa Nueva, Santa Catarina Pinula,
// San Miguel Petapa, Chinautla, Fraijanes and surroundings.
export const METRO_BOUNDS = [
  [-90.75, 14.45], // south-west
  [-90.35, 14.78], // north-east
];
export const CITY_CENTER = [-90.5133, 14.6349];

export const BASEMAPS = {
  streets: { type: 'style', url: 'https://tiles.openfreemap.org/styles/liberty' },
  light: { type: 'style', url: 'https://tiles.openfreemap.org/styles/positron' },
  satellite: {
    type: 'raster',
    // Esri World Imagery. Free for development/non-commercial use; commercial use
    // needs an ArcGIS account. Swap before going to production.
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    labelsStyle: 'https://tiles.openfreemap.org/styles/liberty',
  },
};

// Photon (OpenStreetMap-based geocoder), biased to the metro area.
export const GEOCODER_URL = 'https://photon.komoot.io/api/';

// Fallback geocoder. Usage policy: max 1 request/second, no bulk use.
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
