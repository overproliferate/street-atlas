import type { MeasurePoint } from "./types";

const EARTH_RADIUS_M = 6371008.8;

export function parseCoordinates(input: string): { lat: number; lng: number } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const labeled = trimmed.match(
    /lat(?:itude)?\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*[,;\s]+\s*(?:lon(?:gitude)?|lng)\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i,
  );
  if (labeled) {
    return normalizePair(Number(labeled[1]), Number(labeled[2]));
  }

  const pair = trimmed.match(
    /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/,
  );
  if (!pair) return null;
  return normalizePair(Number(pair[1]), Number(pair[2]));
}

function normalizePair(a: number, b: number): { lat: number; lng: number } | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
    return { lat: a, lng: b };
  }
  if (Math.abs(a) <= 180 && Math.abs(b) <= 90) {
    return { lat: b, lng: a };
  }
  return null;
}

export function haversineMeters(a: MeasurePoint, b: MeasurePoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathDistanceMeters(points: MeasurePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += haversineMeters(points[i - 1], points[i]);
  }
  return total;
}

export function formatDistance(meters: number): {
  miles: string;
  feet: string;
  kilometers: string;
} {
  const miles = meters / 1609.344;
  const feet = meters * 3.280839895;
  const kilometers = meters / 1000;
  return {
    miles: miles >= 10 ? miles.toFixed(2) : miles.toFixed(3),
    feet: feet >= 100 ? Math.round(feet).toLocaleString() : feet.toFixed(1),
    kilometers: kilometers >= 10 ? kilometers.toFixed(2) : kilometers.toFixed(3),
  };
}

export function formatCoord(value: number, digits = 5): string {
  return value.toFixed(digits);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const EXTERNAL_COORD_DECIMALS = 2;

export function coarsenCoordinate(value: number, decimals = EXTERNAL_COORD_DECIMALS): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function coarsenPoint(lat: number, lng: number, decimals = EXTERNAL_COORD_DECIMALS): {
  lat: number;
  lng: number;
} {
  return {
    lat: coarsenCoordinate(lat, decimals),
    lng: coarsenCoordinate(lng, decimals),
  };
}
