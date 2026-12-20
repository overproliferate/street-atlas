# Street Atlas

Interactive 3D / street-level map for public places, routes, calendar stops, shops, inner-circle requests, fuel estimates, and agent-checked locations.

## Features

- MapLibre GL JS map with street-level zoom, 3D pitch, and bearing rotation
- Free basemaps: OpenFreeMap Liberty, Esri satellite, OpenFreeMap Dark, Carto Voyager
- Search by public address or `lat, lng`
- Local pins with categories, notes, filters, and CSV/JSON import-export
- Driving and walking routes through the public OSRM service
- Browser-local calendar events and `.ics` import, with Personal / Business scope
- Shop Finder with a Checked toggle
- Passed / Failed / To-Do / Done badges and agent filters
- Inner Circle requests, including the shareable `/request` form
- Live browser GPS with a nearby list
- Private device tracking for OwnTracks and Traccar clients
- Shopping / errand cards on every location
- All | Personal | Business scope toggle across pins, items, calendar, shops, and requests
- Fuel & Gas Estimator with tank tracking, nearby stations, logged prices, trip fuel cost, and trip analytics
- Default vehicle profile: 2008 Lexus ES 350, 18.5 gal tank, 22.9 MPG combined (19 city / 27 highway), Premium Unleaded 91–93 octane. Every field stays editable.

Pins, calendar events, shop checks, and local trip logs stay in this browser's `localStorage`. Shared map items, device pings, fuel profile/prices, and trips use the app database. Search-on-submit uses OpenStreetMap Nominatim. Typeahead suggestions use Photon.

## Item API

The signed-in map can read and update shared items. Agent reads and writes use `STREET_ATLAS_API_KEY` with `Authorization: Bearer <token>` or `X-API-Key`.

- `GET /api/items`
- `POST /api/items`
- `PATCH /api/items/:id`
- `DELETE /api/items/:id`

Item JSON:

```json
{
  "id": "string",
  "type": "task | inner_circle | calendar | shop | pin",
  "title": "string",
  "address": "string",
  "lat": 27.8006,
  "lng": -97.3964,
  "status": "todo | passed | failed | done | unchecked",
  "statusReason": "string",
  "requestedBy": "string",
  "addedByAgent": "string",
  "itemsToGetOrDo": "string",
  "dueDate": "ISO date or datetime",
  "notes": "string",
  "tags": ["string"],
  "scope": "personal | business",
  "businessTag": "string",
  "shoppingItems": [],
  "createdAt": "ISO datetime",
  "updatedAt": "ISO datetime"
}
```

If the API key is not configured, the map still works with local storage and the in-app board.

## Fuel and trips

`GET/PUT /api/fuel`, `GET/POST /api/fuel/prices`, and `GET/POST /api/trips` require the same key. Nearby station search is `GET /api/fuel/stations?lat=&lng=&radius=`.

Fuel profile JSON includes `vehicleName`, `tankCapacity`, `avgMpg`, `cityMpg`, `highwayMpg`, `fuelGrade`, `octaneMin`, `octaneMax`, `tankPercent`, `gallonsOverride`, and `mpgOverride`.

Station prices are never invented. If no price has been logged, the UI shows **Price not yet logged**.

Trip JSON:

```json
{
  "id": "string",
  "date": "ISO datetime",
  "destinationId": "string",
  "destinationName": "string",
  "originName": "string",
  "distanceMiles": 0,
  "durationMinutes": 0,
  "gallonsUsed": 0,
  "gasPricePerGallon": 0,
  "gasCostUsd": 0,
  "roundTrip": false,
  "scope": "personal | business",
  "businessTag": "string"
}
```

## Device tracking

`GET /api/devices` and `POST`/`GET /api/devices/ping` require the same key. Mobile trackers may also send `?key=`. The setup panel shows endpoint formats with a placeholder, never the secret itself.

OwnTracks HTTP JSON and Traccar OsmAnd query params (`id`, `lat`, `lon`, `bearing`, `speed`, `batt`, `timestamp`) are accepted.

## Develop

```bash
npm install
npm run dev
```

## Attribution

Map data © OpenStreetMap contributors. Vector tiles © OpenFreeMap / OpenMapTiles. Satellite imagery © Esri. Light basemap © CARTO. Routing © OSRM / OpenStreetMap.
