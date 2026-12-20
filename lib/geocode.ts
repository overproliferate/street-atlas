import { coarsenPoint } from "./geo";
import type { SearchHit } from "./types";

const NOMINATIM_UA =
  "StreetAtlas/1.0 (private interactive map; OpenStreetMap Nominatim client)";
const MAX_QUERY = 180;
const cache = new Map<string, { expires: number; hits: SearchHit[] }>();
const CACHE_MS = 10 * 60 * 1000;

let nominatimChain: Promise<void> = Promise.resolve();
let lastNominatimAt = 0;

export function sanitizeQuery(value: string | null): string | null {
  if (!value) return null;
  const query = value.trim().replace(/\s+/g, " ");
  if (query.length < 1 || query.length > MAX_QUERY) return null;
  return query;
}

export function parseBias(latRaw: string | null, lngRaw: string | null): {
  lat: number;
  lng: number;
} | null {
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function readCache(key: string): SearchHit[] | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(key);
    return null;
  }
  return entry.hits;
}

function writeCache(key: string, hits: SearchHit[]): void {
  cache.set(key, { expires: Date.now() + CACHE_MS, hits });
  if (cache.size > 200) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
}

async function waitForNominatimSlot(): Promise<void> {
  const run = nominatimChain.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastNominatimAt));
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    lastNominatimAt = Date.now();
  });
  nominatimChain = run.catch(() => undefined);
  await run;
}

export async function searchNominatim(
  query: string,
  bias: { lat: number; lng: number } | null,
): Promise<SearchHit[]> {
  const key = `nominatim:${query}:${bias?.lat ?? ""}:${bias?.lng ?? ""}`;
  const cached = readCache(key);
  if (cached) return cached;

  await waitForNominatimSlot();
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "6");
  if (bias) {
    const coarse = coarsenPoint(bias.lat, bias.lng);
    url.searchParams.set("viewbox", `${coarse.lng - 0.4},${coarse.lat + 0.3},${coarse.lng + 0.4},${coarse.lat - 0.3}`);
  }

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": NOMINATIM_UA,
    },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Nominatim returned ${response.status}`);
  }
  const rows = (await response.json()) as Array<{
    place_id?: number;
    display_name?: string;
    name?: string;
    lat?: string;
    lon?: string;
  }>;

  const hits = rows
    .map((row, index): SearchHit | null => {
      const lat = Number(row.lat);
      const lng = Number(row.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const label = row.display_name ?? row.name ?? query;
      return {
        id: `nominatim-${row.place_id ?? index}`,
        name: row.name || label.split(",")[0] || query,
        label,
        lat,
        lng,
        source: "nominatim" as const,
      };
    })
    .filter((hit): hit is SearchHit => hit !== null);

  writeCache(key, hits);
  return hits;
}

export async function suggestPhoton(
  query: string,
  bias: { lat: number; lng: number } | null,
): Promise<SearchHit[]> {
  const key = `photon:${query}:${bias?.lat ?? ""}:${bias?.lng ?? ""}`;
  const cached = readCache(key);
  if (cached) return cached;

  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  url.searchParams.set("lang", "en");
  if (bias) {
    const coarse = coarsenPoint(bias.lat, bias.lng);
    url.searchParams.set("lat", String(coarse.lat));
    url.searchParams.set("lon", String(coarse.lng));
  }

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Photon returned ${response.status}`);
  }
  const body = (await response.json()) as {
    features?: Array<{
      geometry?: { coordinates?: [number, number] };
      properties?: Record<string, string | undefined>;
    }>;
  };

  const hits = (body.features ?? [])
    .map((feature, index): SearchHit | null => {
      const coords = feature.geometry?.coordinates;
      if (!coords) return null;
      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const props = feature.properties ?? {};
      const name = props.name || props.street || query;
      const label = [
        props.name,
        [props.housenumber, props.street].filter(Boolean).join(" "),
        props.city || props.locality,
        props.state,
        props.country,
      ]
        .filter(Boolean)
        .join(", ");
      return {
        id: `photon-${props.osm_type ?? "x"}-${props.osm_id ?? index}`,
        name,
        label: label || name,
        lat,
        lng,
        source: "photon" as const,
      };
    })
    .filter((hit): hit is SearchHit => hit !== null);

  writeCache(key, hits);
  return hits;
}

export async function reverseNominatim(lat: number, lng: number): Promise<string> {
  const key = `reverse:${lat.toFixed(5)}:${lng.toFixed(5)}`;
  const cached = readCache(key);
  if (cached?.[0]?.label) return cached[0].label;

  await waitForNominatimSlot();
  const coarse = coarsenPoint(lat, lng);
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", String(coarse.lat));
  url.searchParams.set("lon", String(coarse.lng));
  url.searchParams.set("format", "jsonv2");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": NOMINATIM_UA,
    },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Nominatim reverse returned ${response.status}`);
  }
  const body = (await response.json()) as { display_name?: string };
  const label = body.display_name ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  writeCache(key, [
    {
      id: key,
      name: label,
      label,
      lat,
      lng,
      source: "nominatim",
    },
  ]);
  return label;
}
