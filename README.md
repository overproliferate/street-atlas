# Street Atlas

Private interactive 3D / street-level map for public places, coordinates, and personal pins.

## Features

- MapLibre GL JS map with street-level zoom, 3D pitch, and bearing rotation
- Free basemaps: OpenFreeMap Liberty, Esri satellite, OpenFreeMap Dark, Carto Voyager
- Search by public address or `lat, lng`
- Local pins with categories, notes, filters, and CSV/JSON import-export
- Distance measurement and a live coordinate HUD

Pins stay in this browser's `localStorage`. Search-on-submit uses OpenStreetMap Nominatim. Typeahead suggestions use Photon, which is built for OSM autocomplete.

## Develop

```bash
npm install
npm run dev
```

## Attribution

Map data © OpenStreetMap contributors. Vector tiles © OpenFreeMap / OpenMapTiles. Satellite imagery © Esri. Light basemap © CARTO.
