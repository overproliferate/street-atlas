import { coarsenPoint, haversineMeters } from "@/lib/geo";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { SHOP_PRESETS, type ShopResult } from "@/lib/shops";

const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

function milesToMeters(miles: number): number {
  return miles * 1609.344;
}

function cleanKeyword(value: string): string {
  return value.replace(/[^a-zA-Z0-9 &'-]/g, "").trim().slice(0, 40);
}

export async function GET(request: Request) {
  if (!allowRequest(`shops:${clientKey(request)}`, 30, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many shop searches. Try again in a moment." }, { status: 429 });
  }
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const radiusMiles = Number(url.searchParams.get("radius") ?? "3");
  const presetId = url.searchParams.get("preset") ?? "groceries";
  const keyword = cleanKeyword(url.searchParams.get("q") ?? "");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return Response.json({ error: "Valid coordinates are required." }, { status: 400 });
  }
  if (![1, 3, 5, 10].includes(radiusMiles)) {
    return Response.json({ error: "Radius must be 1, 3, 5, or 10 miles." }, { status: 400 });
  }

  const preset = SHOP_PRESETS.find((entry) => entry.id === presetId) ?? SHOP_PRESETS[0];
  const radiusMeters = milesToMeters(radiusMiles);
  const coarse = coarsenPoint(lat, lng);
  const overpass = await searchOverpass(coarse.lat, coarse.lng, radiusMeters, preset.overpass, keyword);
  if (overpass.length > 0) {
    return Response.json({ shops: sortShops(overpass, lat, lng), source: "overpass" });
  }

  const query = keyword || preset.query;
  const nominatim = await searchNominatim(query, coarse.lat, coarse.lng, radiusMiles);
  if (nominatim.length > 0) {
    return Response.json({ shops: sortShops(nominatim, lat, lng), source: "nominatim" });
  }

  const photon = await searchPhoton(query, coarse.lat, coarse.lng, radiusMeters);
  return Response.json({ shops: sortShops(photon, lat, lng), source: photon.length ? "photon" : "none" });
}

function sortShops(shops: ShopResult[], lat: number, lng: number): ShopResult[] {
  return shops
    .map((shop) => ({
      ...shop,
      distanceMeters: haversineMeters({ lat, lng }, { lat: shop.lat, lng: shop.lng }),
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, 40);
}

async function searchOverpass(
  lat: number,
  lng: number,
  radiusMeters: number,
  filter: string,
  keyword: string,
): Promise<ShopResult[]> {
  const nameFilter = keyword ? `["name"~"${keyword}",i]` : "";
  const query = `[out:json][timeout:12];(nwr${filter}${nameFilter}(around:${Math.round(radiusMeters)},${lat},${lng}););out center tags 40;`;
  for (const endpoint of OVERPASS_URLS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "StreetAtlas/1.0 (shop finder)",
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
      const shops = (body.elements ?? [])
        .map((element) => {
          const shopLat = element.lat ?? element.center?.lat;
          const shopLng = element.lon ?? element.center?.lon;
          if (shopLat == null || shopLng == null) return null;
          const tags = element.tags ?? {};
          return {
            id: `osm-${element.type ?? "n"}-${element.id ?? `${shopLat},${shopLng}`}`,
            name: tags.name || tags.brand || "Unnamed shop",
            category: tags.shop || tags.amenity || tags.leisure || "shop",
            address: [tags["addr:housenumber"], tags["addr:street"], tags["addr:city"]].filter(Boolean).join(" "),
            lat: shopLat,
            lng: shopLng,
            openingHours: tags.opening_hours ?? "",
            tags: [tags.shop, tags.amenity, tags.brand, tags.opening_hours].filter(Boolean),
            distanceMeters: 0,
            source: "overpass" as const,
          };
        })
        .filter((shop) => shop !== null) as ShopResult[];
      if (shops.length > 0) return shops;
    } catch {
      // Try the next Overpass mirror, then fall back.
    }
  }
  return [];
}

async function searchNominatim(
  query: string,
  lat: number,
  lng: number,
  radiusMiles: number,
): Promise<ShopResult[]> {
  const delta = radiusMiles / 69;
  const viewbox = `${lng - delta},${lat + delta},${lng + delta},${lat - delta}`;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "20");
  url.searchParams.set("viewbox", viewbox);
  url.searchParams.set("bounded", "1");
  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "StreetAtlas/1.0 (shop finder; OpenStreetMap Nominatim client)",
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
      type?: string;
      category?: string;
    }>;
    return rows
      .map((row) => {
        const shopLat = Number(row.lat);
        const shopLng = Number(row.lon);
        if (!Number.isFinite(shopLat) || !Number.isFinite(shopLng)) return null;
        return {
          id: `nominatim-${row.place_id ?? `${shopLat},${shopLng}`}`,
          name: row.name || row.display_name?.split(",")[0] || query,
          category: row.type || row.category || query,
          address: row.display_name ?? "",
          lat: shopLat,
          lng: shopLng,
          openingHours: "",
          tags: [row.type, row.category].filter(Boolean) as string[],
          distanceMeters: 0,
          source: "nominatim" as const,
        };
      })
      .filter((shop) => shop !== null) as ShopResult[];
  } catch {
    return [];
  }
}

async function searchPhoton(
  query: string,
  lat: number,
  lng: number,
  radiusMeters: number,
): Promise<ShopResult[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("limit", "12");
  url.searchParams.set("lang", "en");
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: Record<string, string | undefined>;
      }>;
    };
    return (body.features ?? [])
      .map((feature, index) => {
        const coords = feature.geometry?.coordinates;
        if (!coords) return null;
        const [shopLng, shopLat] = coords;
        const distance = haversineMeters({ lat, lng }, { lat: shopLat, lng: shopLng });
        if (distance > radiusMeters * 1.4) return null;
        const props = feature.properties ?? {};
        return {
          id: `photon-${props.osm_id ?? index}`,
          name: props.name || query,
          category: props.osm_value || query,
          address: [props.housenumber, props.street, props.city].filter(Boolean).join(" "),
          lat: shopLat,
          lng: shopLng,
          openingHours: "",
          tags: [props.osm_key, props.osm_value].filter(Boolean) as string[],
          distanceMeters: distance,
          source: "photon" as const,
        };
      })
      .filter((shop) => shop !== null) as ShopResult[];
  } catch {
    return [];
  }
}
