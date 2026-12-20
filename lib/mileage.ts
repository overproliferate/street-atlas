import { haversineMeters } from "./geo";

export const GPS_ACCURACY_LIMIT_M = 50;
export const GPS_JITTER_LIMIT_M = 30;
export const METERS_PER_MILE = 1609.344;

export type GpsPoint = {
  lat: number;
  lng: number;
  accuracy: number | null;
  timestamp: string;
};

export type MileageDecision = {
  accepted: boolean;
  miles: number;
  reason: "ok" | "poor-accuracy" | "jitter" | "first-fix" | "invalid";
};

export function decideMileage(previous: GpsPoint | null, next: GpsPoint): MileageDecision {
  if (!Number.isFinite(next.lat) || !Number.isFinite(next.lng)) {
    return { accepted: false, miles: 0, reason: "invalid" };
  }
  if (next.accuracy != null && next.accuracy > GPS_ACCURACY_LIMIT_M) {
    return { accepted: false, miles: 0, reason: "poor-accuracy" };
  }
  if (!previous) {
    return { accepted: true, miles: 0, reason: "first-fix" };
  }
  const meters = haversineMeters(previous, next);
  if (meters < GPS_JITTER_LIMIT_M) {
    return { accepted: false, miles: 0, reason: "jitter" };
  }
  return { accepted: true, miles: meters / METERS_PER_MILE, reason: "ok" };
}

export function gallonsForMiles(miles: number, mpg: number): number {
  if (!Number.isFinite(miles) || miles <= 0) return 0;
  if (!Number.isFinite(mpg) || mpg <= 0) return 0;
  return miles / mpg;
}

export function applyTankDeduction(gallonsRemaining: number, gallonsUsed: number, tankCapacity: number): {
  gallonsRemaining: number;
  tankPercent: number;
} {
  const next = Math.max(0, Math.min(tankCapacity, gallonsRemaining - Math.max(0, gallonsUsed)));
  return {
    gallonsRemaining: next,
    tankPercent: tankCapacity > 0 ? (next / tankCapacity) * 100 : 0,
  };
}

export type MileageSnapshot = {
  primaryDeviceId: string;
  odometerMiles: number;
  tripMiles: number;
  todayMiles: number;
  todayGallons: number;
  lastLat: number | null;
  lastLng: number | null;
  lastSeen: string | null;
};

export function localDayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
