export type TrailPoint = {
  lat: number;
  lng: number;
  heading: number | null;
  timestamp: string;
};

export type TrackedDevice = {
  deviceId: string;
  name: string;
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  battery: number | null;
  timestamp: string;
  lastSeen: string;
  trail: TrailPoint[];
};

export type DevicePing = {
  deviceId: string;
  name: string;
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  battery: number | null;
  timestamp: string;
};

const MAX_TRAIL = 20;

export function parseDevicePing(input: {
  query?: URLSearchParams;
  body?: unknown;
}): DevicePing | null {
  const query = input.query;
  if (query && query.has("lat") && (query.has("lon") || query.has("lng"))) {
    return normalizePing({
      deviceId: query.get("id") || query.get("deviceId") || "traccar",
      name: query.get("name") || query.get("id") || "Traccar device",
      lat: query.get("lat"),
      lng: query.get("lon") ?? query.get("lng"),
      heading: query.get("bearing") ?? query.get("heading"),
      speed: query.get("speed"),
      accuracy: query.get("accuracy") ?? query.get("acc"),
      battery: query.get("batt") ?? query.get("battery"),
      timestamp: query.get("timestamp") ?? query.get("tst"),
    });
  }

  if (!input.body || typeof input.body !== "object") return null;
  const row = input.body as Record<string, unknown>;
  if (row._type === "location" || row.tid != null || row.lon != null) {
    return normalizePing({
      deviceId: row.tid ?? row.deviceId ?? row.id ?? "owntracks",
      name: row.name ?? row.tid ?? "OwnTracks device",
      lat: row.lat,
      lng: row.lon ?? row.lng,
      heading: row.cog ?? row.heading,
      speed: row.vel ?? row.speed,
      accuracy: row.acc ?? row.accuracy,
      battery: row.batt ?? row.battery,
      timestamp: row.tst ?? row.timestamp,
    });
  }

  return normalizePing({
    deviceId: row.deviceId ?? row.id,
    name: row.name ?? row.deviceId ?? row.id,
    lat: row.lat,
    lng: row.lng ?? row.lon,
    heading: row.heading ?? row.bearing ?? row.cog,
    speed: row.speed ?? row.vel,
    accuracy: row.accuracy ?? row.acc,
    battery: row.battery ?? row.batt,
    timestamp: row.timestamp ?? row.tst,
  });
}

function normalizePing(row: Record<string, unknown>): DevicePing | null {
  const deviceId = String(row.deviceId ?? "")
    .trim()
    .slice(0, 80);
  const lat = Number(row.lat);
  const lng = Number(row.lng);
  if (!deviceId || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return {
    deviceId,
    name: String(row.name ?? deviceId).trim().slice(0, 80) || deviceId,
    lat,
    lng,
    heading: optionalNumber(row.heading, 0, 360),
    speed: optionalNumber(row.speed, 0, 400),
    accuracy: optionalNumber(row.accuracy, 0, 100000),
    battery: optionalNumber(row.battery, 0, 100),
    timestamp: normalizeTimestamp(row.timestamp),
  };
}

function optionalNumber(value: unknown, min: number, max: number): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(max, Math.max(min, number));
}

export function normalizeTimestamp(value: unknown): string {
  if (value == null || value === "") return new Date().toISOString();
  if (typeof value === "number" || /^\d+$/.test(String(value))) {
    const raw = Number(value);
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const date = new Date(ms);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  const date = new Date(String(value));
  if (!Number.isNaN(date.getTime())) return date.toISOString();
  return new Date().toISOString();
}

export function timestampTooFarInFuture(timestamp: string, now = Date.now(), maxFutureMs = 5 * 60 * 1000): boolean {
  const ms = Date.parse(timestamp);
  return Number.isFinite(ms) && ms > now + maxFutureMs;
}

export function appendTrail(trail: TrailPoint[], ping: DevicePing): TrailPoint[] {
  const next = [
    ...trail,
    { lat: ping.lat, lng: ping.lng, heading: ping.heading, timestamp: ping.timestamp },
  ];
  return next.slice(-MAX_TRAIL);
}

export function parseTrail(value: string): TrailPoint[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((point) => {
        if (!point || typeof point !== "object") return null;
        const row = point as Record<string, unknown>;
        const lat = Number(row.lat);
        const lng = Number(row.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return {
          lat,
          lng,
          heading: row.heading == null ? null : Number(row.heading),
          timestamp: String(row.timestamp ?? ""),
        };
      })
      .filter((point): point is TrailPoint => point !== null)
      .slice(-MAX_TRAIL);
  } catch {
    return [];
  }
}
