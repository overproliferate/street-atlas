import { coarsenPoint, haversineMeters } from "@/lib/geo";
import type { FuelStation } from "@/lib/fuel";
import { allowRequest, clientKey } from "@/lib/rate-limit";

const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

export async function GET(request: Request) {
  if (!allowRequest(`fuel-stations:${clientKey(request)}`, 30, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many gas station searches. Try again in a moment." }, { status: 429 });
  }
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const radiusMiles = Number(url.searchParams.get("radius") ?? "5");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return Response.json({ error: "Valid coordinates are required." }, { status: 400 });
  }
  if (![1, 3, 5, 10].includes(radiusMiles)) {
    return Response.json({ error: "Radius must be 1, 3, 5, or 10 miles." }, { status: 400 });
  }
  const radiusMeters = radiusMiles * 1609.344;
  const coarse = coarsenPoint(lat, lng);
  const overpass = await searchOverpass(coarse.lat, coarse.lng, radiusMeters);
  if (overpass.length > 0) {
    return Response.json({ stations: sortStations(overpass, lat, lng), source: "overpass" });
  }
  const nominatim = await searchNominatim(coarse.lat, coarse.lng, radiusMiles);
  return Response.json({
    stations: sortStations(nominatim, lat, lng),
    source: nominatim.length ? "nominatim" : "none",
  });
}

function sortStations(stations: FuelStation[], lat: number, lng: number): FuelStation[] {
  return stations
    .map((station) => ({
      ...station,
      distanceMeters: haversineMeters({ lat, lng }, { lat: station.lat, lng: station.lng }),
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, 40);
}

async function searchOverpass(lat: number, lng: number, radiusMeters: number): Promise<FuelStation[]> {
  const query = `[out:json][timeout:12];(nwr["amenity"="fuel"](around:${Math.round(radiusMeters)},${lat},${lng}););out center tags 40;`;
  for (const endpoint of OVERPASS_URLS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "StreetAtlas/1.0 (fuel finder)",
        },
        body: new URLSearchParams({ data: query }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) continue;
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("json")) continue;
      const body = (await response.json()) as {
        elements?: Array<{
          id?: number;
          type?: string;
          lat?: number;
          lon?: number;
          center?: { lat?: number; lon?: number };
          tags?: Record<string, string>;
        }>;
      };
      const stations = (body.elements ?? [])
        .map((element) => {
          const stationLat = element.lat ?? element.center?.lat;
          const stationLng = element.lon ?? element.center?.lon;
          if (stationLat == null || stationLng == null) return null;
          const tags = element.tags ?? {};
          return {
            id: `osm-${element.type ?? "n"}-${element.id ?? `${stationLat},${stationLng}`}`,
            name: tags.name || tags.brand || "Gas station",
            brand: tags.brand || tags.operator || "",
            address: [tags["addr:housenumber"], tags["addr:street"], tags["addr:city"]].filter(Boolean).join(" "),
            lat: stationLat,
            lng: stationLng,
            distanceMeters: 0,
          };
        })
        .filter((station): station is FuelStation => station !== null);
      if (stations.length > 0) return stations;
    } catch {
      // Try the next Overpass mirror, then fall back.
    }
  }
  return [];
}

async function searchNominatim(lat: number, lng: number, radiusMiles: number): Promise<FuelStation[]> {
  const delta = radiusMiles / 69;
  const viewbox = `${lng - delta},${lat + delta},${lng + delta},${lat - delta}`;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", "gas station");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "20");
  url.searchParams.set("viewbox", viewbox);
  url.searchParams.set("bounded", "1");
  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "StreetAtlas/1.0 (fuel finder; OpenStreetMap Nominatim client)",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const rows = (await response.json()) as Array<{
      place_id?: number;
      name?: string;
      display_name?: string;
      lat?: string;
      lon?: string;
      category?: string;
      type?: string;
      class?: string;
    }>;
    return rows
      .map((row) => {
        const stationLat = Number(row.lat);
        const stationLng = Number(row.lon);
        if (!Number.isFinite(stationLat) || !Number.isFinite(stationLng)) return null;
        const kind = `${row.category ?? row.class ?? ""}:${row.type ?? ""}`;
        if (kind !== "amenity:fuel" && row.type !== "fuel") return null;
        return {
          id: `nominatim-${row.place_id ?? `${stationLat},${stationLng}`}`,
          name: row.name || row.display_name?.split(",")[0] || "Gas station",
          brand: "",
          address: row.display_name ?? "",
          lat: stationLat,
          lng: stationLng,
          distanceMeters: 0,
        };
      })
      .filter((station): station is FuelStation => station !== null);
  } catch {
    return [];
  }
}
