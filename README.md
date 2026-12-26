# Street Atlas

Interactive 3D / street-level map for public places, routes, calendar stops, shops, inner-circle requests, fuel estimates, and agent-checked locations.

## Features

- MapLibre GL JS map with street-level zoom, 3D pitch, and bearing rotation
- Free basemaps: OpenFreeMap Liberty, Esri satellite, OpenFreeMap Dark, Carto Voyager
- Search by public address or `lat, lng`
- Local pins with categories, notes, filters, and CSV/JSON import-export
- Driving and walking routes through the public OpenStreetMap OSRM car and foot routers, with spoken turn-by-turn, a Voice On/Off toggle, Repeat instruction, and screen wake lock
- Shop Finder EBT / Texas Benefits balance and Sam's Club bulk-meat pacing against meal prep
- Browser-local calendar events and `.ics` import, with Personal / Business scope
- Shop Finder with a Checked toggle
- Passed / Failed / To-Do / Done badges and agent filters
- Inner Circle requests, including the shareable `/request` form
- Live browser GPS with a nearby list
- Private device tracking for OwnTracks and Traccar clients
- Write-only OwnTracks ingest with a Pending / Approved / Revoked pairing allowlist
- GPS mileage, tank deduction, fill-up logging, and rolling MPG calibration
- Shopping / errand cards on every location
- All | Personal | Business scope toggle across pins, items, calendar, shops, routes, fuel logs, and requests
- Fuel & Gas Estimator with tank tracking, nearby stations, logged prices, trip fuel cost, and trip analytics
- Default vehicle profile: Example Sedan, 15 gal tank, 25 MPG combined (22 city / 30 highway), Regular unleaded. The starting baseline is a full tank and 0 miles. Every field stays editable in the Fuel panel.

The default map center and demo pins use generic public landmarks on the National Mall in Washington, DC. Pins, calendar events, shop checks, and local trip logs stay in this browser's `localStorage`. Shared map items, device pings, fuel profile/prices, fill-ups, and trips use the app database. Search-on-submit uses OpenStreetMap Nominatim. Typeahead suggestions use Photon.

## Item API

The signed-in map can read and update shared items. Agent reads and writes use `STREET_ATLAS_API_KEY` with `Authorization: Bearer <token>` or `X-API-Key`. Query-string keys such as `?key=` or `?apiKey=` are rejected.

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
  "lat": 38.8895,
  "lng": -77.0353,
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

`GET/PUT /api/fuel`, `GET/POST /api/fuel/prices`, `GET/POST /api/fuel/fillups`, `GET/PUT /api/fuel/mileage`, and `GET/POST /api/trips` require header auth. Nearby station search is `GET /api/fuel/stations?lat=&lng=&radius=`. Coordinates sent to Overpass, Nominatim, and Photon are rounded to 2 decimal places (~1.1 km) so exact coordinates stay off those third-party lookups.

Fuel profile JSON includes `vehicleName`, `tankCapacity`, `avgMpg`, `cityMpg`, `highwayMpg`, `fuelGrade`, `octaneMin`, `octaneMax`, `tankPercent`, `gallonsOverride`, `mpgOverride`, `odometerMiles`, and `primaryDeviceId`.

Station prices are never invented. If no price has been logged, the UI shows **Price not yet logged**. Destination gas cost uses Premium unleaded only: tracked Premium station prices in the current area are averaged, then `(miles / active MPG) * Premium area average` is shown on destination cards and detail panels as `~$2.14 gas`. Per-station Premium prices stay visible with savings versus that area average. Regular 87 prices are ignored for destination cost.

Incoming OwnTracks pings from the primary device (`example-phone` by default) add haversine miles when accuracy is 50 m or better and the hop is at least 30 m. Estimated gallons are deducted from the tank using the active MPG. Full-tank fill-ups recompute a rolling MPG; **Reset MPG** restores the 25 baseline.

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

`GET /api/devices` and `POST`/`GET /api/devices/ping` require `Authorization: Bearer <token>` or `X-API-Key`. Query-string keys are not accepted.

OwnTracks HTTP JSON and Traccar OsmAnd query params (`id`, `lat`, `lon`, `bearing`, `speed`, `batt`, `timestamp`) are accepted on the admin ping route.

### Write-only OwnTracks ingest

`POST /api/owntracks/ingest` is the live GPS write path. It accepts one OwnTracks location object or a batch array, authenticates with `X-Device-Token` or HTTP Basic Auth, and returns `[]`. It never returns stored locations, trails, or device history.

Unknown device IDs are rejected with `403` and recorded as **Pending**. Approve the device in the Devices panel to issue a pairing token. Approved devices must present that token; comparison uses `timingSafeEqual`. Revoked devices stay blocked.

Rate limits key first on a coarse peer bucket, then on the verified hashed device token. Client-supplied leftmost `X-Forwarded-For` values are ignored. Set `STREET_ATLAS_TRUSTED_PROXY_HOPS=1` only when a trusted reverse proxy appends the real client hop.

### OwnTracks bridge

A local OwnTracks receiver can append accepted pings to a jsonl file. Forward those pings with the stdlib bridge:

```bat
set STREET_ATLAS_URL=http://127.0.0.1:3000
set STREET_ATLAS_DEVICE_TOKEN=paste-approved-token-here
set OWNTRACKS_PINGS_PATH=.\pings.jsonl
python scripts\owntracks-bridge.py
```

The same script works when Street Atlas is self-hosted behind `tailscale serve` (`STREET_ATLAS_URL=http://127.0.0.1:3000`) or hosted at an HTTPS URL (`STREET_ATLAS_URL=https://street-atlas.example`). The bridge resumes from a local cursor, retries failed forwards, and only POSTs when new pings arrive. `http://` is allowed only for localhost and Tailscale hosts. Use `--once` to forward unsent lines, `--replay` to resend the file, or `--file=PATH` to override the jsonl path.

If Street Atlas is a **Private** app, the platform sign-in gate may block non-browser webhook POSTs before they reach `/api/owntracks/ingest`. In that case the cleanest path is to self-host Street Atlas and keep ingest on Tailscale, or ask the host to allow this write-only path through the gate. The bridge itself only needs `STREET_ATLAS_URL` plus the header token.

## Develop

Copy `.env.example` to `.env.local` and fill in placeholders. Keep the same environment variable names in every deployment.

```bash
npm install
npm run dev
```

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Attribution

Map data © OpenStreetMap contributors. Vector tiles © OpenFreeMap / OpenMapTiles. Satellite imagery © Esri. Light basemap © CARTO. Routing © OSRM / OpenStreetMap.
